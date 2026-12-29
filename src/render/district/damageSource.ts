import { Matrix4, Mesh, type BufferGeometry, type Object3D } from 'three/webgpu';
import type { InstancedGroup } from '../InstancedGroup';
import type { LodBatch } from './DistrictBuild';

export interface DamageBinding {
  entry: LodBatch;
  ref: Object3D;
}

export function destructionBinding(entries: LodBatch[], id: string): DamageBinding | undefined {
  for (const entry of entries) {
    const ref = entry.refs.find(r => r.userData.placementId === id);
    if (ref) return { entry, ref };
  }
}

/** Borrow the batch that actually represents this placement, including a
 * streamed stand-in, lighting, decay variants and the phone quality policy. */
export function placementBatch(entry: LodBatch, ref: Object3D): InstancedGroup {
  const band = entry.bands[entry.refs.indexOf(ref)];
  return band === 'lod0' ? entry.hero : band === 'lod2' ? entry.far : entry.near;
}

const identity = new Matrix4();
export function cutGeometry(node: Mesh, local: Matrix4): BufferGeometry {
  const geometry = node.geometry.clone();
  if (!local.equals(identity)) geometry.applyMatrix4(local);
  return geometry;
}

/** Cuts are in prototype coordinates. Put the surviving faces back in their
 * original mesh space so local-space shaders and moving pivots do not jump. */
export function cutMesh(node: Mesh, geometry: BufferGeometry, local: Matrix4, drawn?: Object3D): Mesh {
  const mesh = new Mesh(geometry, node.material);
  mesh.name = node.name;
  mesh.userData.interior = node.userData.interior;
  mesh.userData.door = node.userData.door;
  mesh.castShadow = (drawn ?? node).castShadow;
  mesh.receiveShadow = (drawn ?? node).receiveShadow;
  mesh.matrix.copy(local);
  mesh.matrixAutoUpdate = false;
  if (!local.equals(identity)) geometry.applyMatrix4(local.clone().invert());
  return mesh;
}
