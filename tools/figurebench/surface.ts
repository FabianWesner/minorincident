import { InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, InstancedMesh, type Group } from 'three/webgpu';
import { CrowdMaterials } from '../../src/render/crowd/CrowdMaterials';
import { defaultCrowdConfig } from '../../src/presentation/levelViewConfig';
import { alphaLookAssets } from '../../src/data/alphaLooks';
import { crowdDefinitions, type BatchLook } from '../../src/render/crowd/shared';
import { crowdBakeId } from '../../src/render/crowdModels';
import { assetView } from '../../src/assets/viewTraits';
import { crowdSurfaceBindings, interleaveTexturedCrowd } from '../../src/render/characters/crowdTexture';
import { fitFigure } from '../../src/render/characters/fitFigure';
import { bindFace } from '../../src/render/characters/facialMotion';
import { CrowdPosePalette } from '../../src/render/characters/CrowdPosePalette';
import { civilianMaterial, residentPaint } from '../../src/render/npc/CivilianMaterial';
import { toyEyeModels } from '../../src/render/npc/civilian/shared';
import type { PreparedCivilian } from '../../src/render/npc/prepareCivilianGeometry';
import type { Materials } from '../../src/render/Materials';
import { species, type Tier } from './catalog';

export function surface(id: string, lod: Tier, model: Group, baked: PreparedCivilian, near: PreparedCivilian | undefined, scale: number, shading: Materials) {
  const geometry = baked.geometry;
  const atlas = baked.texture!;
  const civilian = id.startsWith('npc.');
  const animal = species(id),
    healthy = id.startsWith('amb.'),
    alpha = alphaLookAssets.includes(id);
  const def = crowdDefinitions(new Set(), animal ? [animal] : []).find(d => crowdBakeId(d) === id);
  // The game's own preparation: never add a pose pass here, add it there.
  fitFigure(baked, id, model, near);
  if (baked.clip.neckCut) baked.clip.neckCut.scale = scale;
  if (civilian)
    bindFace(geometry, model.getObjectByName('root')?.userData.figureKitFaceModel ?? id, new Matrix4().fromArray(baked.clip.binds, baked.clip.parts.indexOf('head') * 16), lod);
  const poses = new CrowdPosePalette(baked.clip, 1);
  const result = civilian
    ? resident(id, baked, poses, shading)
    : infected(
        {
          def: def ?? { id, asset: id, windup: 0.35 },
          key: id,
          role: animal ?? 'runner',
          asset: def?.asset ?? id,
          lod,
          crowd: defaultCrowdConfig,
          model,
          atlas,
          healthy,
          human: !animal,
          alpha,
          regularAlpha: alpha,
          capacity: 1,
          enclosureBoss: !!animal && !healthy && animal !== 'dog',
          textured: true,
          skinAlbedo: true,
          infectedAtlas: !animal,
          corpseLod: lod,
        },
        baked,
        poses,
        shading,
      );
  const mesh = new InstancedMesh(geometry, result.material, 1);
  const matrices = new InstancedInterleavedBuffer(mesh.instanceMatrix.array, 16, 1);
  for (let i = 0; i < 4; i++) geometry.setAttribute('_crowd' + i, new InterleavedBufferAttribute(matrices, 4, i * 4));
  mesh.frustumCulled = false;
  Object.defineProperty(mesh, 'isInstancedMesh', { value: false, writable: true });
  mesh.onBeforeRender = () => {
    result.bind();
    matrices.version = mesh.instanceMatrix.version;
  };
  return { ...result, mesh, poses, def };
}
function resident(id: string, baked: PreparedCivilian, poses: CrowdPosePalette, shading: Materials) {
  const data = new InstancedInterleavedBuffer(new Float32Array(9), 9, 1);
  const tint = new InterleavedBufferAttribute(data, 4, 1);
  const state = new InterleavedBufferAttribute(data, 4, 5);
  const frame = new InterleavedBufferAttribute(data, 1, 0);
  baked.geometry.setAttribute('_variant', tint).setAttribute('_overlay', state).setAttribute('_clip_frame', frame);
  const shared = civilianMaterial(shading, baked.doubleSided, poses.texture, {
    atlas: baked.texture,
    bindRow: poses.bindRow,
    sculpted: true,
    toyEyes: toyEyeModels.has(id),
    numberedHelmet: assetView(id)?.numberedHelmet,
  });
  const bind = () => shared.bindTexture(poses.texture, baked.texture);
  crowdSurfaceBindings.set(baked.geometry, { bind, textures: [baked.texture!], pose: poses.texture, figure: residentPaint(id) });
  return {
    tint,
    state,
    frame,
    material: shared.material,
    bind,
    release: shared.release,
  };
}
function infected(look: BatchLook, baked: PreparedCivilian, poses: CrowdPosePalette, shading: Materials) {
  const materials = new CrowdMaterials({ shading, sharedSkinMaterials: new Map() });
  const spec = materials.batchSurface(look, baked, poses);
  const { material, sharedSkin } = materials.batchMaterial(look, spec, baked, poses);
  interleaveTexturedCrowd(baked.geometry);
  return {
    tint: spec.tint,
    state: spec.state,
    material,
    frame: undefined,
    release: () => material.dispose(),
    bind: () => {
      if (spec.sharedPose) spec.sharedPose.value = poses.texture;
      if (sharedSkin) sharedSkin.atlas.value = baked.texture!;
    },
  };
}
