/** Owns the level's QA input policy, built from the shared walker and combat helpers. */
import type { BotFactory } from '../../contract';
type L2BotOptions = { opening?: 'side' | 'alarm' | 'direct' };
import { Rng } from '../../../../core/Rng';
import { emptyInput, type InputFrame } from '../../../../core/InputFrame';
import type { SimWorld } from '../../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../sim/world/types';
import { dist, jammed, newStuck, visibleThreats, walkTo, type P } from '../../../../sim/bot/helpers';
import { Walker } from '../../../../sim/bot/Walker';
import { dHypot } from '../../../../core/deterministicMath';

/** E20 section 8 bot profiles. `aggressive` stays at the rescue and fights; `idle` stands by the truck after arrival. */
export type L2Profile = 'complete' | 'newbie' | 'no-axe' | 'aggressive' | 'idle';
/** Escape route through the town and the way past the bridge cluster (forced-choice runs, AC13). */
export type L2Opening = 'side' | 'alarm' | 'direct';
export const l2Routes: Record<L2Opening, readonly P[]> = {
  // PO #7 seed 1: the ordinary supermarket → Juniper → Elm → bridge walk, with no alarm detour.
  direct: [
    { x: -30.6, z: -31 },
    { x: -30.6, z: 0 },
    { x: -30.6, z: 30 },
    { x: 10, z: 30 },
    { x: 40, z: 30 },
    { x: 60, z: 30 },
    { x: 71, z: 31.5 },
    { x: 78.6, z: 30 },
  ],
  // Side path: Main Row west, Maple south, Elm to Juniper, alley-s east, the edge strip to the south gate of the checkpoint.
  side: [
    { x: -50, z: -32 },
    { x: -66, z: -31 },
    { x: -66, z: -26 },
    { x: -66, z: 2 },
    { x: -66, z: 29.5 },
    { x: -31, z: 30 },
    { x: -30.6, z: 47.8 },
    { x: 20, z: 48 },
    { x: 60, z: 48 },
    { x: 81.6, z: 48 },
    { x: 81.8, z: 42 },
    { x: 81.5, z: 36.8 },
    { x: 81.4, z: 32.4 },
  ],
  // Car alarm: Main Row east, Larch south to the parked car by the cluster, set it off, double back west along alley-r1 and take Elm Street to the main gate.
  alarm: [
    { x: -44, z: -31 },
    { x: -12, z: -31 },
    { x: 20, z: -31 },
    { x: 49.8, z: -30.5 },
    { x: 50, z: -2 },
    { x: 50.6, z: 8.6 },
    { x: 50.6, z: 12 },
    { x: 40, z: 15.2 },
    { x: 14.2, z: 15.2 },
    { x: 14.2, z: 29.6 },
    { x: 40, z: 30 },
    { x: 60, z: 30.5 },
    { x: 70, z: 30 },
    { x: 78.6, z: 30 },
  ],
};
/** Route index at which the `alarm` opening sets the car off. */
const ALARM_AT = 6;
// Complete runs keep Maple's western curb (x -69). It was chosen to pass street groups that have since moved off Maple (g-l2-bridge-margin).
// Keep the newbie's authored route and the game's population unchanged.
export const completeSideRoute = l2Routes.side.map(p => (p.x === -66 && p.z >= 2 ? { ...p, x: -69 } : p));

/**
 * L2 policy shared by the Node battery and the browser (ordinary controls only: movement, attack, interact; no cheats).
 * Complete: takes the axe, boards, fights a little at the doors, then disengages along the shortest safe route and slips
 * past the cluster by the side path. Newbie: 250 ms reaction, 15 % skipped attacks, occasional wrong turns.
 */
export class LevelTwoBot {
  finished = false;
  private readonly walker = new Walker();
  private readonly rng: Rng;
  private readonly axeApproachAt: number;
  private frame: InputFrame = emptyInput();
  private waypoint = 0;
  private detour: (P & { until: number }) | null = null;
  private stuck = newStuck();
  private retreatAt = 0;
  private alarmed = false;
  private last: P | null = null;
  constructor(
    private readonly world: SimWorld,
    readonly profile: L2Profile = 'complete',
    readonly opening: L2Opening = 'side',
  ) {
    this.rng = new Rng(world.seed, `l2-bot-${profile}`);
    // Survey the station before the required pickup, retaining the battery's seeded human pacing.
    // The short approach and stand-to-interact take about 0.65 s; only the pickup starts the alarm.
    this.axeApproachAt = world.tick + Math.round((20 + new Rng(world.seed, 'l2-story').next() * 10 - 0.65) * 60);
  }
  private threats(p: P, radius: number): EntitySnapshot[] {
    return visibleThreats(this.world, p, radius);
  }
  sample(): InputFrame {
    const w = this.world,
      m = w.systems.missions!,
      s = m.state.l2;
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
    if (player.health.current <= 0 || s.seated) return frame;
    const go = walkTo(this.walker, w, frame);
    const aimStrike = (target: EntitySnapshot) => {
      const dx = target.transform.x - p.x,
        dz = target.transform.z - p.z,
        d = dHypot(dx, dz) || 1;
      frame.aimSource = 'keyboard';
      frame.aim = { x: dx / d, z: dz / d };
      frame.aimPoint = { x: target.transform.x, z: target.transform.z };
      frame.left.held = true;
    };
    const strike = (target: EntitySnapshot) => {
      aimStrike(target);
      frame.move = { x: 0, z: 0 };
    };
    // Calm and alarm: the no-axe route leaves the optional rack untouched and boards on the dispatch call.
    if (s.phase === 'calm' || s.phase === 'alarm') return this.boardTruck(frame, go, newbie);
    if (s.phase === 'ride') return frame;
    const near = this.threats(p, 2.6),
      skip = newbie && this.rng.next() < 0.15;
    if (this.profile === 'idle') return frame;
    if (this.profile === 'aggressive') return this.holdDoors(frame, p, near, go, strike);
    // Before the doors open: stand by the forecourt, out of the crew's way.
    if (!s.doorsOpenAt) {
      go(a['l2-forecourt'], 1.5, 'forecourt');
      return frame;
    }
    // Fight a little at the doors, then disengage before the crowd closes in.
    if (!this.retreatAt) this.retreatAt = s.doorsOpenAt + (newbie ? 10 : 6) * 60;
    if (near.length >= 3 || player.health.current < 70) this.retreatAt = Math.min(this.retreatAt, w.tick);
    const leaving = w.tick >= this.retreatAt;
    if (!leaving) {
      if (near[0] && !skip) strike(near[0]);
      else go(a['l2-forecourt'], 2.5, 'cover');
      return frame;
    }
    // Use a nearby health pickup while disengaging, before the next fight.
    if (this.profile === 'complete' && player.health.current < 70) {
      const kit = this.healingPickup(p);
      if (kit) {
        go(kit.transform, 0.1, `heal-${kit.id}`);
        return frame;
      }
    }
    const route = this.profile === 'complete' && this.opening === 'side' ? completeSideRoute : l2Routes[this.opening];
    // After a respawn (checkpoint restore) rejoin the route at its nearest point instead of cutting across blocks.
    if (!this.last || dist(this.last, p) > 6) {
      this.waypoint = route.reduce((best, q, i) => (dist(q, p) < dist(route[best], p) ? i : best), 0);
      this.walker.reset();
      this.detour = null;
      if (this.opening === 'alarm' && this.waypoint <= ALARM_AT) this.alarmed = false;
    }
    this.last = { x: p.x, z: p.z };
    while (this.waypoint < route.length - 1 && dist(p, route[this.waypoint]) < 2.2) this.waypoint++;
    // The last outside waypoint is close enough for the police to cover us.
    // Closing the gate with pursuers beside it hides them without clearing the
    // calm-save radius. Let the nearby officers clear them before crossing.
    if (this.profile === 'complete' && !s.crossedAt && this.waypoint >= route.length - 2 && dist(p, route[route.length - 2]) < 1.2) {
      const pursued = (w.systems.infected?.active ?? []).some(
        e => e.health.current > 0 && !e.hidden && !e.infected?.hidden && dist(p, e.transform) < 10,
      );
      if (pursued || player.health.current < 70) {
        if (near[0]) aimStrike(near[0]);
        return frame;
      }
    }
    if (this.opening === 'alarm' && !this.alarmed && this.waypoint >= ALARM_AT) return this.setOffAlarm(frame, p, go);
    // A jammed walker (crowd or corner) steps aside along a connected route.
    this.updateDetour(p, route, near.length > 0, player.health.current, newbie);
    if (this.detour) {
      go(this.detour, 0.8, `detour-${this.detour.until}`);
      return frame;
    }
    // Cover the retreat without an attackTarget command pulling us back into the crowd.
    // A completion swing must reach its pursuer before paying the movement lockout.
    const target = near[0];
    if (
      target &&
      !skip &&
      (this.profile !== 'complete' ||
        dist(p, target.transform) <= w.systems.combat!.runner.loadout.definition(w.systems.combat!.runner.loadout.current('LEFT').id).range)
    )
      aimStrike(target);
    go(route[this.waypoint], 0.6, `route-${this.waypoint}`);
    return frame;
  }
  /** Detours: a jammed walker steps aside, a losing fight breaks away, a newbie wanders now and then; stale detours end. */
  private updateDetour(
    p: EntitySnapshot['transform'],
    route: readonly { x: number; z: number }[],
    engaged: boolean,
    health: number,
    newbie: boolean,
  ): void {
    const w = this.world;
    if (jammed(this.stuck, w.tick, p, engaged)) {
      const at = this.walker.detour(w, route[this.waypoint]);
      this.detour = at ? { ...at, until: w.tick + 180 } : null;
    }
    if (this.detour && (w.tick > this.detour.until || dist(p, this.detour) < 1)) {
      this.detour = null;
      this.walker.reset();
    }
    const crowd = this.threats(p, 4);
    // Losing a fight against three or more: break away along a connected route instead of standing.
    if (!this.detour && crowd.length >= 3 && health < 45) {
      const at = this.walker.detour(w, route[this.waypoint], crowd[0].transform);
      if (at) this.detour = { ...at, until: w.tick + 150 };
    }
    if (newbie && !crowd.length && !this.detour && this.rng.next() < 0.0015) {
      const at = this.walker.detour(w, route[this.waypoint]);
      if (at) this.detour = { ...at, until: w.tick + 240 };
    }
  }
  /** The aggressive profile stays within 15 m of the doors and fights everything that comes at it (and whatever it sees close by). */
  private holdDoors(
    frame: InputFrame,
    p: EntitySnapshot['transform'],
    near: EntitySnapshot[],
    go: ReturnType<typeof walkTo>,
    strike: (target: EntitySnapshot) => void,
  ): InputFrame {
    const a = this.world.systems.missions!.def.anchors;
    // Stays within 15 m of the doors and fights everything that comes at it (and whatever it sees close by).
    const door = a['l2-door-front'];
    if (near[0]) {
      strike(near[0]);
      return frame;
    }
    const prey = this.threats(p, 8).find(e => dist(e.transform, door) <= 15);
    if (prey) go(prey.transform, 1.6, `prey-${prey.id}`);
    else go(a['l2-forecourt'], 2, 'hold');
    return frame;
  }
  /** Calm and alarm: the no-axe route leaves the optional rack untouched and boards on the dispatch call. */
  private boardTruck(frame: InputFrame, go: ReturnType<typeof walkTo>, newbie: boolean): InputFrame {
    const w = this.world,
      m = w.systems.missions!,
      s = m.state.l2!,
      a = m.def.anchors;
    if (s.phase === 'calm') {
      if (this.profile === 'no-axe') return frame;
      if (w.tick < this.axeApproachAt) return frame;
      if (!s.axe && go(a['l2-axe-rack'], 0.5, 'axe-wait')) frame.interact = true;
      return frame;
    }
    {
      if (this.profile !== 'no-axe' && m.state.steps.axe.status === 'active') {
        if (go(a['l2-axe-rack'], 0.5, 'axe')) frame.interact = !newbie || this.rng.next() < 0.5;
        return frame;
      }
      if (go(a['l2-board'], 0.5, 'board')) frame.interact = !newbie || this.rng.next() < 0.5;
      return frame;
    }
  }
  /** The nearest uncollected medkit or soda within 16 m. */
  private healingPickup(p: EntitySnapshot['transform']) {
    const w = this.world;
    return [...w.entities.iterate()]
      .filter(
        e =>
          !e.hidden &&
          e.pickup &&
          'kind' in e.pickup &&
          !e.pickup.collected &&
          (e.pickup.kind === 'medkit' || e.pickup.kind === 'soda') &&
          dist(p, e.transform) <= 16,
      )
      .sort((a, b) => dist(p, a.transform) - dist(p, b.transform))[0];
  }
  /** Set the car alarm off (interact at the car), then double back while the cluster runs to it. */
  private setOffAlarm(frame: InputFrame, p: EntitySnapshot['transform'], go: ReturnType<typeof walkTo>): InputFrame {
    const a = this.world.systems.missions!.def.anchors;
    // Set the car alarm off (interact at the car), then double back while the cluster runs to it.
    const car = a['l2-cluster-alarm'];
    if (dist(p, car) > 2.6) {
      this.waypoint = ALARM_AT;
      go(car, 2.2, 'car');
      return frame;
    }
    frame.interact = true;
    this.alarmed = true;
    this.waypoint = ALARM_AT + 1;
    return frame;
  }
}

/** Browser/debug factory for this level's supported policies. */
export const qaBot = {
  id: 'L2',
  create: ((world, policy, options) =>
    policy && policy !== 'driver' && policy !== 'evade-only'
      ? new LevelTwoBot(world, policy as L2Profile, (options as L2BotOptions | undefined)?.opening)
      : undefined) as BotFactory,
};
