/**
 * Flight rules of the panic layer (Outbreak.flee), shared by every level:
 * - a flight that gains no ground is never held in the running state: beside its gathering spot the person settles there,
 *   otherwise the refuge counts as unreachable and another one is chosen; with no way out (three refuges tried, or open
 *   ground that leads nowhere) the person is cornered and cowers where it stands for a while before trying again;
 * - the straight run away from a threat turns to the nearest clear heading instead of pressing into a wall;
 * - panic is contagious: a calm person who sees someone running in flight notices it like a threat, and flees from what
 *   the runner flees from; an infected in full chase is heard a few metres off whatever the facing (ThreatScan).
 * Pure helpers over plain state; all timers are sim ticks, all choices are seeded by the agent's own identity.
 */
import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import { ticks } from '../../core/maths';
import type { Civilian, Point } from '../npc/types';
import type { EntitySnapshot } from '../world/types';
import type { SimWorld } from '../root/SimWorld';
import type { NavGrid } from '../nav/NavGrid';
import { keyed } from '../world/AgentKeys';
import { sideOf } from '../../core/agent';
import { dropPath } from '../steering/route';
import { npcStep } from '../locomotion/walk';

export const flight = {
  /** A flight that nets less than `progressM` in this long has stalled. */
  stallTicks: ticks(1.5),
  progressM: 0.4,
  /** A stalled runner this close to its gathering spot settles where it stands (m). */
  settleM: 2,
  /** Refuges tried before a runner that reaches none counts as cornered, and how long it then cowers before trying again. */
  refugeTries: 3,
  corneredTicks: ticks(10),
  /** A fleeing person at least this fast (m/s) is a visible sign of danger to calm people. */
  runnerMs: 2,
  /** An infected in chase or attack is heard this far by a person facing away (m): nobody stands calm with a sprinting infected a few steps behind. */
  chaseHeardM: 6,
  /** Probe distance of the clear-heading test (m) and its body radius. */
  headingProbeM: 1.2,
  bodyM: 0.35,
} as const;

type Panic = NonNullable<Civilian['panic']>;

/** Samples the flight's progress; true once per stall window when the runner has not gained `progressM`. */
export function flightStalled(panic: Panic, at: Point, tick: number): boolean {
  if (
    !panic.flightFrom ||
    panic.flightAt === undefined ||
    dHypot(at.x - panic.flightFrom.x, at.z - panic.flightFrom.z) > flight.progressM
  ) {
    panic.flightFrom = { x: at.x, z: at.z };
    panic.flightAt = tick;
    return false;
  }
  if (tick - panic.flightAt < flight.stallTicks) return false;
  panic.flightAt = tick;
  return true;
}

/** Ends the watchdog (the person calmed down or changed plan). */
export function resetFlight(panic: Panic, forget = false): void {
  delete panic.flightFrom;
  delete panic.flightAt;
  if (forget) delete panic.avoid;
}

/** Headings tried, in order, as turns from "straight away": ahead, then alternately to the agent's side and the other. */
const turns = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9];
const heading = { x: 0, z: 0 };
/**
 * Unit heading away from `threat` with clear ground `headingProbeM` ahead; `side` (+1/-1, the agent's own) picks which
 * way it turns first when straight away is blocked. Straight away when nothing is clear (the caller's step then slides).
 * Returns a shared scratch point: read it before the next call.
 */
export function clearHeadingAway(clear: (x: number, z: number, radius: number) => boolean, at: Point, threat: Point, side: number): Point {
  const base = dAtan2(at.z - threat.z, at.x - threat.x);
  for (const turn of turns) {
    const a = base + turn * side;
    heading.x = dCos(a);
    heading.z = dSin(a);
    if (clear(at.x + heading.x * flight.headingProbeM, at.z + heading.z * flight.headingProbeM, flight.bodyM)) return heading;
  }
  heading.x = dCos(base);
  heading.z = dSin(base);
  return heading;
}

/** Someone running in flight: calm people who see them panic too. */
export function runsInPanic(e: EntitySnapshot): boolean {
  return e.civilian?.state === 'flee' && !e.hidden && e.health.current > 0 && (e.motion?.speed ?? 0) >= flight.runnerMs;
}

/** One flight step away from the person's threat on the nearest clear heading. */
export function runAway(world: SimWorld, e: EntitySnapshot, nav: NavGrid): void {
  const c = e.civilian!,
    away = clearHeadingAway((x, z, r) => nav.clear(x, z, r), e.transform, c.threat, sideOf(keyed(e)));
  npcStep(world, e, (away.x * c.panic!.fleeSpeed) / 60, (away.z * c.panic!.fleeSpeed) / 60);
}

/** Nowhere to run (no reachable refuge, no clear ground): marks the person cornered; the caller settles it where it stands.
 * Each further dead end is waited out longer, and the next attempt gives up after one refuge. */
export function corner(e: EntitySnapshot, tick: number): EntitySnapshot {
  const panic = e.civilian!.panic!;
  panic.refuge = null;
  panic.cornerings = Math.min(3, (panic.cornerings ?? 0) + 1);
  panic.corneredUntil = tick + flight.corneredTicks * panic.cornerings;
  return e;
}

/**
 * A flight towards a refuge spot (`left` metres away; `exit`: a map edge) has stalled. Beside the spot the person settles
 * there (`settle`); with its tries used up it is cornered (`cornered`, see `corner`); otherwise this refuge counts as
 * unreachable from here and the next choice leaves it out (`repick`).
 */
export function stalledFlight(e: EntitySnapshot, tick: number, exit: boolean, left: number): 'settle' | 'cornered' | 'repick' {
  const c = e.civilian!,
    panic = c.panic!;
  if (!exit && left <= flight.settleM) return 'settle';
  if ((panic.avoid?.length ?? 0) + 1 >= (panic.cornerings ? 1 : flight.refugeTries)) {
    corner(e, tick);
    return 'cornered';
  }
  if (panic.refuge) (panic.avoid ??= []).push(panic.refuge);
  panic.refuge = null;
  panic.target = null;
  panic.repickAt = tick;
  dropPath(c, 'path');
  c.goal = -1;
  return 'repick';
}
