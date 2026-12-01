/**
 * Steering core (wave 3 lane B). Owns the move-to-target steering every actor kind uses: the shared string-pulled
 * grid route (`steerRoute`, formerly `NavGrid.steer`). NavGrid stays the grid primitive (cells, sight lines, A*);
 * this module decides where an actor walks next.
 */
import { dHypot } from '../../core/deterministicMath';
import { PathSearch, type NavGrid } from '../ai/NavGrid';
import type { Npcs } from '../npc/Npcs';
import type { Point } from '../npc/types';
import type { EntitySnapshot } from '../world/types';
import { actorRadius } from '../world/SolidRegistry';
import { avoidFieldFire } from '../npc/avoidFieldFire';

/** Coarse look-ahead offsets (path nodes) for budgeted NPC steering. */
const lookAhead = [40, 30, 22, 15, 10, 6, 3, 1, 0];

/** Each route's own A* frontier: a budgeted search longer than one call resumes on the next (same start, goal, grid). */
const routeSearches = new WeakMap<object, PathSearch>();
function routeSearch(nav: NavGrid, route: { path: number[] }, from: number, to: number, budget: number): boolean {
  let search = routeSearches.get(route);
  if (!search) routeSearches.set(route, (search = new PathSearch()));
  return nav.search(search, from, to, budget, route.path) === 'found';
}

/** Shared string-pulled route: skip all visible waypoints, so actors do not zig-zag on the grid. */
/** `nearest`: when the target is unreachable (a click into a fenced yard), route to the reachable cell closest to it. */
export function steerRoute(
  nav: NavGrid,
  position: { x: number; z: number },
  target: { x: number; z: number },
  route: { path: number[]; goal: number; pathIndex: number; hold?: number },
  radius: number,
  waypoint: { x: number; z: number },
  budget = 1600,
  nearest = false,
  lookAheadCells = 40,
): boolean {
  if (nearest && nav.hasPlayerMask)
    return steerRoute(nav.forPlayer(radius), position, target, route, radius, waypoint, budget, nearest, lookAheadCells);
  if (nearest && nav.playerRouteBounds) {
    const b = nav.playerRouteBounds,
      margin = Math.max(radius, nav.clearance);
    target = {
      x: Math.max(b.x0 + margin, Math.min(b.x1 - margin, target.x)),
      z: Math.max(b.z0 + margin, Math.min(b.z1 - margin, target.z)),
    };
  }
  // Budgeted NPC steering skips the direct sweep to far targets (a 100 m refuge line test per agent per tick); the
  // routed look-ahead below covers them.
  const far = Number.isFinite(budget) && Math.abs(target.x - position.x) + Math.abs(target.z - position.z) > 30;
  if (!far && nav.visible(position, target, radius)) {
    route.path.length = 0;
    route.goal = -1;
    Object.assign(waypoint, target);
    return true;
  }
  const to = nav.nearestCell(target.x, target.z, radius);
  if (to !== route.goal || route.pathIndex >= route.path.length) {
    let from = nav.nearestCell(position.x, position.z, radius);
    // A closest cell across a collider corner is not a reachable starting point.
    if (from >= 0 && !nav.visible(position, { x: nav.x(from), z: nav.z(from) }, radius)) {
      let distance = Infinity;
      from = -1;
      for (let dz = -3; dz <= 3; dz++)
        for (let dx = -3; dx <= 3; dx++) {
          const cell = nav.cell(position.x + dx * nav.cellSize, position.z + dz * nav.cellSize);
          if (cell < 0 || nav.blocked[cell]) continue;
          const point = { x: nav.x(cell), z: nav.z(cell) },
            d = (point.x - position.x) ** 2 + (point.z - position.z) ** 2;
          if (d < distance && nav.visible(position, point, radius)) {
            from = cell;
            distance = d;
          }
        }
    }
    if (!(nearest ? nav.reachPath(from, target, route.path, budget) : routeSearch(nav, route, from, to, budget))) return false;
    // Align with that visible start before rounding the first corner.
    if (from >= 0) route.path.unshift(from);
    route.goal = to;
    route.pathIndex = 0;
    route.hold = 0;
  }
  while (
    route.pathIndex < route.path.length &&
    dHypot(position.x - nav.x(route.path[route.pathIndex]), position.z - nav.z(route.path[route.pathIndex])) < 0.12
  ) {
    const next = route.path[route.pathIndex + 1];
    if (next !== undefined && !nav.visible(position, { x: nav.x(next), z: nav.z(next) }, radius)) break;
    route.pathIndex++;
  }
  // Look ahead a bounded window: line tests over a whole cross-district path cost ~30 ms per call.
  // NPC steering (finite budget) samples the window coarsely: forty line tests per agent per tick dominated crowded
  // scenes (E20 rescue: ~16 ms/tick); bots and vehicles (infinite budget) keep the exact farthest-visible node.
  if (Number.isFinite(budget)) {
    // Walking the straight segment toward the chosen node keeps it visible: re-run the look-ahead every fourth tick.
    if (route.hold && route.pathIndex < route.path.length) {
      route.hold--;
      waypoint.x = nav.x(route.path[route.pathIndex]);
      waypoint.z = nav.z(route.path[route.pathIndex]);
      return true;
    }
    const last = route.path.length - 1;
    let above = Math.min(last, route.pathIndex + lookAheadCells) + 1;
    for (const k of lookAhead) {
      const i = Math.min(last, route.pathIndex + k);
      if (i >= above) continue;
      waypoint.x = nav.x(route.path[i]);
      waypoint.z = nav.z(route.path[i]);
      if (nav.visible(position, waypoint, radius)) {
        // Bisect between the visible sample and the blocked one above it, so corners are cut (nearly) as tightly as
        // the exact scan at a few extra line tests.
        let lo = i,
          hi = above;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          waypoint.x = nav.x(route.path[mid]);
          waypoint.z = nav.z(route.path[mid]);
          if (nav.visible(position, waypoint, radius)) lo = mid;
          else hi = mid;
        }
        waypoint.x = nav.x(route.path[lo]);
        waypoint.z = nav.z(route.path[lo]);
        route.pathIndex = lo;
        route.hold = 3;
        return true;
      }
      above = i;
    }
    route.goal = -1;
    return false;
  }
  for (let i = Math.min(route.path.length - 1, route.pathIndex + lookAheadCells); i >= route.pathIndex; i--) {
    waypoint.x = nav.x(route.path[i]);
    waypoint.z = nav.z(route.path[i]);
    if (nav.visible(position, waypoint, radius)) {
      route.pathIndex = i;
      return true;
    }
  }
  route.goal = -1;
  return false;
}

/** Followers, companion, allies and arena carriers (`Npcs.move`, today's implementation). False only when the target is
 * unreachable (no route within the steering budget). */
export function moveNpc(
  npcs: Npcs,
  e: EntitySnapshot,
  target: Point,
  speed: number,
  path: { path: number[]; goal: number; pathIndex: number },
  stop: number,
  budget: number,
  nav: NavGrid,
): boolean {
  const c = e.companion;
  if (npcs.world.rules.companion.contactYield && c && c.state !== 'hide') {
    npcs.planYield(e, nav);
    // Keep the leg through its first successful step. The ordinary 2 m
    // follow stop would otherwise swallow this local 1.5 m yielding goal.
    if (c.contactYield) {
      target = c.contactYield;
      stop = 0.1;
    }
  }
  const follow = e.civilian?.ally?.follow;
  const squad = npcs.world.rules.squad;
  const leader =
    follow && npcs.world.rules.followers.routeFollowers === 'companion-and-squad' ? npcs.world.entities.get(follow.targetId) : null;
  if (follow && leader) {
    // Match nearby formation travel and tactical sidesteps to the courier.
    // Sprinting into a moving slot repeatedly brakes individual officers.
    // A calm officer behind his slot gets headroom over her pace in proportion to the slot error;
    // capped at exactly her pace he could never close a gap once it opened.
    const leaderSpeed = dHypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0);
    const slotError = Math.max(0, dHypot(target.x - e.transform.x, target.z - e.transform.z) - stop);
    const catchUp = e.civilian!.ally!.targetId
      ? squad.catchUpCapMs !== null
        ? Math.min(squad.catchUpCapMs, slotError)
        : 0
      : slotError * 2;
    if (leaderSpeed > 0.5 && dHypot(e.transform.x - leader.transform.x, e.transform.z - leader.transform.z) <= follow.maxM + 2)
      speed = Math.min(speed, leaderSpeed + catchUp);
  }
  const survivor = e.civilian?.survivor;
  // R12 remains disabled: its authored queue and encounter lanes stay exact.
  if (npcs.world.rules.followers.groupNature && survivor?.mode === 'follow' && !e.civilian!.vehicleYield && stop <= 0.5) {
    // A resting follower sets off a personal beat after it is asked to.
    if (npcs.reacting(e, target, stop)) return true;
    target = npcs.sway(e, target, nav);
  }
  const footprint = actorRadius(e);
  const field = npcs.world.hazards?.fieldFire;
  if (field && (e.companion || e.escort || e.civilian?.survivor?.mode === 'follow' || e.civilian?.ally?.follow)) {
    const detour = avoidFieldFire(
      e.transform,
      target,
      field.cells,
      point => nav.clear(point.x, point.z, footprint) && nav.visible(e.transform, point, footprint),
    );
    if (!detour) return false;
    if (detour !== target) {
      target = detour;
      stop = 0.1;
    }
  }
  let dx = target.x - e.transform.x,
    dz = target.z - e.transform.z;
  const distance = dHypot(dx, dz);
  if (distance <= stop) {
    if (e.companion?.velocity) e.companion.velocity.x = e.companion.velocity.z = 0;
    return true;
  }
  // Routed followers use body-clear corner routing and waypoint braking through narrow passages:
  // extra routing padding and full-speed tiny waypoints made them circle beside wreckage and corridors.
  const followers = npcs.world.rules.followers,
    routes = followers.routeFollowers;
  const routeFollower =
    !!e.infected?.arenaBoss ||
    !!e.infected?.arenaCarrier ||
    (!!(e.civilian?.ally?.follow || e.companion) && routes === 'companion-and-squad') ||
    (routes !== 'none' && !!e.companion) ||
    (routes === 'companion-and-followers' && e.civilian?.survivor?.mode === 'follow');
  const cell = routeFollower ? nav.nearestCell(e.transform.x, e.transform.z, footprint) : -1;
  // Animal encounter goals are independent of the courier's reverse field.
  const breachCatchup = !!e.companion && !!npcs.world.hooks.companion?.flowCatchup?.(npcs.world) && distance > 6;
  const flowNext =
    routeFollower && !e.infected?.arenaBoss && !e.infected?.arenaCarrier && !e.companion?.arenaWait && (distance > 30 || breachCatchup)
      ? nav.flowNext(cell)
      : -1;
  if (routeFollower && cell < 0) {
    // Rounded bodies can enter an alley narrower than the baked crowd grid. Walk out; never teleport.
    const last = npcs.escapes.get(e.id),
      tick = npcs.world.tick;
    const fresh = !last || tick < last.tick || tick - last.tick >= 30 || dHypot(last.x - e.transform.x, last.z - e.transform.z) >= 0.1;
    const escape = fresh ? nav.escapeCell(e.transform, footprint, 8, null) : last.cell;
    let step = fresh ? undefined : last.step;
    if (fresh && escape < 0 && followers.sweptEscapeStep) {
      // A narrow corner can hide every crowd-grid cell despite having a clear
      // body-sized path around it. Take one swept step to reveal that path.
      for (const [x, z] of [
        [0.5, 0],
        [-0.5, 0],
        [0, 0.5],
        [0, -0.5],
      ]) {
        const at = { x: e.transform.x + x, z: e.transform.z + z };
        if (
          !nav.visible(e.transform, at, footprint) ||
          npcs.world.solids.sweep(e, { x: x * 2, z: z * 2 }, 0.5, footprint, false, false) < 0.499 ||
          nav.escapeCell(at, footprint, 8, null) < 0
        )
          continue;
        if (!step || dHypot(at.x - target.x, at.z - target.z) < dHypot(step.x - target.x, step.z - target.z)) step = at;
      }
    }
    if (fresh) npcs.escapes.set(e.id, { x: e.transform.x, z: e.transform.z, tick, cell: escape, step });
    if (escape < 0 && !step) return false;
    npcs.waypoint.x = step?.x ?? nav.x(escape);
    npcs.waypoint.z = step?.z ?? nav.z(escape);
  } else if (flowNext >= 0 && flowNext !== cell) {
    // Reuse the shared reverse field rather than starving a long per-officer A* search.
    // The routed speed cap (4 × waypoint distance) held a far corgi on the adjacent half-metre cell to ~2 m/s,
    // so it crawled 40 m to the army boom while the evacuation waited for it. Look further along the same field.
    const step =
      e.companion && (routes === 'companion-and-squad' || followers.companionFlowWaypoint)
        ? nav.flowWaypoint(cell, e.transform, footprint)
        : flowNext;
    npcs.waypoint.x = nav.x(step);
    npcs.waypoint.z = nav.z(step);
  } else if (e.companion?.arenaWait && nav.visible(e.transform, target, footprint)) {
    // A cage lookout only moves between nearby outside-fence points. When
    // that short leg is visibly clear, steering to an intermediate grid
    // cell makes the dog brake and fall behind the courier along the rim.
    npcs.waypoint.x = target.x;
    npcs.waypoint.z = target.z;
  } else if (e.civilian?.vehicleYield?.target === target && nav.visible(e.transform, target, footprint)) {
    // Kerb orders have a clear direct approach. A grid-centre detour can send
    // an actor back underneath the bus it is stepping away from.
    npcs.waypoint.x = target.x;
    npcs.waypoint.z = target.z;
  } else {
    // Quiet streets do not build a crowd flow field; followers still need their own route.
    const failed = npcs.unreachable.get(e.id),
      tick = npcs.world.tick;
    if (failed && tick < failed.until && Math.abs(failed.x - target.x) + Math.abs(failed.z - target.z) < 0.25) return false;
    // Reserve the full body around posts when the actual goal has that room.
    // A goal beside a bench/wall needs the narrow approach, rather than a
    // wider nearest-cell goal on the other side. A follower keeps its shared field's clearance.
    const wide = footprint + 0.4;
    const routeRadius = e.companion && !routeFollower && nav.clear(target.x, target.z, wide, true) ? wide : footprint;
    if (
      !steerRoute(nav, e.transform, target, path, routeRadius, npcs.waypoint, budget) &&
      (routeRadius === footprint || !steerRoute(nav, e.transform, target, path, footprint, npcs.waypoint, budget))
    ) {
      // A corgi squeezed into a fence gate beside the Oak wreck stands on a grid cell that is
      // cut off from the street (the wreck's baked box closes the lane the courier and dog physically fit through).
      // Every route search from that pocket fails, so it stood there for the rest of the level and the army boom waited
      // for it forever. After 2 s without any route, body-swept movement toward the courier's own trail slides it back
      // out and the grid takes over again; brief transient failures keep the established stand-and-retry.
      const pocket = !!e.companion && !e.companion.arenaWait;
      if (pocket && !(npcs.routeless.get(e.id)! <= tick)) npcs.routeless.set(e.id, tick); // first failure, or a restored earlier tick
      const trail = pocket && tick - npcs.routeless.get(e.id)! >= 120 ? npcs.companion.trailPoint(e) : null;
      if (!trail) {
        npcs.unreachable.set(e.id, { x: target.x, z: target.z, until: tick + 60 });
        return false;
      }
      npcs.waypoint.x = trail.x;
      npcs.waypoint.z = trail.z;
    } else npcs.routeless.delete(e.id);
    if (failed) npcs.unreachable.delete(e.id);
  }
  dx = npcs.waypoint.x - e.transform.x;
  dz = npcs.waypoint.z - e.transform.z;
  const routed = dHypot(dx, dz);
  if (routed < 0.01) return true;
  const velocity = Math.min(speed, Math.max(0, distance - stop) * 4, routeFollower ? routed * 4 : Infinity);
  const vx = (dx / routed) * velocity,
    vz = (dz / routed) * velocity;
  npcs.moveStep(e, vx / 60, vz / 60, nav);
  npcs.world.spatial.set(e.id, e.transform.x, e.transform.z);
  return true;
}
