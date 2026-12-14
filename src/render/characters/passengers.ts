import { type Group, type Material, type SkinnedMesh } from 'three';
import type { Materials } from '../Materials';
import { livingStencil } from './figureStencil';
import { fitCivilianHeight } from '../npc/figureHeight';
import { fitResident } from './complexions';
import { campaignCostumes } from './costumes';
import type { AssetRegistry } from '../assets/registry';

// Outside the instancer there is no turning shader. Only keep the living
// islands, including the little shadow under a fitted cap. The two meshes
// for protected children never contain the infected islands in the first place.
export function livingPassenger(root: Group, id: string) {
  const mesh = root.getObjectByName('skin_body') as SkinnedMesh;
  fitResident(mesh, id);
  const g = mesh.geometry;
  const { _role: role, color } = g.attributes;
  const index = g.index!;
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const part = role.getX(index.getX(i));
    if (part !== -20 && part !== -24) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  }
  g.setIndex(keep);
  for (let i = 0; i < color.count; i++) {
    if (role.getX(i) === -5) color.setXYZ(i, color.getX(i) * 0.09, color.getY(i) * 0.025, color.getZ(i) * 0.02);
  }
  g.deleteAttribute('_role');
  root.userData.assetId = id;
  root.userData.fieldResident = id;
  fitCivilianHeight(root, id);
  return mesh;
}

const passengers = new Set([...Object.keys(campaignCostumes), 'npc.brother', 'npc.paramedic']);
export function passengerModel(registry: AssetRegistry, materials: Materials, id: string, low: boolean) {
  if (!passengers.has(id)) return;
  return registry.loadSkin(id.slice(4), low ? 'lod2' : 'lod1').then(root => {
    const mesh = livingPassenger(root, id);
    (mesh.material as Material).dispose();
    const material = materials.fromVertexColors('campaign:passenger');
    material.movingFigure.value = 1;
    material.figureRim.value = 0.25;
    material.figureFill.value = 1.8;
    material.userData.sharedPalette = true;
    livingStencil(material);
    mesh.material = material;
    return root;
  });
}
