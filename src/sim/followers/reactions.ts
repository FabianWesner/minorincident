import { dHypot } from '../../core/deterministicMath';
import { dist } from '../../core/maths';
import type { NavGrid } from '../nav/NavGrid';
import { snapToClear } from '../../core/findClear';
import type { Point } from '../npc/types';
import type { SimWorld } from '../root/SimWorld';
import { actorRadius } from '../world/SolidRegistry';
import type { EntitySnapshot } from '../world/types';

/**
 * Follower reactions a level plan enables (FollowPlan): yield to the courier walking into the follower, flee a biter
 * to the courier's far side, and step round the stationary courier standing on the line to the slot. Each returns the
 * point to walk to this tick (or undefined); the controller walks it.
 */

/** The courier can reverse through her column: a follower her body is held by, inside her input lane up to 2.2 m ahead,
 * steps 1.3 m sideways (own side first) for 15 ticks. Stationary couriers are not yielded to. */
export function yieldToCourier(world: SimWorld, e: EntitySnapshot): Point | undefined {
  const move = world.inputFrame.move,
    speed = dHypot(move.x, move.z);
  if (speed < 0.1 || !world.solids.blockingBody(1)?.civilian?.survivor) return undefined;
  const p = world.entities.get(1)!.transform,
    dx = e.transform.x - p.x,
    dz = e.transform.z - p.z;
  if (Math.abs(e.transform.y - p.y) >= 1.2) return undefined;
  const hx = move.x / speed,
    hz = move.z / speed,
    along = dx * hx + dz * hz,
    lateral = dz * hx - dx * hz;
  if (along < -0.3 || along > 2.2 || Math.abs(lateral) > 1) return undefined;
  const side = lateral ? Math.sign(lateral) : e.civilian!.survivor!.slot % 2 ? 1 : -1;
  const nav = world.systems.infected!.nav,
    radius = actorRadius(e);
  for (const sign of [side, -side]) {
    const shift = sign * 1.3 - lateral;
    const target = { x: e.transform.x - hz * shift, z: e.transform.z + hx * shift };
    if (!nav.clear(target.x, target.z, radius) || !nav.visible(e.transform, target, radius)) continue;
    e.civilian!.vehicleYield = { target, until: world.tick + 15 };
    return target;
  }
  return undefined;
}

/** A living infected within `radiusM` (same floor): the safe point beyond the courier on the line biter -> courier, at
 * most 4 m away this tick, snapped to clear ground on `nav`. */
export function fleeBiter(world: SimWorld, e: EntitySnapshot, nav: NavGrid, radiusM: number): Point | undefined {
  const p = world.entities.get(1)!.transform;
  let biter: EntitySnapshot | undefined,
    best = radiusM * radiusM;
  const ex = e.transform.x,
    ey = e.transform.y,
    ez = e.transform.z;
  for (const o of world.systems.infected!.active) {
    // perf: the distance test first (pure reads; the same body wins).
    const t = o.transform,
      d = (t.x - ex) ** 2 + (t.z - ez) ** 2;
    if (!(d < best)) continue;
    if (o.health.current <= 0 || o.hidden || o.corpse || o.infected?.hidden || o.infectionRise || Math.abs(t.y - ey) > 1.2) continue;
    best = d;
    biter = o;
  }
  if (!biter) return undefined;
  let ux = p.x - biter.transform.x,
    uz = p.z - biter.transform.z;
  const ul = dHypot(ux, uz) || 1;
  ux /= ul;
  uz /= ul;
  const safe = { x: p.x + ux * 2, z: p.z + uz * 2 };
  const dx = safe.x - e.transform.x,
    dz = safe.z - e.transform.z,
    dl = dHypot(dx, dz);
  if (dl < 0.4) return undefined;
  const step = Math.min(4, dl);
  const goal = { x: e.transform.x + (dx / dl) * step, z: e.transform.z + (dz / dl) * step };
  return nav.clear(goal.x, goal.z, 0.35) ? goal : snapToClear(world.systems.infected!.nav, goal, 0.35);
}

/** The courier stands still on the follower's straight line to `goal` within 2 m (she is opening a gate): a point just
 * beside her body, kept in `around` until reached or until `opening` ends. */
export function aroundCourier(
  world: SimWorld,
  e: EntitySnapshot,
  goal: Point,
  opening: boolean,
  around: Map<number, Point>,
): Point | undefined {
  let at = around.get(e.id);
  if (at && (!opening || dist(e.transform, at) < 0.15)) {
    around.delete(e.id);
    at = undefined;
  }
  if (at || !opening) return at;
  const p = world.entities.get(1)!,
    dx = goal.x - e.transform.x,
    dz = goal.z - e.transform.z,
    len2 = dx * dx + dz * dz;
  const t = len2 ? ((p.transform.x - e.transform.x) * dx + (p.transform.z - e.transform.z) * dz) / len2 : 0;
  const clearance = actorRadius(e) + actorRadius(p) + 0.025;
  if (
    dist(e.transform, p.transform) >= 2 ||
    t <= 0 ||
    t >= 1 ||
    dHypot(e.transform.x + t * dx - p.transform.x, e.transform.z + t * dz - p.transform.z) >= clearance
  )
    return undefined;
  const length = Math.sqrt(len2),
    side = e.transform.z >= p.transform.z ? 1 : -1;
  for (const sign of [side, -side]) {
    const candidate = { x: p.transform.x - ((sign * dz) / length) * clearance, z: p.transform.z + ((sign * dx) / length) * clearance };
    if (
      world.systems.infected!.nav.clear(candidate.x, candidate.z, actorRadius(e), true) &&
      world.solids.clear({ ...candidate, y: e.transform.y }, actorRadius(e), e.id)
    ) {
      around.set(e.id, candidate);
      return candidate;
    }
  }
  return undefined;
}
