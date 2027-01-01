import { Vector3, type Box3 } from 'three/webgpu';

/** A placement's oriented box as the see-through test needs it: the lens in its frame, its rotation, scale and extents. */
export interface SightBox {
  lens: { x: number; y: number; z: number };
  cos: number;
  sin: number;
  scaleX: number;
  scaleZ: number;
  halfX: number;
  halfZ: number;
  bottom: number;
  top: number;
}
/** The share of the line from the lens to an offset at which it enters the box, or -1 when it passes by. Only what is entered before
 * `end` hides the far point. `through`: the far point itself has to lie beyond the box, not in it. */
export function sightEntry(box: SightBox, dx: number, dy: number, dz: number, end: number, through: boolean): number {
  let enter = 0,
    exit = 1;
  for (let axis = 0; axis < 3; axis++) {
    const origin = axis === 0 ? box.lens.x : axis === 1 ? box.lens.y : box.lens.z;
    const delta = axis === 0 ? (dx * box.cos - dz * box.sin) / box.scaleX : axis === 1 ? dy : (dx * box.sin + dz * box.cos) / box.scaleZ;
    const min = axis === 0 ? -box.halfX : axis === 1 ? box.bottom : -box.halfZ;
    const max = axis === 0 ? box.halfX : axis === 1 ? box.top : box.halfZ;
    if (Math.abs(delta) < 1e-6) {
      if (origin < min || origin > max) return -1;
      continue;
    }
    const a = (min - origin) / delta,
      b = (max - origin) / delta;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return -1;
  }
  return enter < end && (!through || exit < 1) ? enter : -1;
}

/** The centre and the eight corners of a box, written from index `n` on; returns the next free index. */
export function boxPoints(box: Box3, points: Vector3[], n: number): number {
  box.getCenter(points[n++]);
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) points[n++].set(x, y, z);
  return n;
}

const memberPoints = Array.from({ length: 9 }, () => new Vector3());
/** The union of a group also has corners where nobody stands. She (the first member) counts by herself, whoever comes near: a fence in front
 * of her must not close because a crawler moved those corners. For the rest, what a line to the union crosses has to hide a member. */
export function hidesSubject(hides: (point: Vector3) => boolean, points: Vector3[], count: number, members: readonly Box3[]): boolean {
  const hidesMember = (member: Box3): boolean => {
    boxPoints(member, memberPoints, 0);
    return memberPoints.some(hides);
  };
  if (members.length > 1 && hidesMember(members[0])) return true;
  for (let i = 0; i < count; i++) if (hides(points[i])) return members.length < 2 || members.some(hidesMember);
  return false;
}

type Place = { x: number; y: number; z: number };
const walkerPoint = new Vector3();
/** Whether her chest is hidden; `y` is the middle of her body. */
export const hidesChest = (hides: (point: Vector3) => boolean, courier: { x: number; z: number }, y: number): boolean =>
  hides(walkerPoint.set(courier.x, y + 0.2, courier.z));
/** The projected group can extend metres beyond either walker. Only their
 * own centre lines should open a whole building or a terraced storefront. */
export const hidesWalker = (hides: (point: Vector3) => boolean, courier: { x: number; z: number }, y: number, companion?: Place): boolean =>
  hidesChest(hides, courier, y) ||
  hides(walkerPoint.set(courier.x, y - 0.55, courier.z)) ||
  (!!companion && hides(walkerPoint.set(companion.x, companion.y, companion.z)));
