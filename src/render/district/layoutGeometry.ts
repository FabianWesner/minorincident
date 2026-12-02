/** Static layout cloning and matrix freezing for district render batches. */
import { Mesh, type Object3D } from 'three/webgpu';
import type { InstancedGroup } from '../InstancedGroup';

/** Baked layout transforms are immutable after attachment. Visibility and
 * material cutaways remain live, but rendering need not revisit every child matrix. */
export function freezeLayout(root: Object3D): void {
  root.updateWorldMatrix(true, true);
  root.traverse(node => {
    node.matrixAutoUpdate = false;
    node.matrixWorldAutoUpdate = false;
  });
  root.updateMatrixWorld = () => {};
}
/** Batch placement matrices (doors, roofs, physics props) live in instance buffers.
 * The batch's own transform stays fixed under the district's immutable origin. */
export function freezeBatch(batch: InstancedGroup): void {
  batch.visible = batch.references.length > 0;
  batch.freezeWorld();
}
/** Placement/crown data is read from the source GLB below. Its cloned empty
 * markers draw nothing, but otherwise enter every frame's matrix/shadow walk. */
/** Keep the source markers for reference assembly without allocating a second
 * copy of thousands of invisible leaves that would immediately be discarded. */
export function cloneLayoutGeometry<T extends Object3D>(root: T): T {
  const clone = root.clone(false);
  for (const child of root.children) {
    if (!(child instanceof Mesh) && !child.children.length && (typeof child.userData.assetId === 'string' || child.userData.foliageColors))
      continue;
    clone.add(cloneLayoutGeometry(child));
  }
  return clone;
}
