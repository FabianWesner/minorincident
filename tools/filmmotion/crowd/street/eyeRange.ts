import { residentLodPixels } from '../../../../src/render/lodPolicy';
import type { View } from '../../../../src/render/View';

/** Keep the overhead admission and shadow margin. At street height a
 * long lens can still resolve someone outside that circle. Use the same
 * adult height and CSS pixel bands as CivilianBatch. */
export function eyeRange(view: Pick<View, 'camera' | 'cameraTarget' | 'viewportHeight' | 'streetLevel' | 'playLens' | 'rideEyes'>) {
  if (!view.streetLevel && !view.playLens) return { mid: view.cameraTarget, near: 26, gone: 32 };
  // At the wheel she covers sixteen metres in a second: whoever stands on the road is drawn two and a half seconds before.
  const wheel = view.rideEyes ? 16 : 0;
  const adult = 1.8 * view.viewportHeight * view.camera.projectionMatrix.elements[5] / 2;
  return {
    mid: view.camera.position,
    near: Math.max(26 + wheel, adult / residentLodPixels.enter),
    gone: Math.max(32 + wheel, adult / residentLodPixels.leave),
  };
}

/** In a wide cab a figure near the side can project taller than the
 * radial estimate. Retain the story party to the edge of the picture. */
export function inPicture(view: Pick<View, 'camera' | 'streetLevel' | 'playLens' | 'viewportHeight'>,
  x: number, y: number, z: number, named: boolean, present: boolean) {
  if (!view.streetLevel && !view.playLens) return false;
  const m = view.camera.matrixWorldInverse.elements;
  const p = view.camera.projectionMatrix.elements;
  const depth = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
  if (depth <= 0) return false;
  const limit = present ? residentLodPixels.leave : residentLodPixels.enter;
  if (!named && 0.9 * view.viewportHeight * p[5] < depth * limit) return false;
  const side = m[0] * x + m[4] * y + m[8] * z + m[12];
  const up = m[1] * x + m[5] * y + m[9] * z + m[13];
  return Math.abs(side) <= depth / p[0] + 1 && Math.abs(up) <= depth / p[5] + 1;
}
