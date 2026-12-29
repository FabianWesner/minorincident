import { type Matrix4, type Object3D, type SkinnedMesh, Vector3 } from 'three';

import { lowerTread, type StreetHeight } from '../GroundField';

/** At a kerb, the toe pads may land on the step before the centre.
 * Sample in the solved transform, which can be shorter than the stride. */
export function padHeight(street: StreetHeight, ankle: Matrix4, vertices: readonly Vector3[], floor: number, point: Vector3) {
  for (const vertex of vertices) {
    point.copy(vertex).applyMatrix4(ankle);
    const height = street(point.x, point.z);
    if (height !== null && height > floor && height - floor < 0.2) floor = height;
  }
  return floor;
}

/** Collect the underside of each paw in its own joint coordinates, once
 * in bind pose. The feet roll differently on the folded hind legs. */
export function pads(body: SkinnedMesh): Record<string, number[][]> {
  const { position, skinIndex } = body.geometry.attributes;
  const soles: Record<string, number[][]> = {};
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > 0.012) continue;
    const index = skinIndex.getX(i);
    const bone = body.skeleton.bones[index];
    if (!bone.name.startsWith('paw')) continue;
    point.fromBufferAttribute(position, i).applyMatrix4(body.bindMatrix).applyMatrix4(body.skeleton.boneInverses[index]);
    (soles[bone.name] ??= []).push(point.toArray());
  }
  return soles;
}

/** Keep the body low enough for all four paws to reach the ground
 * as it steps down a curb. The legs on the high side bend independently. */
export function standOnStreet(root: Object3D, height: StreetHeight) {
  const { x, y, z } = root.position;
  if (lowerTread(height, x, z)) {
    root.position.y = height(x, z) ?? y;
    return;
  }
  const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y);
  let low = Infinity;
  for (const u of [-0.419, 0.293]) {
    for (const v of [-0.16, 0.16]) {
      const h = height(x + c * u + s * v, z - s * u + c * v);
      if (h !== null && Math.abs(h - y) < 0.2) low = Math.min(low, h);
    }
  }
  if (Number.isFinite(low)) root.position.y = low;
}

/** A slow walk keeps a second foot under the body. The trot has a short
 * suspension and the gallop folds higher, with a longer airborne phase.
 * The contact span is limited by the short two-link leg. */
export function supportTime(clip: string, stride: number) {
  const hold = clip === 'corgi-walk' ? 0.53 : clip === 'corgi-trot' ? 0.415 : 0.216;
  return Math.min(hold, 0.276 / Math.max(0.001, stride));
}

export function pawLift(clip: string, phase: number) {
  const high = clip === 'corgi-walk' ? 0.046 : clip === 'corgi-trot' ? 0.071 : 0.094;
  return high * Math.sin(Math.PI * phase) * (1 + 0.15 * Math.cos(Math.PI * phase));
}

/** A catch-up step or a rapid turn can put the previous support point
 * beyond the short leg's reach. Keep the vertical arc and shorten the reach. */
export function reachableAnkle(target: Vector3, hip: Vector3, length: number) {
  const full = length - 0.00015;
  const vertical = target.y - hip.y;
  const horizontal = Math.hypot(target.x - hip.x, target.z - hip.z);
  const reach = Math.sqrt(Math.max(0, full * full - vertical * vertical));
  if (horizontal > reach) {
    target.x = hip.x + ((target.x - hip.x) * reach) / horizontal;
    target.z = hip.z + ((target.z - hip.z) * reach) / horizontal;
  }
}
