import { fitTurnedResident } from '../characters/complexions';
import { crowdSkinName } from '../crowdModels';
import type { AssetRegistry } from './registry';
import type { AssetQuality } from '../../assets/types';
import { Float32BufferAttribute, type Group, MeshBasicMaterial, type SkinnedMesh } from 'three';
import { pads } from '../characters/pawSoles';

/** Actors can reorder outfit indices and recolour faces. All mutable geometry
 * belongs to the clone. The registry owns the compressed prototype. */
export function prepareVertexSkin(scene: Group) {
  const body = scene.getObjectByName('skin_body') as SkinnedMesh;
  const g = (body.geometry = body.geometry.clone());
  // Decode normalized paint and normals to the crowd bake's linear RGB and XYZ.
  for (const name of ['position', 'normal', 'color']) {
    const source = g.getAttribute(name);
    const decoded = new Float32BufferAttribute(new Float32Array(source.count * 3), 3);
    for (let i = 0; i < source.count; i++) decoded.setXYZ(i, source.getX(i), source.getY(i), source.getZ(i));
    g.setAttribute(name, decoded);
  }
  body.material = new MeshBasicMaterial({ vertexColors: true });
  body.material.name = 'tex_vertexColor';
  body.frustumCulled = false;
  body.castShadow = body.receiveShadow = true;
  if (scene.getObjectByName('pawFL')) scene.getObjectByName('root')!.userData.crowdQuadruped = true;
  if (scene.getObjectByName('pawFL') && !scene.getObjectByName('hip')) scene.getObjectByName('root')!.userData.animalSoles = pads(body);
  const tongue = scene.getObjectByName('tongue');
  if (tongue) tongue.userData.corgiTongueJoint = true;
  scene.updateMatrixWorld(true);
  return scene;
}

/** One costume resolver for shipped crowds, live bakes and intact bodies. */
export async function infectedSurface(registry: AssetRegistry, id: string, lod: AssetQuality) {
  const name = crowdSkinName(id);
  if (!registry.has('skin.' + name)) return undefined;
  const scene = await registry.loadSkin(name, lod);
  if (name !== id) fitTurnedResident(scene, id);
  return scene;
}
