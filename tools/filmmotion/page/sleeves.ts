import { BufferGeometry, Mesh } from 'three/webgpu';
import { B, type Skeleton } from '../core/skeleton';

const cache = new WeakMap<BufferGeometry, Mesh | null>();
/** What she sees of herself: everything but head, hair and the upper half of the neck, on the same bones as the full figure. The open
 * neck has to stay behind the lens (crowd/street/OwnBody.ts). Nothing: this mesh belongs to the head. */
export function sleeves(mesh: Mesh, skeleton: Skeleton) {
  if (cache.has(mesh.geometry)) return cache.get(mesh.geometry);
  const { attributes, index } = mesh.geometry;
  const { skinIndex, skinWeight } = attributes;
  if (!index || !skinIndex || !skinWeight) return;
  const head = new Uint8Array(skinIndex.count);
  for (let i = 0; i < head.length; i++) {
    let weight = 0;
    for (let k = 0; k < 4; k++) if (skeleton.carrier[skinIndex.getComponent(i, k)] === B.head) weight += skinWeight.getComponent(i, k);
    if (weight > 0.5) head[i] = 1;
  }
  const triangles: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (!head[a] && !head[b] && !head[c]) triangles.push(a, b, c);
  }
  const part = triangles.length ? new Mesh(new BufferGeometry().setIndex(triangles), mesh.material) : null;
  if (part) part.geometry.attributes = attributes;
  cache.set(mesh.geometry, part);
  return part;
}
