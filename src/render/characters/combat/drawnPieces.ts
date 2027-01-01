import type { Aabb, Placement } from '../../../content/districts/types';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { SolidBox } from '../../../sim/world/SolidGeometry';

/**
 * Pieces of a larger model that one can walk over or past in the game and that have no collider of their own, in the frame of
 * the model. Whoever falls beside them lies against them, not in them.
 */
const pieces: Readonly<Record<string, readonly Aabb[]>> = {
  'kit.shelter-camp': [
    // The carrier with the thermoses, the folded towels, the four beds and the two storm lamps.
    { min: [-0.66, 0.12, -2.68], max: [0.66, 0.94, -1.76] },
    { min: [-2.59, 0.12, -2.36], max: [-1.72, 0.69, -1.63] },
    ...[-1.25, 1.25].flatMap(x =>
      [-1.1, 1.35].map((z): Aabb => ({ min: [x - 0.53, 0.12, z - 1.07], max: [x + 0.53, 0.56, z + 1.07] })),
    ),
    { min: [1.91, 0.12, -2.34], max: [2.39, 1.04, -1.86] },
    { min: [-2.39, 0.12, 1.86], max: [-1.91, 1.04, 2.34] },
  ],
};

/** Every such piece within `radius` of a place. */
export function visitDrawnPieces(sim: SimWorld, at: { x: number; z: number }, radius: number, visit: (box: SolidBox) => void): void {
  for (const district of sim.systems.districts?.districts ?? [])
    for (const p of district.decay.placements) {
      const boxes = pieces[p.assetId];
      if (boxes) for (const box of boxes) place(p, district.origin, box, at, radius, visit);
    }
}
function place(
  p: Placement,
  [ox, oz]: readonly [number, number],
  { min, max }: Aabb,
  at: { x: number; z: number },
  radius: number,
  visit: (box: SolidBox) => void,
): void {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    [kx, ky, kz] = p.scale,
    u = ((min[0] + max[0]) / 2) * kx,
    w = ((min[2] + max[2]) / 2) * kz,
    x = p.position[0] + ox + u * c + w * s,
    z = p.position[2] + oz - u * s + w * c,
    halfX = ((max[0] - min[0]) / 2) * kx,
    halfZ = ((max[2] - min[2]) / 2) * kz;
  if (Math.hypot(x - at.x, z - at.z) > radius + Math.hypot(halfX, halfZ)) return;
  visit({ x, y: p.position[1] + ((min[1] + max[1]) / 2) * ky, z, halfX, halfY: ((max[1] - min[1]) / 2) * ky, halfZ, yaw: p.yaw });
}
