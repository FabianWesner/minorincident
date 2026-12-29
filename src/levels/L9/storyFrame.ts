import { cameraFraming } from '../../data/cameraFraming';
import { dCos, dHypot, dSin } from '../../core/deterministicMath';

/** The crash ending's story shots use the follow camera's vertical field of view; the widest supported window aspect and a guard
 * band keep a scripted removal outside every frame (PO 2026-12-17: "rode along over the bridge, and now he's gone again"). */
const halfV = (cameraFraming.fovDeg / 2) * (Math.PI / 180),
  TAN_V = dSin(halfV) / dCos(halfV),
  WIDEST_ASPECT = 21 / 9,
  MARGIN_M = 6;

/** True while any part of a 2 x 2 m body from its feet (`at.y`) up to `height` lies inside the shot at the widest window plus the guard band. */
export function storyFrameContains(
  pose: { position: [number, number, number]; target: [number, number, number] },
  at: { x: number; y: number; z: number },
  height: number,
): boolean {
  const [cx, cy, cz] = pose.position,
    [tx, ty, tz] = pose.target;
  const fl = dHypot(dHypot(tx - cx, ty - cy), tz - cz),
    f = { x: (tx - cx) / fl, y: (ty - cy) / fl, z: (tz - cz) / fl };
  // right = forward x up, up' = right x forward
  const rl = dHypot(f.z, f.x),
    r = { x: -f.z / rl, z: f.x / rl };
  const u = { x: -r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y };
  for (const dy of [0, height / 2, height])
    for (const [ox, oz] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      const dx = at.x + ox - cx,
        y = at.y + dy - cy,
        dz = at.z + oz - cz;
      const depth = dx * f.x + y * f.y + dz * f.z;
      if (depth <= 0) continue;
      const sx = Math.abs(dx * r.x + dz * r.z),
        sy = Math.abs(dx * u.x + y * u.y + dz * u.z);
      if (sx <= depth * TAN_V * WIDEST_ASPECT + MARGIN_M && sy <= depth * TAN_V + MARGIN_M) return true;
    }
  return false;
}
