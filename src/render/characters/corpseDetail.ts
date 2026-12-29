import { BufferAttribute, type BufferGeometry, Vector3 } from 'three/webgpu';

/** One pass over a settled body's curved edges. Split only shared index pairs:
 * chart borders, dismemberment cuts and attachment rims keep their exact fit.
 * Midpoints lie halfway between the endpoints' tangent planes. */
export function refineCorpse(geometry: BufferGeometry, parts: readonly string[]) {
  const index = geometry.index;
  if (!index || !geometry.hasAttribute('uv')) return;
  const positions = geometry.getAttribute('position'),
    normals = geometry.getAttribute('normal'),
    tags = geometry.getAttribute('_parts');
  const round = parts.map(name => /^(head|hand[LR]|foreArm[LR])$/.test(name));
  const count = positions.count;
  const key = (a: number, b: number) => (a >= count || b >= count ? -1 : Math.min(a, b) * count + Math.max(a, b));
  const seen = new Set<number>(),
    splits = new Map<number, number>();
  const aNormal = new Vector3(),
    bNormal = new Vector3(),
    edge = new Vector3(),
    point = new Vector3();
  const ends: number[] = [],
    points: number[] = [];
  // Each added point costs two triangles. Cap the extra near-page work at 25%.
  const limit = Math.floor(index.count / 24);
  for (let i = 0; i < index.count && splits.size < limit; i++) {
    const a = index.getX(i),
      b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
    if (!round[tags.getX(a)] || tags.getX(a) !== tags.getX(b) || tags.getW(a) >= 1024 || tags.getW(b) >= 1024) continue;
    const pair = key(a, b);
    if (!seen.has(pair)) {
      seen.add(pair);
      continue;
    }
    if (splits.has(pair)) continue;
    aNormal.fromBufferAttribute(normals, a);
    bNormal.fromBufferAttribute(normals, b);
    point.fromBufferAttribute(positions, a);
    edge.fromBufferAttribute(positions, b).sub(point);
    const bend = edge.dot(bNormal) - edge.dot(aNormal);
    if (bend < 0.004 || aNormal.dot(bNormal) < 0) continue;
    point
      .addScaledVector(edge, 0.5)
      .addScaledVector(aNormal, -edge.dot(aNormal) / 8)
      .addScaledVector(bNormal, edge.dot(bNormal) / 8);
    splits.set(pair, count + splits.size);
    ends.push(a, b);
    points.push(point.x, point.y, point.z);
  }
  if (!splits.size) return;
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    const size = attr.itemSize,
      out = new Float32Array((count + splits.size) * size);
    out.set(attr.array);
    if (name === 'position') out.set(points, count * size);
    else
      for (let j = 0; j < splits.size; j++) {
        for (let c = 0; c < size; c++) {
          const a = attr.getComponent(ends[j * 2], c),
            b = attr.getComponent(ends[j * 2 + 1], c);
          out[(count + j) * size + c] = name === '_parts' ? a : (a + b) * 0.5;
        }
      }
    geometry.setAttribute(name, new BufferAttribute(out, size));
  }
  const faces: number[] = [];
  function emit(a: number, b: number, c: number): void {
    const ab = splits.get(key(a, b)),
      bc = splits.get(key(b, c)),
      ca = splits.get(key(c, a));
    if (ab !== undefined) {
      emit(a, ab, c);
      emit(ab, b, c);
    } else if (bc !== undefined) {
      emit(b, bc, a);
      emit(bc, c, a);
    } else if (ca !== undefined) {
      emit(c, ca, b);
      emit(ca, a, b);
    } else faces.push(a, b, c);
  }
  for (let i = 0; i < index.count; i += 3) emit(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  geometry.setIndex(faces);
}
