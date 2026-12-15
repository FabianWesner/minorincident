/** Exact capsule-margin segment intersection against navigation walls. */
import { dCos, dSin } from '../../core/deterministicMath';
import type { Wall } from './NavGrid';

/** Exact capsule-margin segment test, shared by one-cell and multi-cell queries. */
export function segmentIntersectsWall(
  wall: Wall,
  from: { x: number; z: number },
  to: { x: number; z: number },
  dx: number,
  dz: number,
  radius: number,
): boolean {
  if (wall.navFootprint) {
    const f = wall.navFootprint,
      c = dCos(f.yaw),
      s = dSin(f.yaw);
    const local = (p: { x: number; z: number }) => ({ x: (p.x - f.x) * c - (p.z - f.z) * s, z: (p.x - f.x) * s + (p.z - f.z) * c });
    const a = local(from),
      b = local(to);
    const box = { ...wall, x: 0, z: 0, halfX: f.halfX, halfZ: f.halfZ, navFootprint: undefined };
    const vx = b.x - a.x,
      vz = b.z - a.z;
    if (!segmentIntersectsWall(box, a, b, vx, vz, radius)) return false;
    // The same rounded rectangle used by the cell bake: two face strips and
    // four corner circles. A square-expanded slab rejects valid corner routes.
    if (
      segmentIntersectsWall({ ...box, halfX: box.halfX + radius }, a, b, vx, vz, 0) ||
      segmentIntersectsWall({ ...box, halfZ: box.halfZ + radius }, a, b, vx, vz, 0)
    )
      return true;
    const length2 = vx * vx + vz * vz;
    for (const x of [-box.halfX, box.halfX])
      for (const z of [-box.halfZ, box.halfZ]) {
        const t = length2 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / length2)) : 0;
        if ((a.x + t * vx - x) ** 2 + (a.z + t * vz - z) ** 2 < radius * radius) return true;
      }
    return false;
  }
  const minX = wall.x - wall.halfX - radius,
    maxX = wall.x + wall.halfX + radius;
  const minZ = wall.z - wall.halfZ - radius,
    maxZ = wall.z + wall.halfZ + radius;
  // Rapier's rounded capsule can rest inside a conservative expanded box
  // corner. Permit an outward escape, never a route through the solid.
  if (
    from.x > minX &&
    from.x < maxX &&
    from.z > minZ &&
    from.z < maxZ &&
    ((from.x <= wall.x && to.x <= minX) ||
      (from.x >= wall.x && to.x >= maxX) ||
      (from.z <= wall.z && to.z <= minZ) ||
      (from.z >= wall.z && to.z >= maxZ))
  )
    return false;
  let enter = 0,
    leave = 1;
  // Keep the exact two slab tests without allocating three arrays per wall.
  if (dx === 0) {
    if (from.x <= minX || from.x >= maxX) return false;
  } else {
    const a = (minX - from.x) / dx,
      b = (maxX - from.x) / dx;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  if (enter >= leave) return false;
  if (dz === 0) {
    if (from.z <= minZ || from.z >= maxZ) return false;
  } else {
    const a = (minZ - from.z) / dz,
      b = (maxZ - from.z) / dz;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave;
}

/** Body at (x, z) inside a wall's margin: oriented footprints use their rotated box, capsules round its corners. */
export function wallIntersects(w: Wall, x: number, z: number, radius: number, rounded = true): boolean {
  const f = w.navFootprint,
    c = dCos(f?.yaw ?? 0),
    s = dSin(f?.yaw ?? 0),
    px = x - (f?.x ?? w.x),
    pz = z - (f?.z ?? w.z);
  const dx = Math.abs(px * c - pz * s),
    dz = Math.abs(px * s + pz * c),
    hx = f?.halfX ?? w.halfX,
    hz = f?.halfZ ?? w.halfZ;
  if (dx >= hx + radius || dz >= hz + radius) return false;
  if (!rounded && !f) return true;
  // Match the circular capsule footprint at box corners, rather than a square
  // dilation that can declare a valid Rapier position trapped inside a wall.
  const outsideX = Math.max(0, dx - hx),
    outsideZ = Math.max(0, dz - hz);
  return radius === 0 || outsideX * outsideX + outsideZ * outsideZ < radius * radius;
}

/** One wall against a body at (x, z) (`NavGrid.clear`): oriented footprints and capsules use the exact test, else the margin box. */
export function wallHits(w: Wall, x: number, z: number, radius: number, rounded: boolean): boolean {
  return rounded || w.navFootprint
    ? wallIntersects(w, x, z, radius, rounded)
    : Math.abs(x - w.x) < w.halfX + radius && Math.abs(z - w.z) < w.halfZ + radius;
}

/** Whether any of a bucket's walls hits a body at (x, z). */
export function routeHits(walls: readonly Wall[] | undefined, x: number, z: number, radius: number, rounded: boolean): boolean {
  if (walls) for (const w of walls) if (wallHits(w, x, z, radius, rounded)) return true;
  return false;
}
