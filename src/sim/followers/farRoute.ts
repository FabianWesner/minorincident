import { dAtan2, dHypot } from '../../core/deterministicMath';
import { dist } from '../../core/maths';
import { NavGrid } from '../nav/NavGrid';
import type { Point } from '../npc/types';
import { steerRoute } from '../steering/steer';
import { dropPath } from '../steering/route';
import type { SimWorld } from '../root/SimWorld';
import { actorRadius, solidLargeCorpse } from '../world/SolidRegistry';
import type { EntitySnapshot } from '../world/types';
import { ordinalOf } from '../world/AgentKeys';

/** Route search budget of a far follower's walk (cells): far walkers share the flow field instead of long searches. */
export const farBudget = 400;

/**
 * Far followers (FollowPlan.farRouteM): beyond the courier's group range a follower walks her connected flow route (seven
 * cells ahead of its own) instead of a straight goal that can land inside a building; off the field it probes an 8 m
 * local route every half second, and a follower separated into a gap the crowd bake closes walks out on a fine grid
 * (pocket walk, continuous swept locomotion round rounded corners).
 */
export class FarRoutes {
  private readonly pockets = new Map<number, { revision: number; points: Point[] }>();
  private readonly waypoint = { x: 0, z: 0 };
  constructor(private readonly world: SimWorld) {}
  /** This tick's walk point toward `target` for a far follower; null = it waits this tick (or walked its pocket). */
  destination(e: EntitySnapshot, target: Point, nav: NavGrid, speed: number): Point | null {
    const c = e.civilian!;
    const cell = nav.nearestCell(e.transform.x, e.transform.z, 0.35);
    let next = nav.flowNext(cell);
    if (next >= 0 && next !== cell) {
      for (let i = 0; i < 7; i++) next = nav.flowNext(next);
      // The field starts afresh with every cell a running courier enters and takes several ticks to reach this far. Until
      // it is here again he keeps walking to the last point it gave him; standing meanwhile left him ever further behind.
      return (c.panic!.target = { x: nav.x(next), z: nav.z(next) });
    }
    if (!c.panic!.target || dist(e.transform, c.panic!.target) <= 0.6) {
      if ((this.world.tick + ordinalOf(e)) % 30 !== 0) return null;
      const length = dist(e.transform, target);
      const local = {
        x: e.transform.x + ((target.x - e.transform.x) * 8) / length,
        z: e.transform.z + ((target.z - e.transform.z) * 8) / length,
      };
      if (!steerRoute(nav, e.transform, local, c, 0.35, this.waypoint, farBudget)) {
        this.escapePocket(e, speed);
        return null;
      }
      const at = nav.nearestCell(local.x, local.z, 0.35);
      c.panic!.target = { x: nav.x(at), z: nav.z(at) };
    }
    return c.panic!.target;
  }
  /** Rounded physical bodies can be separated into a gap the conservative crowd bake closes. Find a short real walk
   * back to the connected flow, keeping every collider and the follower's complete capsule footprint. */
  private escapePocket(e: EntitySnapshot, speed: number): void {
    const w = this.world,
      nav = w.systems.infected!.nav,
      radius = actorRadius(e) + 0.01,
      origin = e.transform;
    const grid = new NavGrid({ width: 12, depth: 12 }, [], 0, { x: origin.x, z: origin.z }, null, 0.1);
    const bodies = [...w.entities.iterate()].filter(
      body => !body.hidden && solidLargeCorpse(body, this.world) && Math.abs(body.transform.y - origin.y) < 1.2,
    );
    for (let cell = 0; cell < grid.blocked.length; cell++) {
      const x = grid.x(cell),
        z = grid.z(cell),
        y = w.systems.districts!.groundHeight(x, z) + 0.7;
      grid.blocked[cell] = Number(
        !nav.contains(x, z, radius) ||
          Math.abs(y - origin.y) > 0.45 ||
          !w.solids.clear({ x, y, z }, radius, e.id, false) ||
          bodies.some(body => dHypot(x - body.transform.x, z - body.transform.z) < radius + actorRadius(body)),
      );
    }
    const from = grid.nearestCell(origin.x, origin.z),
      reached = grid.reachableFrom(from);
    let best = -1,
      score = Infinity;
    for (let cell = 0; cell < reached.length; cell++) {
      if (!reached[cell]) continue;
      const x = grid.x(cell),
        z = grid.z(cell),
        global = nav.cell(x, z);
      if (global < 0 || nav.blocked[global] || nav.distance[global] < 0) continue;
      const rank = dHypot(x - origin.x, z - origin.z) + nav.distance[global] * 0.001;
      if (rank < score) {
        score = rank;
        best = cell;
      }
    }
    const path: number[] = [];
    if (best < 0 || !grid.path(from, best, path, Infinity)) return;
    path.unshift(from);
    this.pockets.set(e.id, { revision: nav.revision, points: path.map(cell => ({ x: grid.x(cell), z: grid.z(cell) })) });
    dropPath(e.civilian!, 'path');
    e.civilian!.goal = -1;
    e.civilian!.panic!.target = null;
    this.walkPocket(e, speed);
  }
  /** One swept step along a pocket walk-out at `speed` (m/s); false = no pocket walk (or it ended). */
  walkPocket(e: EntitySnapshot, speed: number): boolean {
    const route = this.pockets.get(e.id);
    if (!route) return false;
    const w = this.world;
    if (route.revision !== w.systems.infected!.nav.revision) {
      this.pockets.delete(e.id);
      return false;
    }
    while (route.points.length && dist(e.transform, route.points[0]) < 0.00001) route.points.shift();
    if (!route.points.length) {
      this.pockets.delete(e.id);
      return false;
    }
    const target = route.points[0],
      dx = target.x - e.transform.x,
      dz = target.z - e.transform.z,
      length = dHypot(dx, dz);
    const direction = { x: dx / length, z: dz / length };
    const wanted = Math.min(length, speed / 60),
      radius = actorRadius(e);
    // Static sweeps use square-expanded boxes: sample the rounded footprint with 1 cm extra clearance at <= 1 cm
    // intervals, so every point between samples is clear for the complete radius.
    let step = 0;
    const samples = Math.ceil(wanted / 0.01);
    for (let i = 1; i <= samples; i++) {
      const next = (wanted * i) / samples;
      const point = { x: e.transform.x + direction.x * next, z: e.transform.z + direction.z * next, y: e.transform.y };
      if (!w.solids.clear(point, radius + 0.01, e.id)) {
        // An actor already touching a flat face first leaves it through the ordinary conservative sweep.
        step = Math.max(step, w.solids.sweep(e, direction, wanted));
        break;
      }
      step = next;
    }
    // Contact can invalidate a fine-grid leg after it was planned: release it so ordinary navigation replans.
    if (step <= 1e-6) {
      this.pockets.delete(e.id);
      return false;
    }
    w.solids.wrote(e, 'followers.pocket-walk');
    delete e.locomotion;
    e.transform.x += direction.x * step;
    e.transform.z += direction.z * step;
    e.transform.yaw = -dAtan2(dz, dx);
    w.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
}
