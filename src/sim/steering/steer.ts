/**
 * Steering core (wave 3 lane B). Owns the move-to-target steering every actor kind uses: the shared string-pulled
 * grid route (`steerRoute`, formerly `NavGrid.steer`). NavGrid stays the grid primitive (cells, sight lines, A*);
 * this module decides where an actor walks next.
 */
import { dHypot } from '../../core/deterministicMath';
import type { NavGrid } from '../ai/NavGrid';

/** Coarse look-ahead offsets (path nodes) for budgeted NPC steering. */
const lookAhead = [40, 30, 22, 15, 10, 6, 3, 1, 0];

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
    if (!(nearest ? nav.reachPath(from, target, route.path, budget) : nav.path(from, to, route.path, budget))) return false;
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
