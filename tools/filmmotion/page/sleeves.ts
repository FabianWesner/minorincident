import { BufferGeometry, Mesh } from 'three/webgpu';
import { B, type Skeleton } from '../core/skeleton';

// The shirt, face and hands share geometry. Keep triangles weighted to the
// arms, including the cuffs, on the same bones as the full figure.
const cache = new WeakMap<BufferGeometry, Mesh | null>();
export function sleeves(mesh: Mesh, skeleton: Skeleton) {
  if (cache.has(mesh.geometry)) return cache.get(mesh.geometry);
  const { attributes, index } = mesh.geometry;
  const { skinIndex, skinWeight } = attributes;
  if (!index || !skinIndex || !skinWeight) return;
  const arm = new Uint8Array(skinIndex.count);
  for (let i = 0; i < arm.length; i++) {
    let weight = 0;
    for (let k = 0; k < 4; k++) {
      const bone = skeleton.carrier[skinIndex.getComponent(i, k)];
      if (bone >= B.arm[0] && bone <= B.hand[1]) weight += skinWeight.getComponent(i, k);
    }
    if (weight > 0.15) arm[i] = 1;
  }
  const triangles: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (arm[a] && arm[b] && arm[c]) triangles.push(a, b, c);
  }
  const part = triangles.length ? new Mesh(new BufferGeometry().setIndex(triangles), mesh.material) : null;
  if (part) part.geometry.attributes = attributes;
  cache.set(mesh.geometry, part);
  return part;
}
