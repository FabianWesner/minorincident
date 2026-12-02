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
