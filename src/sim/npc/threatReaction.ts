/**
 * The shared threat reaction of living people (PO 2026-12-16, L6 shelter: "There should be a general rule, so every
 * pedestrian should react when there's a zombie in any level, no matter what."). Every level, no level names:
 *
 * - Perception (`perceivedThreat`): the nearest live infected within `seeM` on the same floor with a clear line of sight,
 *   any facing (people in a room with an infected notice it), or within `closeM` with any sight.
 * - Free pedestrians already notice, startle and flee through the outbreak layer (Outbreak.perceive); this module adds the
 *   reaction for people whose tick a level or plan holds in place: pose-locked story actors, sitters and sleepers on a
 *   stationary follow plan ('scripted' or 'hold'), such as sheltered survivors. They stand up (leave the seat, drop the
 *   story pose), show fear (`dangerUntil`), and run: toward the courier when she is the safer side, otherwise straight away
 *   from the threat. Once no infected has been perceived for `calmS`, they walk back to where they were and resume the
 *   saved pose and activity, so the level's script continues where it was.
 * - A level locks a person only explicitly (the civilian 'skip' takeover hook: boarding crews, drivers); nothing else does.
 */
import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import { isLiveInfected } from '../../core/liveInfected';
import { FIXED_DT } from '../../core/Clock';
import { ticks } from '../../core/maths';
import { leaveSeat } from './MorningRoutines';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Point } from './types';

export const threatReaction = {
  /** Sight range of a held person (m); clear line of sight, any facing. */
  seeM: 9,
  /** Any infected this close is noticed even without sight (m; breathing down their neck, around a pillar). */
  closeM: 2.5,
  /** Same floor: height difference above this is another level (m). */
  floorM: 1.2,
  /** Run speed while reacting (m/s; the low end of civilian flight). */
  runMs: 3.2,
  /** Walk speed back to the held spot (m/s). */
  returnMs: 1.3,
  /** So long the last metre onto the spot may take (s); then somebody stands there, and the pose is resumed on the spot all the same. */
  settleS: 3,
  /** Distance of one flight leg away from the threat (m). */
  legM: 4,
  /** A held person's flight stays within this range of the spot it held (m): past it, the next leg runs across the
   * threat's line, back toward that spot, and a person with no such leg turns to face the threat. A chaser that kept its
   * lock otherwise led a sheltered survivor 40 m down an empty tunnel, out of the courier's cover. */
  leashM: 10,
  /** The courier counts as the safe side when she is within this range (m) and farther from the threat than the person. */
  courierM: 18,
  /** Stop this far from the courier (m). */
  courierStopM: 1.6,
  /** No threat perceived for this long ends the reaction (s). */
  calmS: 2.5,
  /** A burning fire hazard this much beyond its own radius is a danger (m). */
  fireM: 2.5,
  /** Followers on a moving plan (formation, column) step away from a hostile this close, to the courier's far side (m). */
  followerFleeM: 5,
} as const;

/** The nearest live infected `e` perceives now (see module doc), or undefined. */
export function perceivedThreat(world: SimWorld, e: EntitySnapshot, seeM: number = threatReaction.seeM): EntitySnapshot | undefined {
  const ai = world.systems.infected;
  if (!ai) return undefined;
  const me = e.transform;
  let best: EntitySnapshot | undefined,
    bestD = seeM;
  for (const a of ai.active) {
    const t = a.transform;
    const d = dHypot(t.x - me.x, t.z - me.z);
    if (d >= bestD || Math.abs(t.y - me.y) > threatReaction.floorM + 0.6 || !isLiveInfected(a) || a.corpse) continue;
    if (d > threatReaction.closeM && !(world.systems.combat?.query.visible(me, t, a.id) ?? ai.nav.visible(me, t, 0))) continue;
    best = a;
    bestD = d;
  }
  return best;
}

/** Scratch for the fire query (written before each read). */
const fireQuery = { x: 0, z: 0, r: 0 };
const fireIds: number[] = [];

/** What `e` runs from now: the nearest perceived hostile body (any infected: people, animals, Alphas, the Mega), else a
 * burning fire hazard within its radius plus `fireM`. */
export function perceivedDanger(world: SimWorld, e: EntitySnapshot): Point | undefined {
  const hostile = perceivedThreat(world, e);
  if (hostile) return hostile.transform;
  fireQuery.x = e.transform.x;
  fireQuery.z = e.transform.z;
  fireQuery.r = 6 + threatReaction.fireM;
  let best: Point | undefined,
    bestD = Infinity;
  for (const id of world.spatial.query(fireQuery, fireIds)) {
    const h = world.entities.get(id);
    const hz = h?.hazard;
    if (!h || hz?.kind !== 'fire' || hz.activeUntil <= world.tick) continue;
    const d = dHypot(h.transform.x - e.transform.x, h.transform.z - e.transform.z);
    if (d <= hz.radius + threatReaction.fireM && d < bestD) {
      best = h.transform;
      bestD = d;
    }
  }
  return best;
}

/**
 * One tick of the shared reaction for a person a stationary plan holds; true = the reaction owns this tick (the plan is
 * skipped). Armed allies are not handled here (they fight from their post).
 */
export function reactHeld(world: SimWorld, e: EntitySnapshot): boolean {
  const c = e.civilian;
  if (!c || e.hidden || e.passengerOf !== undefined || c.ally?.gun || c.enclosureAnimal || c.pet) return false;
  const tick = world.tick,
    threat = perceivedDanger(world, e);
  let r = c.startled;
  if (threat) {
    if (!r) {
      const step = c.scheduleStep ?? 0;
      r = c.startled = {
        home: { x: e.transform.x, z: e.transform.z },
        yaw: e.transform.yaw,
        story: c.story ? { ...c.story } : null,
        activity: c.schedule?.[step] ? structuredClone(c.schedule[step]) : undefined,
        step,
        calmAt: 0,
        threat: { x: threat.x, z: threat.z },
      };
      leaveSeat(e);
      world.events.emit({ type: 'civilian.state', tick, id: e.id, state: 'flee', until: tick });
    }
    r.threat.x = threat.x;
    r.threat.z = threat.z;
    r.calmAt = tick + ticks(threatReaction.calmS);
    delete r.settleAt;
  }
  if (!r) return false;
  c.story = null;
  if (c.survivor) c.survivor.cover = false;
  if (tick < r.calmAt) {
    c.state = 'flee';
    c.dangerUntil = Math.max(c.dangerUntil ?? 0, tick + 30);
    // Run while the danger is perceived; once it is gone, stand alert facing where it was until calm.
    const goal = threat ? flightGoal(world, e, r.threat, r.home) : undefined;
    if (goal) world.followers.move(e, goal.at, threatReaction.runMs, c, goal.stop);
    else face(e, r.threat);
    world.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
  // Calm again: walk back to the held spot, then resume the saved pose and activity.
  c.state = 'calm';
  const away = dHypot(e.transform.x - r.home.x, e.transform.z - r.home.z);
  if (away > 0.3) {
    const fromX = e.transform.x,
      fromZ = e.transform.z;
    // Walking on while the route still makes progress; an arrival short of the spot (the walk's own stop) or a stall ends it.
    if (world.followers.move(e, r.home, threatReaction.returnMs, c, 0.2) && dHypot(e.transform.x - fromX, e.transform.z - fromZ) > 1e-3) {
      world.spatial.set(e.id, e.transform.x, e.transform.z);
      return true;
    }
  }
  // No way back (a body or a closed door in between): stay standing here, alert, and hand the tick back to the plan.
  if (away > 1 && tick - r.calmAt < 120) return true; // a body in the way: try again for up to 2 s
  if (away > 1) {
    delete c.startled;
    world.events.emit({ type: 'civilian.state', tick, id: e.id, state: 'calm', until: tick });
    return false;
  }
  r.settleAt ??= tick;
  if (away > 0.02 && tick - r.settleAt < ticks(threatReaction.settleS)) {
    // The last step onto the spot, straight and at a walk; the route stops short of it or found somebody in its way.
    const step = Math.min(away, threatReaction.returnMs * FIXED_DT) / away;
    e.transform.x += (r.home.x - e.transform.x) * step;
    e.transform.z += (r.home.z - e.transform.z) * step;
    world.spatial.set(e.id, e.transform.x, e.transform.z);
    if (away * (1 - step) > 0.02) return true;
  }
  restore(world, e);
  return true;
}

/** Where a held person runs this tick: to the courier when she is the safer side, else one leg away from the threat
 * (across it, toward `home`, once the away leg would leave the leash). */
function flightGoal(world: SimWorld, e: EntitySnapshot, threat: Point, home: Point): { at: Point; stop: number } | undefined {
  const me = e.transform,
    nav = world.systems.infected!.nav,
    courier = world.entities.get(1);
  const mine = dHypot(me.x - threat.x, me.z - threat.z);
  if (courier && courier.health.current > 0 && !courier.hidden) {
    const p = courier.transform,
      toCourier = dHypot(p.x - me.x, p.z - me.z),
      courierThreat = dHypot(p.x - threat.x, p.z - threat.z);
    // Running past the infected to reach her is not safer: the courier must lie away from the threat.
    const away = (p.x - me.x) * (me.x - threat.x) + (p.z - me.z) * (me.z - threat.z) > 0;
    if (toCourier < threatReaction.courierM && courierThreat > mine && (away || toCourier < 3)) {
      if (toCourier <= threatReaction.courierStopM + 0.2) return undefined;
      return { at: { x: p.x, z: p.z }, stop: threatReaction.courierStopM };
    }
  }
  const d = mine || 1,
    ux = (me.x - threat.x) / d,
    uz = (me.z - threat.z) / d,
    fromHome = dHypot(me.x - home.x, me.z - home.z);
  // A leg that ends farther than the leash (and farther than now) from the held spot is not taken.
  const leg = (dx: number, dz: number): Point | undefined => {
    const cell = nav.nearestCell(me.x + dx * threatReaction.legM, me.z + dz * threatReaction.legM, 0.35);
    if (cell < 0) return undefined;
    const at = { x: nav.x(cell), z: nav.z(cell) },
      out = dHypot(at.x - home.x, at.z - home.z);
    // A cornered person (the nearest clear cell is no farther from the threat) turns to face it instead of running into it.
    if (dHypot(at.x - threat.x, at.z - threat.z) <= mine + 0.3) return undefined;
    return out > threatReaction.leashM && out > fromHome ? undefined : at;
  };
  // Across the threat's line: the side nearer the held spot first.
  const side = (home.x - me.x) * -uz + (home.z - me.z) * ux >= 0 ? 1 : -1;
  const at = leg(ux, uz) ?? leg(-uz * side, ux * side) ?? leg(uz * side, -ux * side);
  return at ? { at, stop: 0.2 } : undefined;
}

function face(e: EntitySnapshot, p: Point): void {
  const yaw = -dAtan2(p.z - e.transform.z, p.x - e.transform.x);
  const delta = dAtan2(dSin(yaw - e.transform.yaw), dCos(yaw - e.transform.yaw));
  e.transform.yaw += Math.max(-0.12, Math.min(0.12, delta));
}

/** Back on the held spot: the saved yaw, story pose and activity (a sitter takes its seat again). */
function restore(world: SimWorld, e: EntitySnapshot): void {
  const c = e.civilian!,
    r = c.startled!;
  e.transform.x = r.home.x;
  e.transform.z = r.home.z;
  e.transform.yaw = r.yaw;
  if (r.activity && c.schedule && c.schedule[r.step]) {
    c.schedule[r.step] = r.activity;
    c.scheduleStep = r.step;
    c.activityStarted = world.tick - 36;
    c.activityUntil = world.tick + Math.max(1, r.activity.ticks);
  }
  c.story = r.story ? { ...r.story, start: world.tick } : null;
  delete c.startled;
  world.spatial.set(e.id, e.transform.x, e.transform.z);
  world.events.emit({ type: 'civilian.state', tick: world.tick, id: e.id, state: 'calm', until: world.tick });
}
