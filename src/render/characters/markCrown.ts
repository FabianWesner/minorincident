import { Box3, Matrix4, Vector3, type BufferGeometry } from 'three';
import { characterNodes } from '../../data/survivor';
import { referenceSkullWidth, skinnedBrow } from './headMeasurements';

/** Annotate the authored skinned atlas without replacing skin, eye or garment ownership. */
export function markCrowdAppearance(geometry: BufferGeometry): void {
  if (geometry.userData.sculptedCrown) return; // the removable crown is already tagged as whole triangles
  const parts = geometry.getAttribute('_parts'),
    position = geometry.getAttribute('position');
  if (!geometry.userData.crowdAtlas || !geometry.userData.crowdBinds)
    throw new Error('Crowd appearance requires the v2 skinned atlas contract');
  // Source paint owns skin, hair and wounds. Only the authored crown yields
  // to shared hats; palette matching would hide the entire textured face.
  const binds = geometry.userData.crowdBinds as number[];
  const inverse = new Matrix4().fromArray(binds, characterNodes.indexOf('head') * 16),
    point = new Vector3();
  let low = Infinity,
    high = -Infinity;
  const headY = (i: number) => {
    point.fromBufferAttribute(position, i);
    point.applyMatrix4(inverse);
    return point.y;
  };
  for (let i = 0; i < parts.count; i++)
    if (parts.getX(i) === characterNodes.indexOf('head') && parts.getY(i) !== -6 && parts.getW(i) < 1024 && !parts.getZ(i)) {
      const y = headY(i);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
  const brow = skinnedBrow(geometry);
  let frameTop = -Infinity;
  for (let i = 0; i < parts.count; i++) if (parts.getY(i) === -6) frameTop = Math.max(frameTop, headY(i));
  const grip = geometry.getAttribute('_gripPosition');
  if (brow && grip) {
    // Reuse the hand alternate-position stream for a closed bare scalp. A
    // textured cap cannot be cut away without opening the welded forehead.
    const rest = inverse.clone().invert(),
      eyes = new Box3(),
      skin = new Box3();
    for (let i = 0; i < parts.count; i++)
      if (parts.getX(i) === characterNodes.indexOf('head') && parts.getW(i) < 1024) {
        point.fromBufferAttribute(position, i).applyMatrix4(inverse);
        if (parts.getZ(i) > 1.5) eyes.expandByPoint(point);
        else if (parts.getY(i) === -1) skin.expandByPoint(point);
      }
    const unit = brow.width / referenceSkullWidth;
    const eye = eyes.getCenter(new Vector3()),
      front = eye.x - 0.025 * unit,
      back = skin.min.x;
    const centre = new Vector3((front + back) * 0.5, brow.y - 0.09 * unit, brow.centre.z);
    // The covered scalp belongs inside the cap, not at the old chibi hair
    // crown. Its reduced dome prevents a tuft piercing a shallow flat cap.
    const radii = new Vector3(Math.max(0.08 * unit, (front - back) * 0.5), 0.1 * unit, brow.width * 0.5),
      alternate = new Vector3();
    for (let i = 0; i < parts.count; i++)
      if (parts.getX(i) === characterNodes.indexOf('head') && parts.getY(i) !== -6 && parts.getW(i) < 1024 && !parts.getZ(i)) {
        point.fromBufferAttribute(position, i).applyMatrix4(inverse);
        const t = Math.max(0, Math.min(1, (point.y - (brow.y - 0.045 * unit)) / (0.065 * unit))),
          weight = t * t * (3 - 2 * t);
        alternate.copy(point).sub(centre).divide(radii);
        if (alternate.length() > 1) alternate.normalize();
        alternate.multiply(radii).add(centre);
        // The cap bill retracts behind the iris plane as its crown closes.
        alternate.x = Math.min(alternate.x, front);
        alternate.lerp(point, 1 - weight).applyMatrix4(rest);
        grip.setXYZ(i, alternate.x, alternate.y, alternate.z);
        parts.setW(i, weight * 3);
      }
    geometry.userData.headwearMorph = true;
  } else {
    const crown = brow ? Math.max(brow.y + 0.018, frameTop + 0.012) : low + (high - low) * 0.82;
    for (let i = 0; i < parts.count; i++)
      if (parts.getX(i) === characterNodes.indexOf('head') && parts.getY(i) !== -6 && parts.getW(i) < 1024 && !parts.getZ(i))
        parts.setW(i, headY(i) > crown ? 4 : 0);
  }
}
