import { Vector3 } from 'three';
import { courierEyeHeight } from '../npc/figureHeight';

/** PO 12-17 "I am still much higher than the other people here. Feels like I'm twice as high": the first-person eye sat 1.17 m
 * over her floor plus a 0.465 m lift over the escort's hats and 0.32 m more on the stairs (1.64-1.96 m; adults' eyes are at
 * ~1.40 m). It is now her real eye socket over the floor she stands on (stairs included: the sim body follows the steps). */
export const eyeHeight = courierEyeHeight;

/** Re-review 12-17 (P2, "walks into flat untextured teal walls"): the lens keeps a 0.3 m collision radius (3x the 0.1 m near
 * plane) at eye height. An eye inside that of a solid moves to the nearest clear point within 0.6 m (rings of 16 directions). */
export const eyeRadius = 0.3;
type EyeWorld = { solids: { clear(at: { x: number; y: number; z: number }, radius: number, ignoreId?: number, bodies?: boolean): boolean } };

/** Keeps the lens clear of walls while she moves. Looked up afresh every frame the nearest clear point flips between two of the
 * ring beside a fence, 12 cm to and fro; here it keeps its place as long as that is clear and changes it softly. */
export class ClearEye {
  private readonly aside = new Vector3();
  private readonly shown = new Vector3();
  private readonly at = new Vector3();
  place(world: EyeWorld, eye: Vector3, seconds: number, fresh: boolean): void {
    const { aside, shown, at } = this;
    if (fresh) aside.set(0, 0, 0);
    const free = (share: number) => {
      at.copy(eye).addScaledVector(aside, share);
      return world.solids.clear({ x: at.x, y: at.y - 0.45, z: at.z }, eyeRadius, 1, false);
    };
    const back = Math.exp(-3 * seconds);
    if (free(1)) {
      if (free(back)) aside.multiplyScalar(back);
    } else {
      at.copy(eye).add(aside);
      const near = clearEye(world, at) && at.distanceTo(eye) <= 0.6;
      if (!near) clearEye(world, at.copy(eye));
      aside.copy(at).sub(eye);
    }
    if (fresh) shown.copy(aside);
    else shown.lerp(aside, 1 - Math.exp(-14 * seconds));
    eye.add(shown);
  }
}

export function clearEye(
  world: EyeWorld,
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
