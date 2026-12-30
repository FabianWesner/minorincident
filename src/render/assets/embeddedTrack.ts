import { Matrix4, Vector3, type Mesh, type Object3D } from 'three';
import { assetView } from '../../assets/viewTraits';

/**
 * A track people walk along lies in its bed: sleepers and rails authored high above the ballast are lowered into it, so that
 * nobody wades through them to the shin. Every tier of the model, loaded or baked, comes through here once.
 */
export function embedTrack(assetId: string, root: Object3D): void {
  const track = assetView(assetId)?.embeddedTrack;
  if (!track) return;
  const { half, bed, top, proud } = track,
    p = new Vector3(),
    back = new Matrix4();
  root.updateWorldMatrix(true, true);
  root.traverse(node => {
    const { isMesh, geometry } = node as Mesh;
    if (!isMesh || geometry.userData.embedded) return;
    geometry.userData.embedded = true;
    const at = geometry.getAttribute('position');
    back.copy(node.matrixWorld).invert();
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(node.matrixWorld);
      if (Math.abs(p.z) > half || p.y <= bed || p.y > top + 0.02) continue;
      p.y = bed + ((p.y - bed) * proud) / (top - bed);
      p.applyMatrix4(back);
      at.setXYZ(i, p.x, p.y, p.z);
    }
    at.needsUpdate = true;
  });
}
