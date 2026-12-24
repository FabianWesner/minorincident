import { livingFace, bindFace } from './facialMotion';
import { portraitTones } from './CrowdAppearance';
import { float, texture, uniform, uv } from 'three/tsl';
import { assetView } from '../../assets/viewTraits';
import { portraitCode, portraitColor } from './portrait';
import { regionAlpha } from './crowdRegions';
import { crowdSurfaceBindings, crowdTextureForDraw } from './crowdTexture';
import { lookOf } from '../../sim/world/AgentKeys';
import type { EntitySnapshot } from '../../sim/world/types';
import { crowdShirt, writeCrowdAppearance } from './CrowdAppearance';
import { Color, Vector4, type Group, type Material, type SkinnedMesh } from 'three';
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

// A seated copy uses the same packed palette as its on-foot instance.
export function passengerVariant(id: number, actor?: EntitySnapshot): Vector4 {
  const look = actor ? lookOf(actor) : Math.abs(id);
  const shirt = actor?.appearance ? new Color(actor.appearance.tint) : crowdShirt(look);
  const variant = new Vector4();
  writeCrowdAppearance(variant, 0, look, shirt, 0, false, false, portraitCode(id));
  return variant;
}

const passengers = new Set([...Object.keys(campaignCostumes), 'npc.brother', 'npc.paramedic', 'npc.mrs-alvarez', 'npc.helicopter-pilot']);
export function passengerModel(
  registry: AssetRegistry,
  materials: Materials,
  id: string,
  low: boolean,
  actorId = 0,
  actor?: EntitySnapshot,
) {
  if (!passengers.has(id)) return;
  const skin = id.slice(4);
  const lod = low ? 'lod2' : 'lod1';
  const path = registry.definition('skin.' + skin).skinAlbedo?.[lod];
  return registry.loadSkin(skin, lod).then(async root => {
    const mesh = livingPassenger(root, id);
    if (path) {
      const index = mesh.skeleton.bones.findIndex(b => b.name === 'head');
      if (index >= 0) bindFace(mesh.geometry, id, mesh.skeleton.boneInverses[index], lod);
      const uv = mesh.geometry.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 0.5);
    }
    (mesh.material as Material).dispose();
    mesh.userData.variant = passengerVariant(actorId, actor);
    const map = path && (await registry.skinAlbedo(path));
    const numberedHelmet = !!assetView(id)?.numberedHelmet;
    if (map) crowdSurfaceBindings.set(mesh.geometry, { bind: () => {}, textures: [map] });
    const material = map
      ? materials.fromTexture('campaign:passenger', map, undefined, undefined, () => {
          // A single warmed graph serves every occupant, including clones of the
          // on-foot escort prototype. Each draw binds its own atlas.
          const variant = uniform(new Vector4()).onObjectUpdate(({ object }) => object!.userData.variant as Vector4);
          const atlas = crowdTextureForDraw(texture(map, uv()));
          const painted = portraitColor(atlas.rgb, regionAlpha(atlas, uv()), variant, float(0), numberedHelmet);
          // Direct skinning retains the calm brow line from expressions.py.
          // The instanced crowd has a separate fitted face band.
          return livingFace(variant.w, true)(painted, portraitTones(variant, variant.w.equal(0)).skin);
        }, `passenger:${numberedHelmet}`)
      : materials.fromVertexColors('campaign:passenger');
    material.movingFigure.value = 1;
    material.figureRim.value = path ? 0 : 0.25;
    material.figureFill.value = path ? 1 : 1.8;
    material.userData.sharedPalette = true;
    livingStencil(material);
    mesh.material = material;
    return root;
  });
}
