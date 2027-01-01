import { assetView } from '../../assets/viewTraits';
import { worldAssets } from '../../content/assets/worldDefinitions';
import { Box3, Matrix4, Vector3, type Object3D } from 'three';
import type { InstancedGroup } from '../InstancedGroup';
import type { GroundField } from '../GroundField';
import type { Parked } from './wheelSeat';

/**
 * Exact parked-car contact against the same drawn road as the exhaustive
 * probe. A detailed pickup has over 670k vertices. Once we have a tyre
 * contact, almost all of the body is too high to improve it.
 */
export function parkedGap(
  batch: InstancedGroup,
  placement: Matrix4,
  origin: [number, number],
  road: GroundField,
  fallback: GroundField,
  height: (x: number, z: number) => number | null,
) {
  const offset = new Vector3(origin[0], 0, origin[1]);
  const parts = batch.contactSurfaces.map(({ mesh, local }) => {
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const transform = new Matrix4().multiplyMatrices(placement, local);
    const box = new Box3().copy(geometry.boundingBox!).applyMatrix4(transform).translate(offset).expandByScalar(1e-6);
    return { position: geometry.getAttribute('position'), local, box, transform };
  });
  parts.sort((a, b) => a.box.min.y - b.box.min.y);
  const point = new Vector3();
  let best = Infinity;
  for (const { position, box, transform, local } of parts) {
    if (box.isEmpty()) continue;
    const top = Math.max(road.upperBound(box), fallback.upperBound(box));
    if (top === -Infinity || box.min.y - top > best) continue;
    const e = transform.elements;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      // The combined transform is only for rejection. Keep both original
      // transforms and the exact operation order at ground triangle edges.
      const level = e[1] * x + e[5] * y + e[9] * z + e[13];
      if (level - top > best + 1e-6) continue;
      point.set(x, y, z).applyMatrix4(local).applyMatrix4(placement);
      const support = height(point.x + origin[0], point.z + origin[1]);
      if (support !== null) best = Math.min(best, point.y - support);
    }
  }
  return best;
}

/** Metres that hub caps and mirror tip of a car on its side are pressed into the road. They stand out by a hand's breadth: on their
 * tips alone the whole body would hover. */
export const pressedM = 0.035;
/** The pivot is on the axle plane. Roll around the car's long axis,
 * preserving the road fit, yaw and centre of its original footprint. */
export function rollOntoSide(ref: Object3D, size: { y: number; z: number }, pressed = 0) {
  ref.translateZ(-size.y * ref.scale.y / 2);
  ref.rotateX(Math.PI / 2);
  ref.position.y += size.z * ref.scale.z / 2 - pressed;
}
/** Where a car on its side touches the road: the mirror, a little behind the front hub cap, as parts of its height; */
const mirrorAt = { x: 0.78, y: 0.74 };
/** and the hub caps, so many metres across, before a tyre that lies so much higher. */
const hubRim = 0.16;
const tyreRelief = 0.06;

/** On its side, with one end on a kerb: the car leans from hub to hub, instead of one end hovering and the other in the paving. */
export function layOnSide(ground: Pick<GroundField, 'height'>, ref: Object3D, id: string, origin: [number, number]): void {
  const size = worldAssets[id].dimensions,
    floor = ref.position.y;
  rollOntoSide(ref, size, pressedM);
  delete ref.userData.parked;
  const [rear, front, radius] = assetView(id)?.carProfileM ?? [-0.3 * size.x, 0.3 * size.x, 0.4];
  ref.updateMatrixWorld(true);
  const under = (x: number, y: number) => {
    const at = ref.localToWorld(new Vector3(x, y, size.z / 2));
    return ground.height(origin[0] + at.x, origin[1] + at.z, floor + 0.3) ?? floor;
  };
  /** What holds a wheel up: the ground under its hub cap, or a kerb under the rest of it. */
  const wheel = (x: number) => {
    let top = under(x, radius);
    for (let k = 0; k < 12; k++) {
      const along = Math.cos((k * Math.PI) / 6),
        across = Math.sin((k * Math.PI) / 6);
      top = Math.max(top, under(x + hubRim * along, radius + hubRim * across), under(x + radius * along, radius + radius * across) - tyreRelief);
    }
    return top;
  };
  const back = wheel(rear),
    mirror = under(mirrorAt.x, size.y * mirrorAt.y),
    slope = Math.max((wheel(front) - back) / (front - rear), (mirror - back) / (mirrorAt.x - rear));
  // Its own Y axis lies level across the road now, and Z points down.
  ref.rotateY(Math.atan(slope));
  ref.position.y += back - rear * slope - floor;
}

export function restOnGround(ground: GroundField, ref: Object3D, id: string, origin: [number, number]): void {
  const size = worldAssets[id]?.dimensions;
  if (!size || ref.position.y > 0.01 || assetView(id)?.ownGround) return;
  const hx = size.x * ref.scale.x * 0.32,
    hz = size.z * ref.scale.z * 0.4,
    c = Math.cos(ref.rotation.y),
    s = Math.sin(ref.rotation.y);
  const heights = [
    [hx, hz],
    [hx, -hz],
    [-hx, hz],
    [-hx, -hz],
  ]
    .map(([x, z]) => ground.height(origin[0] + ref.position.x + x * c + z * s, origin[1] + ref.position.z - x * s + z * c))
    .filter((h): h is number => h !== null)
    .sort((a, b) => a - b);
  if (heights.length < 2) return;
  // Median of the four wheel spots: a lane stripe or a kerb under one wheel does not lift the whole car.
  const middle = heights.length / 2,
    height = heights.length % 2 ? heights[Math.floor(middle)] : (heights[middle - 1] + heights[middle]) / 2;
  ref.position.y = Math.max(ref.position.y, height);
  // Level for now; drawn, it goes onto its wheels (wheelSeat.ts).
  ref.userData.parked = { y: ref.position.y, turn: ref.quaternion.clone() } satisfies Parked;
}
