import { cupRadius, cupSocket } from '../characters/motion/coffee';
import type { PreparedCivilian } from './prepareCivilianGeometry';
import { MathUtils, BufferAttribute, Matrix4, Vector3, Mesh, type Object3D, type BufferGeometry } from 'three';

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

/** Curl the scanned hand around a vertical cup in the existing alternate
 * bind stream. Measure along the palm, since some wrists already flex forward. */
export function fitCupGrip({ geometry, clip }: PreparedCivilian, side: 'L' | 'R') {
  const { position, _parts: parts, _gripPosition: alternate } = geometry.attributes;
  const wrist = clip.parts.indexOf('hand' + side);
  const inverse = new Matrix4().fromArray(clip.binds!, 16 * wrist),
    rest = inverse.clone().invert();
  const [cx, cy, cz] = cupSocket[side],
    sign = side === 'R' ? 1 : -1;
  const points = new Map<number, Vector3>();
  const axis = new Vector3();
  for (let i = 0; i < position.count; i++) {
    if (parts.getX(i) !== wrist) continue;
    const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(inverse);
    points.set(i, p);
    axis.addScaledVector(p, p.x * p.x + p.y * p.y);
  }
  axis.setZ(0).normalize();
  // A coarse hand can lack its wrist ring or its palm side: measure from where this one begins.
  let length = 0.001,
    start = Infinity,
    palm = Infinity;
  for (const p of points.values()) {
    length = Math.max(length, p.dot(axis));
    start = Math.min(start, p.dot(axis));
    palm = Math.min(palm, sign * p.z);
  }
  start = Math.max(0, start);
  palm = Math.max(0, palm + 0.035);
  const along = (p: Vector3) => (p.dot(axis) - start) / (length - start);
  const index = geometry.index,
    corners = index?.count ?? position.count;
  // One flat face from knuckle to fingertip stands off the cup if it is asked to go too far round it.
  let longest = 0;
  for (let i = 0; i < corners; i += 3) {
    const face = [0, 1, 2].map(k => points.get(index ? index.getX(i + k) : i + k));
    if (face.some(p => !p)) continue;
    const reach = face.map(p => along(p!));
    longest = Math.max(longest, Math.max(...reach) - Math.min(...reach));
  }
  const sweep = Math.min(3.34, Math.max(2.8, 1.5 / longest));
  const curl = new Vector3();
  for (const p of points.values()) {
    const t = along(p);
    const across = p.y * axis.x - p.x * axis.y;
    const angle = -1.28 + sweep * t;
    const radius = Math.max(0.046, 0.057 + (sign * p.z - palm) * 0.33);
    curl.set(cx + radius * Math.sin(angle), cy + across * 0.78, cz + sign * radius * Math.cos(angle));
    p.lerp(curl, MathUtils.smoothstep(t, 0, 0.29));
  }
  // The held-prop probe consumes complete triangles in the same wrist frame.
  const faces: Vector3[] = [];
  // Coarse LOD triangles can cut across the cylinder even with every
  // vertex outside. Keep each whole face beyond its tangent plane.
  const angle = (v: Vector3) => Math.atan2(v.x - cx, sign * (v.z - cz));
  for (let i = 0; i < corners; i += 3) {
    const a = points.get(index ? index.getX(i) : i);
    if (!a) continue;
    const b = points.get(index ? index.getX(i + 1) : i + 1),
      c = points.get(index ? index.getX(i + 2) : i + 2);
    if (!b || !c) continue;
    faces.push(a, b, c);
    const u = angle(a),
      v = angle(b),
      w = angle(c);
    const mid = (Math.min(u, v, w) + Math.max(u, v, w)) * 0.5;
    const dx = Math.sin(mid),
      dz = sign * Math.cos(mid);
    for (const p of [a, b, c]) {
      const push = cupRadius - (p.x - cx) * dx - (p.z - cz) * dz;
      if (push > 0) {
        p.x += dx * push;
        p.z += dz * push;
      }
    }
  }
  for (const [i, p] of points) {
    curl.copy(p).applyMatrix4(rest);
    alternate.setXYZ(i, curl.x, curl.y, curl.z);
  }
  const triangles = new Float32Array(faces.length * 3);
  faces.forEach((v, i) => v.toArray(triangles, i * 3));
  return triangles;
}
