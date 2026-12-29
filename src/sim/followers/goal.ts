import { dHypot } from '../../core/deterministicMath';
import type { NavGrid } from '../nav/NavGrid';
import { avoidFieldFire } from '../steering/avoidFieldFire';
import { corpseDetour } from '../steering/corpseDetour';
import type { Point } from '../npc/types';
import type { WalkPolicy } from '../locomotion/walk';
import { startDelayTicks, swayOffset } from '../group/groupNature';
import type { SimWorld } from '../root/SimWorld';
import { actorRadius } from '../world/SolidRegistry';
import type { EntitySnapshot } from '../world/types';

/**
 * Follower goal selection: the one place a follower's walk target, stop distance and pace for this tick are decided
 * from the slot or point its owner asked for. The corpse approach, contact yield (the companion steps off a held body's route), squad
 * catch-up headroom, the resting reaction delay, walking sway, field-fire detours and the route policy (corner routing,
 * far flow field) are applied here; `Followers.move` then walks the result.
 */

/** A routed follower whose goal is farther than this (m) takes the courier's reverse flow field first. */
export const FLOW_BEYOND_M = 30;

export interface FollowerGoal {
  x: number;
  z: number;
  stop: number;
  speed: number;
  routed?: boolean;
  /** Distance at which a routed goal uses the shared flow field; ordinary goals use the far-route distance. */
  flowFromM?: number;
  waypointBrake?: number;
}

/** This tick's goal, stop distance and pace for follower `e` asked to walk to `target`, or null (no way round a field fire). */
export function followerGoal(
  world: SimWorld,
  e: EntitySnapshot,
  target: Point,
  speed: number,
  stop: number,
  nav: NavGrid,
): FollowerGoal | null {
  const leg = corpseApproach(world, e, target);
  if (leg !== target) {
    target = leg;
    stop = 0;
  }
  const yieldGoal = world.hooks.followers?.contactGoal?.(world, e, nav);
  if (yieldGoal) {
    target = yieldGoal;
    stop = 0.1;
  }
  const travel = world.hooks.followers?.travel?.plan(world, e, target, speed, stop);
  speed = travel?.speed ?? speed;
  const survivor = e.civilian?.survivor;
  if (survivor?.mode === 'follow' && !e.civilian!.vehicleYield && stop <= 0.5) {
    // A resting follower sets off a personal beat after it is asked to (it holds where it stands meanwhile).
    if (reacting(world, e, target, stop))
      return { x: e.transform.x, z: e.transform.z, stop: Infinity, speed: 0, routed: travel?.routed, flowFromM: travel?.flowFromM };
    target = sway(world, e, target, nav);
  }
  const field = world.systems.hazards?.fieldFire;
  if (field && (e.companion || e.escort || e.civilian?.survivor?.mode === 'follow' || e.civilian?.ally?.follow)) {
    const footprint = actorRadius(e);
    const detour = avoidFieldFire(
      e.transform,
      target,
      field.cells,
      point => nav.clear(point.x, point.z, footprint) && nav.visible(e.transform, point, footprint),
    );
    if (!detour) return null;
    if (detour !== target) {
      target = detour;
      stop = 0.1;
    }
  }
  return {
    x: target.x,
    z: target.z,
    stop,
    speed,
    routed: travel?.routed,
    flowFromM: travel?.flowFromM,
    waypointBrake: travel?.waypointBrake,
  };
}

/** Keep walking the planned detour while making progress. Only a stopped follower whose corner is
 * occupied within a body width needs to skip it, and only with a clear sweep to the next point. */
function passedCorner(world: SimWorld, e: EntitySnapshot, corner: Point, next: Point): boolean {
  const p = e.transform,
    gap = dHypot(corner.x - p.x, corner.z - p.z);
  if (gap < 0.15) return true;
  const radius = actorRadius(e);
  if (gap > 2 * radius || (e.motion?.speed ?? 0) > 0.1 || world.solids.clear({ ...corner, y: p.y }, radius, e.id)) return false;
  const dx = next.x - p.x,
    dz = next.z - p.z,
    length = dHypot(dx, dz);
  return length < 0.15 || world.solids.sweep(e, { x: dx / length, z: dz / length }, length, radius) >= length;
}

/** A large corpse is a physical body outside the route grid: a following survivor whose way to its goal a corpse
 * blocks keeps a swept detour round it (corpseDetour) until each leg is reached (recomputing an arc every tick orbits
 * the body). The route remembers the goal it was planned for; once a walking slot has moved on 1.5 m it is replanned. */
const corpseRetryTicks = 30;
function corpseApproach(world: SimWorld, e: EntitySnapshot, target: Point): Point {
  const s = e.civilian?.survivor;
  if (s?.mode !== 'follow') return target;
  // The route ends with the goal it was planned for: a goal that moved on (a walking slot) drops the stale legs.
  const route = s.corpseRoute;
  if (route && (route.length < 2 || dHypot(route[route.length - 1].x - target.x, route[route.length - 1].z - target.z) > 1.5))
    delete s.corpseRoute;
  while (s.corpseRoute && s.corpseRoute.length > 1 && passedCorner(world, e, s.corpseRoute[0], s.corpseRoute[1])) s.corpseRoute.shift();
  if (s.corpseRoute?.length === 1) delete s.corpseRoute;
  // A search that found no detour (null) waits half a second before the next try: it spends up to 512 swept nodes, and 45
  // followers bunched at a gorilla corpse while the courier walked on ran it every tick (PO 12-16, 30-54 ms ticks).
  if (s.corpseHold) s.corpseHold--;
  else if (!s.corpseRoute) {
    const path = corpseDetour(world, e, target);
    if (path?.length) s.corpseRoute = [...path, { x: target.x, z: target.z }];
    else if (path === null) s.corpseHold = corpseRetryTicks;
  }
  return s.corpseRoute?.[0] ?? target;
}

/** How follower `e` routes to `goal`: corner routing for the bodies the level routes, the courier's reverse flow field
 * for far routed followers (and a separated companion in a breach catch-up), the full body clearance round posts. */
export function followerRoute(world: SimWorld, e: EntitySnapshot, goal: FollowerGoal, nav: NavGrid): WalkPolicy {
  const footprint = actorRadius(e),
    routed = goal.routed ?? false;
  // Far routed followers share the courier's reverse flow field rather than starving long per-officer searches; cage
  // lookouts route on their own.
  const distance = dHypot(goal.x - e.transform.x, goal.z - e.transform.z);
  const flowFromM = goal.flowFromM ?? FLOW_BEYOND_M;
  const flow = routed && !e.companion?.arenaWait && distance > flowFromM;
  // Reserve the full body around posts when the actual goal has that room (a goal beside a bench needs the narrow approach).
  const wide = footprint + 0.4;
  const routeRadius = e.companion && !routed && nav.clear(goal.x, goal.z, wide, true) ? wide : undefined;
  const companion = e.companion && !e.companion.arenaWait ? e : null,
    aheadPoints = Math.round(2 / world.rules.followers.trail.stepM);
  return {
    routed,
    waypointBrake: goal.waypointBrake,
    flow,
    routeRadius,
    trail: companion ? () => world.followers.trail.ahead(companion.transform, 3, aheadPoints) : undefined,
  };
}

/** True while a follower that rested for half a second still waits out its personal reaction delay. */
function reacting(world: SimWorld, e: EntitySnapshot, target: Point, stop: number): boolean {
  const s = e.civilian!.survivor!,
    tick = world.tick,
    delay = startDelayTicks(e, world.rules.followers.startDelayScale);
  // A zero scale gives a zero wait through the same reaction clock.
  if (s.restAt === undefined || tick - s.restAt < 30 || dHypot(target.x - e.transform.x, target.z - e.transform.z) <= stop) return false;
  if (s.stirAt === undefined || tick - s.stirAt > delay + 30) s.stirAt = tick;
  if (tick - s.stirAt >= delay) return false;
  // Fear is immediate: nobody dawdles with an infected anywhere near.
  return !world.systems.infected!.active.some(
    o => o.health.current > 0 && !o.hidden && dHypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) < 20,
  );
}

/** Walking followers wander slowly to either side of their slot instead of moving on parallel rails. */
function sway(world: SimWorld, e: EntitySnapshot, target: Point, nav: NavGrid): Point {
  const v = world.entities.get(1)?.survivor?.velocity,
    speed = v ? dHypot(v.x, v.z) : 0;
  // Calm already includes slot wander in its bounded tracking velocity.
  const followers = world.rules.followers;
  const amplitude = e.civilian?.survivor?.briskAt === world.tick ? (followers.briskSwayM ?? followers.swayM) : followers.swayM;
  if (!v || speed <= 0.8) return target;
  const offset = swayOffset(e.id, world.tick, amplitude);
  // A level that wants no sway sets the amplitude to 0, which makes the offset zero and leaves the goal where it is.
  if (offset === 0) return target;
  const swayed = { x: target.x - (v.z / speed) * offset, z: target.z + (v.x / speed) * offset };
  return nav.clear(swayed.x, swayed.z, 0.4) && nav.visible(e.transform, swayed, 0.35) ? swayed : target;
}
