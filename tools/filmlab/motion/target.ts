import { SkinnedMesh, Vector3, type Bone, type Object3D } from 'three';
import type { Target } from './retarget';

/** Joints, bind positions and every third skin point of a loaded figure standing in its bind pose. */
export function targetOf(model: Object3D): Target & { bones: Bone[] } {
  model.updateMatrixWorld(true);
  const bones: Bone[] = [], skins: SkinnedMesh[] = [];
  model.traverse(o => {
    if ((o as Bone).isBone) bones.push(o as Bone);
    if ((o as SkinnedMesh).isSkinnedMesh && !/hair/i.test(o.name)) skins.push(o as SkinnedMesh);
  });
  const position: number[] = [], index: number[] = [], weight: number[] = [], v = new Vector3();
  for (const m of skins) {
    const { position: p, skinIndex, skinWeight } = m.geometry.attributes, map = m.skeleton.bones.map(b => bones.indexOf(b));
    // All of the shoes, a third of the rest.
    for (let i = 0; i < p.count; i++) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      if (i % 3 && v.y > 0.03) continue;
      position.push(...v.toArray());
      for (let k = 0; k < 4; k++) {
        index.push(map[skinIndex.getComponent(i, k)]);
        weight.push(skinWeight.getComponent(i, k));
      }
    }
  }
  return {
    bones, joints: bones.map(b => b.name), parents: bones.map(b => bones.indexOf(b.parent as Bone)),
    bind: bones.map(b => b.getWorldPosition(new Vector3()).toArray()),
    skin: { position: new Float32Array(position), index: new Uint16Array(index), weight: new Float32Array(weight) },
  };
}
