import { type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Vec } from '../../core/math';

/** Metres before the eye inside which a hand or a weapon hides the street. */
const room = 0.46;
const p = new Vector3();
/** The eye is so far ahead of the neck joint, the way she looks, and so far above it: no look angle reaches the open neck. */
export const ahead = 0.085, above = 0.15;
export const overNeck = (neck: Vec, heading: number, eye: Vector3) => eye.set(neck[0] + ahead * Math.cos(heading), neck[1] + above, neck[2] + ahead * Math.sin(heading));

/** How far a point (`radius` thick) has to go away from the eye so that it does not fill the picture. What hangs beside or below the
 * picture may be as near as it likes; from there to its middle it counts more and more, for a swing passes through all of it. */
export function tooNear(camera: PerspectiveCamera, at: Vec, radius: number) {
  p.set(at[0], at[1], at[2]).applyMatrix4(camera.matrixWorldInverse);
  const depth = -p.z, tall = Math.tan((camera.fov * Math.PI) / 360);
  if (depth <= 0 || depth - radius >= room) return 0;
  const off = Math.max((Math.abs(p.x) - radius) / camera.aspect, Math.abs(p.y) - radius) / (tall * depth);
  const w = Math.min(1, Math.max(0, (1.3 - off) / 0.5));
  return w * w * (3 - 2 * w) * (room + radius - depth);
}
