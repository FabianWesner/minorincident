import { Matrix4, Vector3, type Box3, type Object3D } from 'three';

const inverse = new Matrix4();
const local = new Vector3();
const anchor = new Vector3();
const centre = new Vector3();

export const inChassis = (at: Vector3, bounds: Box3, matrix: Matrix4): boolean => bounds.containsPoint(local.copy(at).applyMatrix4(inverse.copy(matrix).invert()));

/** The draw includes projecting bodywork outside the walk blocker. Keep
 * the lens on the courier's side of it, even at minimum boom length. */
export function clearChassis(feet: Vector3, lens: Vector3, bounds: Box3, matrix: Matrix4): void {
  inverse.copy(matrix).invert();
  local.copy(lens).applyMatrix4(inverse);
  const margin = 0.38;
  // At a corner slide around the edge. A hard switch to the courier's
  // side as the lens passes the bumper would move it a full panel at once.
  bounds.clampPoint(local, centre);
  const gap = local.distanceTo(centre);
  if (gap >= margin) return;
  if (gap > 0) {
    lens.copy(local).sub(centre).multiplyScalar(margin / gap).add(centre).applyMatrix4(matrix);
    return;
  }
  anchor.copy(feet).applyMatrix4(inverse);
  bounds.getCenter(centre);
  const sideX = anchor.x < centre.x ? -1 : 1;
  const sideZ = anchor.z < centre.z ? -1 : 1;
  const x = sideX < 0 ? bounds.min.x : bounds.max.x;
  const z = sideZ < 0 ? bounds.min.z : bounds.max.z;
  if (sideX * (anchor.x - x) > sideZ * (anchor.z - z)) local.x = x + sideX * margin;
  else local.z = z + sideZ * margin;
  lens.copy(local).applyMatrix4(matrix);
}

const spot = new Vector3();

/** Clear only the occupied cab, retaining the rear equipment body. Seat
 * copies already have their fitted poses, so no geometry scan is needed. */
export function occupiedCab(model: Object3D, seats: Iterable<Object3D>, out: Box3): void {
  out.makeEmpty();
  for (const occupant of seats) {
    if (occupant.parent !== model || !occupant.visible) continue;
    const { x, y, z } = occupant.position;
    out.expandByPoint(spot.set(x - 0.35, y - 0.6, z - 0.35));
    out.expandByPoint(spot.set(x + 0.35, y + 0.8, z + 0.35));
  }
  out.applyMatrix4(model.matrixWorld);
}
