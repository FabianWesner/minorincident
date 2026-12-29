/**
 * NPC walking: the body motor of every non-infected walker (`npcStep`: crowd locomotion, traffic overlap) and
 * `walkNpc`, the steering call (`steer`, immediate bounded route) civilians, arena animals and the follower controller
 * use to reach a point. Follower goal selection (slots, pace, contact yield, sway, corpse approach) lives in
 * src/sim/followers; this module only walks to the goal it is given.
 */
import { actorRadius } from '../world/SolidRegistry';
import { moveAgent } from './AgentMotion';
import { fleeMotionLimits } from '../../core/MotionResponse';
import { steer, type SteerResult } from '../steering/steer';
import { navFor } from '../steering/grids';
import type { RouteState } from '../steering/route';
import type { NavGrid } from '../nav/NavGrid';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Point } from '../npc/types';

/** How a walker routes: `routed` = body-clear corner routing with waypoint braking (narrow passages; `waypointBrake` = its
 * gain, higher brakes later); `flow` = take the
 * courier's reverse flow field first (far followers); `routeRadius` = first search clearance; `trail` = the companion's
 * courier trail for Unstick. */
export interface WalkPolicy {
  routed?: boolean;
  waypointBrake?: number;
  flow?: boolean;
  routeRadius?: number;
  trail?: () => Point | null;
}

/** Walk `e` toward `goal` at `speed` (m/s) through the steering core and return the steering result. */
export function walkNpc(
  world: SimWorld,
  e: EntitySnapshot,
  goal: Point,
  speed: number,
  route: RouteState,
  stop = 0.1,
  budget = 1600,
  nav: NavGrid = navFor(world, e, 'follower'),
  policy: WalkPolicy = {},
): SteerResult {
  const footprint = actorRadius(e);
  return steer(world, e, route, goal.x, goal.z, {
    nav,
    speed,
    radius: footprint,
    stop,
    gain: 4,
    waypointBrake: policy.routed ? (policy.waypointBrake ?? 4) : undefined,
    solve: { budget, pendingTicks: e.civilian?.ally?.run ? Math.max(4, Math.ceil(48_000 / budget)) : undefined },
    flow: policy.flow ? 'first' : undefined,
    routeRadius: policy.routeRadius,
    unstick: { radius: footprint, sweptStep: true, trail: policy.trail },
    move: (vx, vz) => {
      npcStep(world, e, vx / 60, vz / 60, nav);
      world.spatial.set(e.id, e.transform.x, e.transform.z);
    },
  });
}

/** One motor step of an NPC body (dx, dz in metres this tick): crowd locomotion with the follower tracking response (a
 * panicking civilian bolts with `fleeMotionLimits`); a civilian or escort step into traffic is undone. Passengers and bodies
 * waiting for admission do not move. */
export function npcStep(world: SimWorld, e: EntitySnapshot, dx: number, dz: number, nav: NavGrid = navFor(world, e, 'follower')): void {
  if (e.passengerOf !== undefined || e.pendingAdmission) return;
  world.solids.wrote(e, 'npc.move');
  const x = e.transform.x,
    z = e.transform.z;
  // At its catch-up pace the ordinary crowd response carries the dog several metres beyond a corner before it can turn
  // back toward the courier. Calm personal-space corrections already track her swept step; motor lag must not let the
  // accelerating courier overtake that correction.
  moveAgent(
    e,
    dx * 60,
    dz * 60,
    nav,
    world.tick,
    actorRadius(e),
    e.civilian?.ally?.follow?.spacingAt === world.tick,
    world.followers.tracking(e) ?? (panicking(e) ? fleeMotionLimits : undefined),
  );
  if ((e.civilian || e.escort) && world.systems.npcs!.traffic.overlaps(e.transform)) {
    e.transform.x = x;
    e.transform.z = z;
  }
}

/** A civilian in panic flight (survivors and allies reuse the flee state for their own walks and keep their response). */
function panicking(e: EntitySnapshot): boolean {
  const c = e.civilian;
  return c?.state === 'flee' && !c.survivor && !c.ally;
}
