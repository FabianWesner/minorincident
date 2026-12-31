import { BufferAttribute, type BufferGeometry } from 'three';

/** New indexed meshes with tightly packed float positions. Accumulate in
 * triangle order and round at each store, just like computeVertexNormals.
 * Avoid the per-corner attribute accessors for the street and cut meshes. */
export function indexedNormals(geometry: BufferGeometry): void {
  const p = geometry.attributes.position.array;
  const index = geometry.index!.array;
  const n = new Float32Array(p.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2];
    const ax = p[a] - p[b], ay = p[a + 1] - p[b + 1], az = p[a + 2] - p[b + 2];
    const cx = p[c] - p[b], cy = p[c + 1] - p[b + 1], cz = p[c + 2] - p[b + 2];
    const x = cy * az - cz * ay, y = cz * ax - cx * az, z = cx * ay - cy * ax;
    for (let j = i; j < i + 3; j++) {
      const v = 3 * index[j];
      n[v] += x;
      n[v + 1] += y;
      n[v + 2] += z;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i], y = n[i + 1], z = n[i + 2];
    const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    n[i] *= scale;
    n[i + 1] *= scale;
    n[i + 2] *= scale;
  }
  const normal = new BufferAttribute(n, 3);
  normal.needsUpdate = true;
  geometry.setAttribute('normal', normal);
}
