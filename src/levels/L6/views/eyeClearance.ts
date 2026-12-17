import type { Vector3 } from 'three';

/** Re-review 12-17 (P2, "walks into flat untextured teal walls"): the lens keeps a 0.3 m collision radius (3x the 0.1 m near
 * plane) at eye height. An eye inside that of a solid moves to the nearest clear point within 0.6 m (rings of 16 directions). */
export const eyeRadius = 0.3;
export function clearEye(
  world: { solids: { clear(at: { x: number; y: number; z: number }, radius: number, ignoreId?: number, bodies?: boolean): boolean } },
  eye: Vector3,
): boolean {
  // Solid queries test a body window from y - 0.6 to y + 0.65: centre it just below the eye.
  const free = (x: number, z: number) => world.solids.clear({ x, y: eye.y - 0.45, z }, eyeRadius, 1, false);
  if (free(eye.x, eye.z)) return true;
  for (let d = 0.1; d <= 0.6 + 1e-9; d += 0.1)
    for (let k = 0; k < 16; k++) {
      const x = eye.x + d * Math.cos((k * Math.PI) / 8),
        z = eye.z + d * Math.sin((k * Math.PI) / 8);
      if (free(x, z)) {
        eye.x = x;
        eye.z = z;
        return true;
      }
    }
  return false;
}
