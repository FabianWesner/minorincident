import { BufferGeometry, Mesh } from 'three/webgpu';
import { B, type Skeleton } from '../core/skeleton';

const body = new WeakMap<BufferGeometry, Mesh | null>();
const arms = new WeakMap<BufferGeometry, Mesh | null>();
/** What she sees of herself: everything but head, hair and the upper half of the neck, on the same bones as the full figure. The open
 * neck has to stay behind the lens (crowd/street/OwnBody.ts). During a reach the hands follow the prop, so the torso can cross the lens. */
export function sleeves(mesh: Mesh, skeleton: Skeleton, reaching = false) {
  const cache = reaching ? arms : body;
  if (cache.has(mesh.geometry)) return cache.get(mesh.geometry);
  const { attributes, index } = mesh.geometry;
  const { skinIndex, skinWeight } = attributes;
  if (!index || !skinIndex || !skinWeight) return;
  const hidden = new Uint8Array(skinIndex.count);
  for (let i = 0; i < hidden.length; i++) {
    let weight = 0;
    for (let k = 0; k < 4; k++) {
      const bone = skeleton.carrier[skinIndex.getComponent(i, k)];
      const forearm = bone === B.fore[0] || bone === B.fore[1] || bone === B.hand[0] || bone === B.hand[1];
      if (reaching ? !forearm : bone === B.head) weight += skinWeight.getComponent(i, k);
    }
    if (weight > 0.5) hidden[i] = 1;
  }
  const triangles: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (!hidden[a] && !hidden[b] && !hidden[c]) triangles.push(a, b, c);
  }
  const part = triangles.length ? new Mesh(new BufferGeometry().setIndex(triangles), mesh.material) : null;
  if (part) part.geometry.attributes = attributes;
  cache.set(mesh.geometry, part);
  return part;
}
