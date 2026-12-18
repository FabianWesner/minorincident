/** Owns the level's QA input policy, built from the shared walker and combat helpers. */
import { playerProfile, type BotFactory } from '../../contract';
import { Rng } from '../../../../core/Rng';
import { l4 } from '../../../../levels/L4/data';
import { emptyInput, type InputFrame } from '../../../../core/InputFrame';
import type { SimWorld } from '../../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../sim/world/types';
import {
  chasingCourier,
  dist,
  heldKit,
  jammed,
  nearestKit,
  newStuck,
  strikeAt,
  visibleThreats,
  walkTo,
  type P,
} from '../../../../sim/bot/helpers';
import { Walker } from '../../../../sim/bot/Walker';
import { solidLargeCorpse } from '../../../../sim/world/SolidRegistry';
import { dHypot } from '../../../../core/deterministicMath';

/** E22 section 8 bot profiles. `evade-only` never attacks; `idle` goes to the quartermaster and stays there. */
export type L4Profile = 'complete' | 'newbie' | 'evade-only' | 'idle';
/** Route to Kessler Lane (AC01): Harbor Street in the north, Lakeshore Avenue in the south; `auto` picks the emptier one at the line break. */
export type L4RouteChoice = 'auto' | 'harbor' | 'lakeshore';
type L4BotOptions = { route?: L4RouteChoice };
/** Distance from the corpse that held her beyond which the courier plans on the plain route grid again. */
const corpseClearM = 8;
const ROUTES: Record<'harbor' | 'lakeshore', P[]> = {
  harbor: [
    { x: -39.2, z: -36.4 },
    { x: -64, z: -39.5 },
    { x: -79, z: -40 },
  ],
  // The escape street (l4-collapse-2): the horde leaves a gap on it at "Fall back!" (LevelFourWar.clearGap).
  lakeshore: l4.finale.route.map(([x, z]) => ({ x, z })),
};
/** First leg to walk: the end of the route segment nearest the courier (no walking back into the ring after a respawn). */
function joinLeg(legs: P[], p: P): number {
  let best = 0,
    score = Infinity;
  for (let i = 1; i < legs.length; i++) {
    const a = legs[i - 1],
      b = legs[i],
      dx = b.x - a.x,
      dz = b.z - a.z,
      t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
    const d = dHypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
    if (d < score) {
      score = d;
      best = i;
    }
  }
  return dist(p, legs[0]) < score ? 0 : best;
}

/**
 * L4 policy shared by the Node battery and the browser (ordinary controls only: movement, attack, interact; no cheats).
 * Complete: reports to the quartermaster (machine gun), runs to the armoury truck (key) and the siren control (PO 2026-12-16) shooting
 * what comes within range, axes what gets close, backs off a crowd, then runs for Kessler's cellar along the escape street, picking up medkits when
 * hurt, then bars the door. Newbie: 250 ms reaction, 15 % skipped attacks, shorter range, occasional wrong turns. Evade-only: never
 * attacks. Idle: stays at the quartermaster.
 */
export class LevelFourBot {
  finished = false;
  private readonly walker = new Walker();
  private readonly rng: Rng;
  private frame: InputFrame = emptyInput();
  private route: 'harbor' | 'lakeshore';
  private leg = 0;
  private detour: (P & { until: number }) | null = null;
  private noPath = 0;
  private picked = false;
  private stuck = newStuck();
  private medkit = 0;
  /** The solid large corpse that last held the courier; she plans around corpses while it is near. */
  private heldBy: EntitySnapshot | null = null;
  constructor(
    private readonly world: SimWorld,
    readonly profile: L4Profile = 'complete',
    readonly forced: L4RouteChoice = 'auto',
  ) {
    this.rng = new Rng(world.seed, `l4-bot-${profile}-${forced}`);
    this.route = forced === 'auto' ? 'lakeshore' : forced;
  }
  debug() {
    return { route: this.route, leg: this.leg, detour: this.detour, medkit: this.medkit, stuck: this.stuck.n };
  }
  /** A solid large corpse (a fallen Alpha in the mouth of a wire gap) is not on the route grid: once one holds the
   * courier, plan around corpses until she is well clear of it. The corpse planner uses a tighter body clearance and
   * ignores displaced loose props, so keeping it on for the whole run made her shove a bench along the finale street
   * into a corner (round 3). */
  private avoidCorpses(p: P): boolean {
    const blocker = this.world.solids.blockingBody(1);
    if (blocker && solidLargeCorpse(blocker, this.world)) this.heldBy = blocker;
    if (this.heldBy && dist(this.heldBy.transform, p) > corpseClearM) this.heldBy = null;
    return !!this.heldBy;
  }
  private threats(p: P, radius: number): EntitySnapshot[] {
    return visibleThreats(this.world, p, radius);
  }
  sample(): InputFrame {
    const w = this.world,
      m = w.systems.missions!,
      s = m.state.l4;
    this.finished = m.state.phase === 'result' || m.state.phase === 'progression';
    if (this.finished || !s) return emptyInput();
    if (m.state.phase === 'retry') {
      m.restore();
      this.walker.reset();
      this.detour = null;
      this.leg = 0;
      this.picked = false;
      this.heldBy = null;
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
    if (player.health.current <= 0 || s.phase === 'convoy') return frame;
    const go = walkTo(this.walker, w, frame, this.avoidCorpses(p));
    const strike = (target: EntitySnapshot, side: 'LEFT' | 'RIGHT') => strikeAt(frame, target, side, p);
    const fights = this.profile !== 'evade-only',
      skip = newbie && this.rng.next() < 0.15;
    const gun = w.systems.combat?.runner.loadout.state.RIGHT.rack.some(r => r.id === l4.machineGun.id) ?? false;
    const near = this.threats(p, 2.4);
    // Fight: the axe for what is at arm's length, the machine gun for what comes at the courier from range (before contact).
    const fight = (range: number): boolean => this.fight(range, { fights, skip, gun, near, p, strike });
    // ---------------------------------------------------------------- the plaza: the quartermaster, then the key and the siren
    if (s.phase === 'plaza' || this.profile === 'idle') return this.quartermaster(frame, go, newbie);
    // PO 2026-12-17 flow: the siren at the Lakeshore post, then the key at the truck on Lakeshore east, then the escape street.
    if (s.phase === 'war' || (s.phase === 'collapse' && !s.keyAt)) return this.waypoints(frame, go, fight, newbie, fights);
    // ---------------------------------------------------------------- the collapse: run for the cellar, then bar the door
    if (s.phase === 'cellar' || s.phase === 'done') {
      const brace = a['l4-brace'];
      if (go(brace, 0.35, 'brace')) frame.interact = !newbie || this.rng.next() < 0.6;
      return frame;
    }
    const hp = player.health.current / player.health.max;
    if (!this.medkit && hp <= (newbie ? 0.9 : 0.65)) this.pickKit(p, newbie);
    if (this.medkit) {
      const kit = heldKit(w, this.medkit, hp, newbie);
      if (!kit) this.medkit = 0;
      else {
        fight(8);
        go(kit.transform, 0.2, `kit-${this.medkit}`);
        return frame;
      }
    }
    // At the break (and after a respawn): the escape street with the gap (forced runs keep theirs), joined at the nearest leg.
    if (!this.picked && this.leg === 0 && !this.detour) {
      this.picked = true;
      if (this.forced === 'auto') this.route = 'lakeshore';
      // Inside the camp the route starts at its first leg (the escape gap): the nearest segment can lie beyond the wire
      // (the Lakeshore loop returns along z = -37.4 north of the camp), and walking at it pinned the courier on the wire.
      const c = l4.perimeter;
      this.leg = p.x >= c.x0 && p.x <= c.x1 && p.z >= c.z0 && p.z <= c.z1 ? 0 : joinLeg(ROUTES[this.route], p);
    }
    // A jammed walker steps aside along a connected route.
    if (jammed(this.stuck, w.tick, p, near.length > 0 || frame.left.held || frame.right.held)) {
      const at = this.walker.detour(w, { x: p.x + 8, z: p.z });
      this.detour = at ? { ...at, until: w.tick + 150 } : null;
    }
    if (this.detour && (w.tick > this.detour.until || dist(p, this.detour) < 1)) {
      this.detour = null;
      this.walker.reset();
    }
    // Reaching a street corner advances the route even while dodging. Otherwise
    // an evade-only courier circles the reached corner instead of taking the next street.
    const legs = ROUTES[this.route];
    while (this.leg < legs.length && dist(p, legs[this.leg]) < 3) this.leg++;
    const crowd = this.threats(p, 4.5),
      many = this.threats(p, 9).filter(e => chasingCourier(e)).length;
    const door = a['l4-cellar-door'],
      next = ROUTES[this.route][this.leg] ?? door;
    if (!this.detour && (crowd.length >= (fights ? 4 : 2) || many >= 6) && (hp < 0.5 || !fights || many >= 6)) {
      const at = this.walker.detour(w, next, crowd[0]?.transform ?? this.threats(p, 9)[0]?.transform);
      if (at) this.detour = { ...at, until: w.tick + 90 };
    }
    if (newbie && !this.detour && this.rng.next() < 0.0015)
      this.detour = { x: p.x - 4 + this.rng.next() * 8, z: p.z + (this.rng.next() - 0.5) * 10, until: w.tick + 180 };
    if (this.detour) {
      if (crowd.length < 2) fight(5);
      go(this.detour, 0.8, `detour-${this.detour.until}`);
      return frame;
    }
    if (fight(5)) {
      // Both profiles keep escaping while defending: the replenishing crowd makes stopping for each pursuer a dead end.
      go(next, 0.45, 'escape-under-fire');
      return frame;
    }
    // Waypoints of the route (the grid path takes the cross streets by itself), then the cellar door: stand in its ring to descend.
    if (this.leg < legs.length) {
      if (go(legs[this.leg], 1.5, `route-${this.route}-${this.leg}`) && dist(p, legs[this.leg]) > 3) {
        if (++this.noPath >= 90) {
          this.noPath = 0;
          this.route = this.route === 'harbor' ? 'lakeshore' : 'harbor';
          this.leg = joinLeg(ROUTES[this.route], p);
          this.walker.reset();
        }
      } else this.noPath = 0;
      return frame;
    }
    if (go(door, 0.45, 'door')) frame.interact = !newbie || this.rng.next() < 0.6;
    return frame;
  }
  /** The war (PO 2026-12-16): run to the armoury truck for the key, then to the siren control; back off a crowd or an Alpha telegraph,
   * take a close kit when hurt, fire on the move, and interact once there. */
  private waypoints(
    frame: InputFrame,
    go: ReturnType<typeof walkTo>,
    fight: (range: number) => boolean,
    newbie: boolean,
    fights: boolean,
  ): InputFrame {
    const w = this.world,
      m = w.systems.missions!,
      s = m.state.l4!,
      player = w.entities.get(1)!,
      p = player.transform;
    // PO 2026-12-17 flow: the 30 s hold is fought at the camp (the quartermaster); only the armed siren sends the courier on its run.
    const name = s.sirenAt ? 'l4-armoury' : m.state.states['siren-armed'] ? 'l4-siren' : 'l4-quartermaster',
      goal = m.def.anchors[name];
    // Keep moving while shooting: stopping for every shot lets the horde close in.
    const movingFight = (range: number) => {
      const move = frame.move;
      fight(range);
      frame.move = move;
    };
    const there = dist(p, goal) <= (goal.radius ?? 1.4) - 0.2;
    const crowd = this.threats(p, 5),
      many = this.threats(p, 10).filter(e => chasingCourier(e)).length;
    const alpha = this.threats(p, 14).find(e => e.archetype === 'infected.alpha' && e.infected?.specialAttack?.stage === 'telegraph');
    // The slower newbie must start backing away before a crowd is already in melee range.
    const detouring = this.detour && w.tick < this.detour.until && dist(p, this.detour) > 0.8;
    if (!there && !detouring && (alpha || (fights && !newbie ? crowd.length >= 4 || many >= 6 : crowd.length >= 1 || many >= 2))) {
      const at = this.walker.detour(w, goal, (alpha ?? crowd[0])?.transform);
      if (at) this.detour = { ...at, until: w.tick + 70 };
    }
    if (!there && this.detour && w.tick < this.detour.until && dist(p, this.detour) > 0.8) {
      go(this.detour, 0.8, `det-${this.detour.until}`);
      movingFight(newbie ? 13 : 20);
      return frame;
    }
    const hurt = player.health.current / player.health.max <= (newbie ? 0.4 : 0.5);
    const kit = hurt
      ? nearestKit(w, s.medkitIds, p, e => dist(e.transform, p) < 14 && dist(e.transform, goal) <= dist(p, goal) + 6)
      : undefined;
    if (kit) {
      go(kit.transform, 0.2, `war-kit-${kit.id}`);
      movingFight(6);
      return frame;
    }
    if (go(goal, 0.4, name)) {
      // At the truck or the armed panel: hold E. At the camp post during the hold: fight from there.
      if (name === 'l4-quartermaster') fight(newbie ? 13 : 20);
      else frame.interact = !newbie || this.rng.next() < 0.6;
      return frame;
    }
    movingFight(newbie ? 13 : 20);
    return frame;
  }
  /** A medkit on the way (never back into the flooded ring, never farther from the door than the courier). */
  private pickKit(p: EntitySnapshot['transform'], newbie: boolean): void {
    const w = this.world,
      m = w.systems.missions!,
      s = m.state.l4!,
      a = m.def.anchors;
    // Never back into the flooded ring for a kit: only kits on the way (not farther from the door than the courier).
    const ring = l4.map.ring,
      next = ROUTES[this.route][this.leg] ?? a['l4-cellar-door'],
      ahead = (e: EntitySnapshot) =>
        !(e.transform.x > ring.x0 && e.transform.x < ring.x1 && e.transform.z > ring.z0 && e.transform.z < ring.z1) &&
        dist(e.transform, next) <= dist(p, next) + 4;
    const kit = nearestKit(w, s.medkitIds, p, e => dist(e.transform, p) < (newbie ? 34 : 22) && ahead(e));
    if (kit) this.medkit = kit.id;
  }
  /** The axe for what is at arm's length, the machine gun for what comes at the courier from range (never stopping near an escape Alpha). */
  private fight(
    range: number,
    c: {
      fights: boolean;
      skip: boolean;
      gun: boolean;
      near: EntitySnapshot[];
      p: EntitySnapshot['transform'];
      strike: (target: EntitySnapshot, side: 'LEFT' | 'RIGHT') => void;
    },
  ): boolean {
    const w = this.world,
      s = w.systems.missions!.state.l4!;
    const { fights, skip, gun, near, p, strike } = c;
    if (!fights || skip) return false;
    // Keep outrunning a pursuing Alpha during the escape; stopping for melee lets it catch up.
    if (
      s.phase === 'collapse' &&
      w.systems.infected!.active.some(e => e.archetype === 'infected.alpha' && e.health.current > 0 && dist(e.transform, p) < 14)
    )
      return false;
    if (near[0]) {
      strike(near[0], 'LEFT');
      return true;
    }
    if (!gun) return false;
    const shot = this.threats(p, range).find(e => chasingCourier(e) || dist(e.transform, p) < 11);
    if (shot) {
      strike(shot, 'RIGHT');
      return true;
    }
    return false;
  }
  /** The plaza: collect the gun at the quartermaster (the idle profile waits there). */
  private quartermaster(frame: InputFrame, go: ReturnType<typeof walkTo>, newbie: boolean): InputFrame {
    const m = this.world.systems.missions!,
      s = m.state.l4!,
      a = m.def.anchors;
    if (s.phase === 'plaza') {
      const q = a['l4-quartermaster'];
      if (go(q, 0.4, 'qm')) frame.interact = !newbie || this.rng.next() < 0.6;
      return frame;
    }
    {
      go(a['l4-quartermaster'], 0.6, 'idle');
      if (!s.gunAt) frame.interact = true;
      return frame;
    }
  }
}

/** Browser/debug factory for this level's supported policies. */
export const qaBot = {
  planner: (world: SimWorld) => new LevelFourBot(world, 'complete'),
  defaultPlanner: true,
  id: 'L4',
  create: ((world, policy, options) => {
    const route = (options as L4BotOptions | undefined)?.route;
    return playerProfile(policy) ? new LevelFourBot(world, policy as L4Profile, route) : undefined;
  }) as BotFactory,
};
