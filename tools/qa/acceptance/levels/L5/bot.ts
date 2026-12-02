/** Owns the level's QA input policy, built from the shared walker and combat helpers. */
import { playerProfile, type BotFactory } from '../botContract';
import { Rng } from '../../../../../src/core/Rng';
import { l5, l5Survivors } from '../../../../../src/levels/L5/data';
import { emptyInput, type InputFrame } from '../../../../../src/core/InputFrame';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import {
  dist,
  heldKit,
  jammed,
  nearestKit,
  newStuck,
  strikeAt,
  visibleThreats,
  walkTo,
  type P,
} from '../../../../../src/debug/bot/helpers';
import { Walker } from '../../../../../src/debug/bot/Walker';
import { l5Of } from '../../../../../src/levels/L5/access';

/**
 * E23 section 8 bot profiles. `complete` walks the cheapest tour of the five hiding places, escorts (waits for the group, defends it with
 * the machine gun and the axe) and leads whoever is left to the Metro; `newbie` reacts 250 ms late, skips attacks and tours greedily;
 * `evade-only` escorts but never attacks (it only walks away from infected); `idle` unbars the door and stays where it stands.
 */
export type L5Profile = 'complete' | 'newbie' | 'evade-only' | 'idle';

/** The tour of the five rings (and the Metro at the end) of minimum length: 120 permutations. */
export function cheapestTour(from: P, rings: Record<string, P>, keys: string[], end: P): string[] {
  let best: string[] = [...keys],
    bestLength = Infinity;
  const walk = (order: string[], rest: string[], at: P, length: number) => {
    if (length >= bestLength) return;
    if (!rest.length) {
      const total = length + dist(at, end);
      if (total < bestLength) {
        bestLength = total;
        best = order;
      }
      return;
    }
    for (const key of rest)
      walk(
        [...order, key],
        rest.filter(k => k !== key),
        rings[key],
        length + dist(at, rings[key]),
      );
  };
  walk([], keys, from, 0);
  return best;
}

export class LevelFiveBot {
  finished = false;
  private readonly walker = new Walker();
  private readonly rng: Rng;
  private frame: InputFrame = emptyInput();
  private order: string[] | null = null;
  private detour: (P & { until: number }) | null = null;
  private stuck = newStuck();
  private medkit = 0;
  private lag = 0;
  constructor(
    private readonly world: SimWorld,
    readonly profile: L5Profile = 'complete',
  ) {
    this.rng = new Rng(world.seed, `l5-bot-${profile}`);
  }
  debug() {
    return { order: this.order, detour: this.detour, medkit: this.medkit, stuck: this.stuck.n };
  }
  private threats(p: P, radius: number): EntitySnapshot[] {
    return visibleThreats(this.world, p, radius);
  }
  private chasing(e: EntitySnapshot): boolean {
    const state = e.infected!,
      b = state.human;
    if (e.archetype === 'infected.alpha')
      return (
        ['alerted', 'chase', 'attack'].includes(state.state) &&
        (state.heardTargetId === 1 || !!this.world.entities.get(state.heardTargetId ?? 0)?.civilian?.survivor)
      );
    return (
      !!b && (b.mode === 'chase' || b.mode === 'bite') && (b.targetId === 1 || !!this.world.entities.get(b.targetId)?.civilian?.survivor)
    );
  }
  /** Followers alive right now, as entities. */
  private group(): EntitySnapshot[] {
    const s = this.world.systems.missions!.state.l5!;
    return s.survivors
      .filter(r => r.status === 'following')
      .map(r => this.world.entities.get(r.id))
      .filter((e): e is EntitySnapshot => !!e);
  }
  sample(): InputFrame {
    const w = this.world,
      m = w.systems.missions!,
      s = m.state.l5;
    this.finished = m.state.phase === 'result' || m.state.phase === 'progression';
    if (this.finished || !s) return emptyInput();
    if (m.state.phase === 'retry') {
      m.restore();
      this.walker.reset();
      this.detour = null;
    }
    if (m.state.phase === 'briefing') m.begin();
    if (m.state.phase === 'cinematic') return { ...emptyInput(), interact: true };
    const newbie = this.profile === 'newbie';
    if (newbie && w.tick % 15 !== 0) {
      this.frame.interact = false;
      return this.frame;
    }
    const frame = (this.frame = emptyInput()),
      player = w.entities.get(1)!,
      p = player.transform,
      a = m.def.anchors;
    // The inexperienced courier walks cautiously through the silent city.
    frame.walk = newbie;
    if (player.health.current <= 0) return frame;
    const go = walkTo(this.walker, w, frame);
    const strike = (target: EntitySnapshot, side: 'LEFT' | 'RIGHT') => strikeAt(frame, target, side, p);
    // ---------------------------------------------------------------- the cellar: unbar the door
    if (s.phase === 'cellar') {
      if (go(a['l5-brace'], 0.4, 'brace')) frame.interact = !newbie || this.rng.next() < 0.6;
      return frame;
    }
    if (this.profile === 'idle') return frame;
    const fights = this.profile !== 'evade-only',
      skip = newbie && this.rng.next() < 0.15;
    const gun = w.systems.combat?.runner.loadout.state.RIGHT.rack.some(r => r.id === 'weapon.army-mg') ?? false;
    const near = this.threats(p, 2.4),
      friends = this.group();
    // Fight: the axe for what is at arm's length; the machine gun for what chases the courier or any of the group (before contact).
    // ---------------------------------------------------------------- the first seconds of silence: look around, walk nowhere
    if (s.phase === 'emerged') return frame;
    if (this.fight(newbie ? 12 : 18, { fights, skip, gun, near, friends, p, strike })) return frame;
    // A grabbed follower is bitten to death inside the rescue window unless the courier
    // intervenes: any hit on the grabber frees the victim. The alarm names them; the
    // complete courier turns back at once instead of completing the tour first (L5-09).
    if (fights) {
      const grabbed = friends.find(f => f.civilian?.state === 'grabbed');
      const hot =
        grabbed &&
        (w.systems.infected?.active ?? [])
          .filter(e => e.health.current > 0 && !e.hidden && dist(e.transform, grabbed.transform) < 2)
          .sort((x, y) => dist(x.transform, grabbed!.transform) - dist(y.transform, grabbed!.transform))[0];
      if (grabbed && hot) {
        if (!w.systems.infected!.nav.visible(p, hot.transform, 0)) go(hot.transform, 1.6, `grab-visible-${hot.id}`);
        else if (dist(p, hot.transform) > 2.4) go(hot.transform, 1.6, `grab-${grabbed.id}`);
        else strike(hot, 'LEFT');
        return frame;
      }
    }
    const hp = player.health.current / player.health.max;
    if (!this.medkit && hp <= (newbie ? 0.8 : 0.55)) {
      const kit = nearestKit(w, s.medkitIds, p, e => dist(e.transform, p) < (newbie ? 30 : 20));
      if (kit) this.medkit = kit.id;
    }
    if (this.medkit) {
      const kit = heldKit(w, this.medkit, hp, newbie);
      if (!kit) this.medkit = 0;
      else {
        go(kit.transform, 0.2, `kit-${this.medkit}`);
        return frame;
      }
    }
    // A follower crouching in cover has an infected close by: go back to the group and deal with it (the complete bot never walks off on them).
    const covered = friends.filter(f => f.civilian?.survivor?.cover);
    if (fights && covered.length && this.helpCovered(covered[0], p, go, strike)) return frame;
    // A jammed walker steps aside along a connected route.
    if (jammed(this.stuck, w.tick, p, near.length > 0 || frame.left.held || frame.right.held)) {
      const at = this.walker.detour(w, { x: p.x + 8, z: p.z });
      this.detour = at ? { ...at, until: w.tick + 150 } : null;
    }
    if (this.detour && (w.tick > this.detour.until || dist(p, this.detour) < 1)) {
      this.detour = null;
      this.walker.reset();
    }
    // Evade-only walks away from what is close instead of fighting it.
    const crowd = this.threats(p, 4.5);
    if (!fights && !this.detour && crowd.length) {
      const at = this.walker.detour(w, a['l5-metro-foot'], crowd[0].transform);
      if (at) this.detour = { ...at, until: w.tick + 90 };
    }
    if (this.detour) {
      go(this.detour, 0.8, `detour-${this.detour.until}`);
      return frame;
    }
    // The group lags: wait for it (the complete bot) rather than walking off.
    const far = friends.filter(f => dist(f.transform, p) > 6);
    // Regroup on the metro approach; after entry the station's ingress guides the followers.
    if (fights && far.length && this.lag < (newbie ? 240 : 300) && (s.phase !== 'metro' || !l5Of(m)?.insideStation(p))) {
      this.lag++;
      return frame;
    }
    if (!far.length) this.lag = 0;
    else if (++this.lag > 700) this.lag = 0;
    // ---------------------------------------------------------------- the search: the cheapest tour of the five rings
    if (s.phase === 'search' && this.searchTour(frame, p, go, newbie)) return frame;
    // ---------------------------------------------------------------- the Metro: stand at the foot until the shutter closes
    const foot = a['l5-metro-foot'];
    go(foot, Math.max(0.6, foot.radius * 0.35), 'metro');
    return frame;
  }
  /** A follower crouching in cover has an infected close by: reach it around obstructions, rescue a grab with the axe, or shoot. */
  private helpCovered(
    f: EntitySnapshot,
    p: EntitySnapshot['transform'],
    go: ReturnType<typeof walkTo>,
    strike: (target: EntitySnapshot, side: 'LEFT' | 'RIGHT') => void,
  ): boolean {
    const w = this.world;
    const hot = (w.systems.infected?.active ?? [])
      .filter(e => e.health.current > 0 && !e.hidden && !e.infectionRise && dist(e.transform, f.transform) < 10)
      .sort((x, y) => dist(x.transform, f.transform) - dist(y.transform, f.transform))[0];
    // The station rails can separate a protector from an Alpha attacking the group.
    // Walk around the obstruction before firing, using the same connected route as a grab rescue.
    if (hot && !w.systems.infected!.nav.visible(p, hot.transform, 0)) {
      go(hot.transform, 1.6, `help-visible-${hot.id}`);
      return true;
    }
    if (hot && dist(p, hot.transform) > 8) {
      go(hot.transform, 7, `help-${f.id}`);
      return true;
    }
    // A grabber hides behind its victim from the machine gun: walk up and hit it with the axe (a hit during the grab frees the survivor).
    if (hot && hot.infected?.human?.mode === 'bite' && dist(p, hot.transform) > 2) {
      go(hot.transform, 1.6, `rescue-${hot.id}`);
      if (dist(p, hot.transform) <= 2.4) strike(hot, 'LEFT');
      return true;
    }
    if (hot) {
      strike(hot, dist(p, hot.transform) <= 2.4 ? 'LEFT' : 'RIGHT');
      return true;
    }
    return false;
  }
  /** The axe for what is at arm's length; the machine gun for what chases the courier or any of the group (before contact). */
  private fight(
    range: number,
    c: {
      fights: boolean;
      skip: boolean;
      gun: boolean;
      near: EntitySnapshot[];
      friends: EntitySnapshot[];
      p: EntitySnapshot['transform'];
      strike: (target: EntitySnapshot, side: 'LEFT' | 'RIGHT') => void;
    },
  ): boolean {
    const { fights, skip, gun, near, friends, p, strike } = c;
    if (!fights || skip) return false;
    if (near[0]) {
      strike(near[0], 'LEFT');
      return true;
    }
    if (!gun) return false;
    const shot = this.threats(p, range).find(
      e => this.chasing(e) || dist(e.transform, p) < 9 || friends.some(f => dist(e.transform, f.transform) < 7),
    );
    if (shot) {
      strike(shot, 'RIGHT');
      return true;
    }
    return false;
  }
  /** The search: the cheapest tour of the five hiding places (nearest-first for the newbie); true while a ring is being visited. */
  private searchTour(frame: InputFrame, p: EntitySnapshot['transform'], go: ReturnType<typeof walkTo>, newbie: boolean): boolean {
    const m = this.world.systems.missions!,
      s = m.state.l5!,
      a = m.def.anchors;
    if (!this.order) {
      const rings = Object.fromEntries(l5Survivors.map(d => [d.key, { x: a[`l5-ring-${d.key}`].x, z: a[`l5-ring-${d.key}`].z }]));
      const keys = l5Survivors.map(d => d.key);
      this.order = newbie
        ? [...keys].sort((x, y) => dist(p, rings[x]) - dist(p, rings[y]))
        : cheapestTour(p, rings, keys, a['l5-metro-foot']);
    }
    const next = this.order.find(k => s.survivors.find(r => r.key === k)?.status === 'hidden');
    if (next) {
      const ring = a[`l5-ring-${next}`];
      if (go(ring, 0.45, `ring-${next}`)) frame.interact = true;
      return true;
    }
    return false;
  }
}
void l5;

/** Browser/debug factory for this level's supported policies. */
export const qaBot = {
  id: 'L5',
  create: ((world, policy) => (playerProfile(policy) ? new LevelFiveBot(world, policy as L5Profile) : undefined)) as BotFactory,
};
