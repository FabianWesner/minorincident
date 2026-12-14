import { Box3, Matrix4, Vector3, Vector4, type SkinnedMesh } from 'three';

const joints: Matrix4[] = [];
const bindPoint = new Vector4();
const offset = new Vector4();
const local = new Vector3();

/** Exact three.js vertex bounds for the campaign outfit during a fall.
 * The bind transforms are constant across all vertices in the current pose.
 * Keep double precision here. The GPU palette has already rounded to float. */
export function poseBounds(mesh: SkinnedMesh) {
  const { geometry, skeleton, bindMatrix, bindMatrixInverse } = mesh;
  if (geometry.morphAttributes.position?.length) {
    mesh.computeBoundingBox();
    return;
  }
  const box = (mesh.boundingBox ??= new Box3()).makeEmpty();
  const { position, skinWeight, skinIndex } = geometry.attributes;
  for (let i = 0; i < skeleton.bones.length; i++) {
    (joints[i] ??= new Matrix4()).multiplyMatrices(skeleton.bones[i].matrixWorld, skeleton.boneInverses[i]);
  }
  for (let i = 0; i < position.count; i++) {
    bindPoint.set(position.getX(i), position.getY(i), position.getZ(i), 1).applyMatrix4(bindMatrix);
    local.set(0, 0, 0);
    for (let j = 0; j < 4; j++) {
      const weight = skinWeight.getComponent(i, j);
      if (!weight) continue;
      offset.copy(bindPoint).applyMatrix4(joints[skinIndex.getComponent(i, j)]);
      local.x += offset.x * weight;
      local.y += offset.y * weight;
      local.z += offset.z * weight;
    }
    box.expandByPoint(local.applyMatrix4(bindMatrixInverse));
  }
}
