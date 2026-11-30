import { BufferAttribute, Matrix4, Vector3, Mesh, type Object3D, type BufferGeometry } from 'three';

/** Bend the native fingers around a horizontal handle; the wrist and palm stay attached.
 * Both the shader and Scene Lab use these same positions (no substitute hand mesh). */
export function gripPoint(point: Vector3): Vector3 {
  point.x *= 0.45;
  if (point.y < -0.045 && point.y > -0.2) {
    const angle = Math.min(Math.PI, (-0.045 - point.y) / 0.035),
      x = point.x;
    point.x = 0.035 * (1 - Math.cos(angle)) + x * Math.cos(angle);
    point.y = -0.045 - 0.035 * Math.sin(angle) + x * Math.sin(angle);
  }
  // Leave a skin margin around the handle's 1 cm radius, including between vertices.
  const dx = point.x - 0.035,
    dy = point.y + 0.045,
    distance = Math.hypot(dx, dy);
  if (distance < 0.018 && distance > 0) {
    point.x = 0.035 + (dx * 0.018) / distance;
    point.y = -0.045 + (dy * 0.018) / distance;
  }
  return point;
}

export function prepareGrip(geometry: BufferGeometry, handPart: number, binds: Float32Array): void {
  const positions = geometry.getAttribute('position'),
    parts = geometry.getAttribute('_part_index'),
    skin = geometry.getAttribute('_shirt');
  const values = new Float32Array(positions.count * 3),
    point = new Vector3(),
    inverse = new Matrix4().fromArray(binds, handPart * 16),
    rest = inverse.clone().invert();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i);
    const hand = parts.getX(i) === handPart && skin.getX(i) < 0;
    if (hand) {
      point.applyMatrix4(inverse);
      gripPoint(point);
      point.applyMatrix4(rest);
    }
    point.toArray(values, i * 3);
  }
  geometry.setAttribute('_gripPosition', new BufferAttribute(values, 3));
}

/** Keep the grip upright in the figure's frame while its wrist follows the displayed pose. */
export function uprightHand(pose: Float32Array, handPart: number, matrix: Matrix4): void {
  const offset = handPart * 16;
  matrix.fromArray(pose, offset);
  const e = matrix.elements,
    scale = Math.hypot(e[0], e[1], e[2]);
  matrix
    .makeScale(scale, scale, scale)
    .setPosition(pose[offset + 12], pose[offset + 13], pose[offset + 14])
    .toArray(pose, offset);
}

/** The indexed triangles actually submitted after LOD reduction. */
export function handTriangles(geometry: BufferGeometry, handPart: number, gripped = true): Float32Array {
  const positions = geometry.getAttribute(gripped ? '_gripPosition' : 'position'),
    parts = geometry.getAttribute('_part_index'),
    skin = geometry.getAttribute('_shirt'),
    indices = geometry.index;
  const values: number[] = [];
  for (let i = 0; i < (indices?.count ?? positions.count); i++) {
    const v = indices ? indices.getX(i) : i;
    if (parts.getX(v) === handPart && skin.getX(v) < 0) values.push(positions.getX(v), positions.getY(v), positions.getZ(v));
  }
  return new Float32Array(values);
}

/** Flat props meet the fingertips of each native silhouette with a 1 mm skin margin. */
export function gripReach(hand: Float32Array): number {
  let reach = -Infinity;
  for (let i = 0; i < hand.length; i += 3) reach = Math.max(reach, hand[i]);
  return Number.isFinite(reach) ? reach + 0.001 : 0.07;
}

/** The elderly asset carries a baked cane; routines supply the one visible cane. */
export function removeAuthoredCane(root: Object3D): void {
  const hand = root.getObjectByName('handR'),
    remove: Object3D[] = [];
  hand?.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    if (materials.every(material => !/^(pal_)?skin/.test(material.name))) remove.push(node);
  });
  for (const node of remove) node.removeFromParent();
}
