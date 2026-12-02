import { dHypot } from '../../core/deterministicMath';
import type { NavGrid } from '../nav/NavGrid';
import { contactYieldTicks, yieldsTo } from '../locomotion/AgentMotion';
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
const FLOW_BEYOND_M = 30;

export interface FollowerGoal {
  x: number;
  z: number;
  stop: number;
  speed: number;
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
  const c = e.companion;
  if (contactYieldTicks(world) !== undefined && c && c.state !== 'hide') {
    contactYield(world, e, nav);
    // Keep the leg through its first successful step: the 2 m follow stop would swallow this local 1.5 m yielding goal.
    if (c.contactYield) {
      target = c.contactYield;
      stop = 0.1;
    }
  }
  const follow = e.civilian?.ally?.follow;
  const leader = follow && world.rules.followers.routeFollowers === 'companion-and-squad' ? world.entities.get(follow.targetId) : null;
  if (follow && leader) {
    // Match nearby formation travel to the courier; a calm officer behind his slot gets headroom over her pace in
    // proportion to the slot error (capped at exactly her pace he could never close a gap once it opened).
    const capMs = world.rules.followers.squadCatchUpCapMs;
    const leaderSpeed = dHypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0);
    const slotError = Math.max(0, dHypot(target.x - e.transform.x, target.z - e.transform.z) - stop);
    const catchUp = e.civilian!.ally!.targetId ? (capMs !== null ? Math.min(capMs, slotError) : 0) : slotError * 2;
    if (leaderSpeed > 0.5 && dHypot(e.transform.x - leader.transform.x, e.transform.z - leader.transform.z) <= follow.maxM + 2)
      speed = Math.min(speed, leaderSpeed + catchUp);
  }
  const survivor = e.civilian?.survivor;
  if (survivor?.mode === 'follow' && !e.civilian!.vehicleYield && stop <= 0.5) {
    // A resting follower sets off a personal beat after it is asked to (it holds where it stands meanwhile).
    if (reacting(world, e, target, stop)) return { x: e.transform.x, z: e.transform.z, stop: Infinity, speed: 0 };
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
  return { x: target.x, z: target.z, stop, speed };
}

/** A large corpse is a physical body outside the route grid: a following survivor whose way to its goal a corpse
 * blocks keeps a swept detour round it (corpseDetour) until each leg is reached (recomputing an arc every tick orbits
 * the body). The route remembers the goal it was planned for; once a walking slot has moved on 1.5 m it is replanned. */
function corpseApproach(world: SimWorld, e: EntitySnapshot, target: Point): Point {
  const s = e.civilian?.survivor;
  if (s?.mode !== 'follow') return target;
  // The route ends with the goal it was planned for: a goal that moved on (a walking slot) drops the stale legs.
  const route = s.corpseRoute;
  if (route && (route.length < 2 || dHypot(route[route.length - 1].x - target.x, route[route.length - 1].z - target.z) > 1.5))
    delete s.corpseRoute;
  while (s.corpseRoute && s.corpseRoute.length > 1 && dHypot(e.transform.x - s.corpseRoute[0].x, e.transform.z - s.corpseRoute[0].z) < 0.15)
    s.corpseRoute.shift();
  if (s.corpseRoute?.length === 1) delete s.corpseRoute;
  if (!s.corpseRoute) {
    const path = corpseDetour(world, e, target);
    if (path?.length) s.corpseRoute = [...path, { x: target.x, z: target.z }];
  }
  return s.corpseRoute?.[0] ?? target;
}

/** How follower `e` routes to `goal`: corner routing for the bodies the level routes, the courier's reverse flow field
 * for far routed followers (and a separated companion in a breach catch-up), the full body clearance round posts. */
export function followerRoute(world: SimWorld, e: EntitySnapshot, goal: Point, nav: NavGrid): WalkPolicy {
  const footprint = actorRadius(e),
    routes = world.rules.followers.routeFollowers;
  const routed =
    (!!(e.civilian?.ally?.follow || e.companion) && routes === 'companion-and-squad') ||
    (routes !== 'none' && !!e.companion) ||
    (routes === 'companion-and-followers' && e.civilian?.survivor?.mode === 'follow');
  // Far routed followers share the courier's reverse flow field rather than starving long per-officer searches; cage
  // lookouts route on their own.
  const distance = dHypot(goal.x - e.transform.x, goal.z - e.transform.z);
  const flowFromM = e.companion ? Math.min(FLOW_BEYOND_M, world.systems.npcs?.companion.flowFromM ?? Infinity) : FLOW_BEYOND_M;
  const flow = routed && !e.companion?.arenaWait && distance > flowFromM;
  // Reserve the full body around posts when the actual goal has that room (a goal beside a bench needs the narrow approach).
  const wide = footprint + 0.4;
  const routeRadius = e.companion && !routed && nav.clear(goal.x, goal.z, wide, true) ? wide : undefined;
  const companion = e.companion && !e.companion.arenaWait ? e : null,
    aheadPoints = Math.round(2 / world.rules.followers.trail.stepM);
  return {
    routed,
    flow,
    routeRadius,
    trail: companion ? () => world.followers.trail.ahead(companion.transform, 3, aheadPoints) : undefined,
  };
}

/** The companion's body has held a follower or the courier (AgentMotion counts it): pick a clear spot off that body's
 * route, or let it pass. */
function contactYield(world: SimWorld, e: EntitySnapshot, nav: NavGrid): void {
  const c = e.companion;
  if (!c || c.state === 'hide') return;
  if (
    c.contactYield &&
    (world.tick >= c.contactYield.until || dHypot(c.contactYield.x - e.transform.x, c.contactYield.z - e.transform.z) < 0.2)
  )
    delete c.contactYield;
  if (c.contactYield || (c.contactRejected ?? 0) < contactYieldTicks(world)!) return;
  const blocker = world.entities.get(c.contactFrom?.blocker ?? -1);
  if (!blocker || !yieldsTo(blocker)) return;
  // Step off the held body's route: perpendicular to where it is trying to go (its route, not just the line between the
  // two), at least 1 m.
  const v = blocker.id === 1 ? blocker.survivor?.velocity : blocker.locomotion && { x: blocker.locomotion.vx, z: blocker.locomotion.vz };
  const along =
    v && dHypot(v.x, v.z) > 0.2 ? { x: v.x, z: v.z } : { x: e.transform.x - blocker.transform.x, z: e.transform.z - blocker.transform.z };
  const length = dHypot(along.x, along.z) || 1,
    radius = actorRadius(e);
  search: for (const reach of [1.5, 1, 2])
    for (const sign of [-1, 1]) {
      const direction = { x: (-along.z / length) * sign, z: (along.x / length) * sign };
      const side = { x: e.transform.x + direction.x * reach, z: e.transform.z + direction.z * reach };
      if (
        !nav.visible(e.transform, side, radius) ||
        !world.solids.clear({ ...side, y: e.transform.y }, radius, e.id) ||
        world.solids.sweep(e, direction, reach) < reach - 0.01
      )
        continue;
      c.contactYield = { ...side, until: world.tick + 90 };
      break search;
    }
  // Wedged in a pocket with no clear spot: let the held body walk past the dog rather than lock both for good.
  if (!c.contactYield) c.letPass = { id: blocker.id, until: world.tick + 120 };
}

/** True while a follower that rested for half a second still waits out its personal reaction delay. */
function reacting(world: SimWorld, e: EntitySnapshot, target: Point, stop: number): boolean {
  if (world.rules.followers.startDelayScale <= 0) return false;
  const s = e.civilian!.survivor!,
    tick = world.tick,
    delay = startDelayTicks(e, world.rules.followers.startDelayScale);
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
  if (!v || speed <= 0.8 || amplitude === 0) return target;
  const offset = swayOffset(e.id, world.tick, amplitude);
  const swayed = { x: target.x - (v.z / speed) * offset, z: target.z + (v.x / speed) * offset };
  return nav.clear(swayed.x, swayed.z, 0.4) && nav.visible(e.transform, swayed, 0.35) ? swayed : target;
}
