// The machine of joints that moves a figure (core/skeleton.ts), from its file.
import { SkinnedMesh, Vector3 } from 'three/webgpu';
import type { Figure as Model } from '../../filmlab/figure';
import { isLoad } from '../core/carried';
import { buildSkeleton, type Skeleton } from '../core/skeleton';

/** `kg`: 0 if nobody knows. `step`: 1 for a body that has lost corners in packing (filmpack/fit.ts). */
export function skeletonOf(m: Model, kg: number, step = 3): Skeleton {
  const bones = (m.meshes.find(x => (x as SkinnedMesh).isSkinnedMesh) as SkinnedMesh).skeleton.bones, names = bones.map(b => b.name), v = new Vector3();
  const position: number[] = [], index: number[] = [], weight: number[] = [];
  for (const mesh of m.meshes as SkinnedMesh[]) {
    if (!mesh.isSkinnedMesh || isLoad(mesh.name)) continue;
    const { skinIndex, skinWeight } = mesh.geometry.attributes, rest = mesh.userData.rest as Float32Array, own = mesh.skeleton.bones.map(b => names.indexOf(b.name));
    // A third of the vertices is plenty for a hull.
    for (let i = 0; i < rest.length / 3; i += step) {
      position.push(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
      for (let k = 0; k < 4; k++) {
        index.push(own[skinIndex.getComponent(i, k)]);
        weight.push(skinWeight.getComponent(i, k));
      }
    }
  }
  const up = bones.map(b => {
    let p = b.parent;
    while (p && !names.includes(p.name)) p = p.parent;
    return p ? names.indexOf(p.name) : -1;
  });
  return buildSkeleton(names, up, bones.map(b => b.getWorldPosition(v).toArray()), { position, index, weight }, kg);
}
