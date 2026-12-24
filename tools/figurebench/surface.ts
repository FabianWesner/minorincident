import { InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, InstancedMesh, type Group } from 'three/webgpu';
import { CrowdMaterials } from '../../src/render/crowd/CrowdMaterials';
import { defaultCrowdConfig } from '../../src/presentation/levelViewConfig';
import { alphaLookAssets } from '../../src/data/alphaLooks';
import { crowdDefinitions, type BatchLook } from '../../src/render/crowd/shared';
import { crowdBakeId } from '../../src/render/crowdModels';
import { assetView } from '../../src/assets/viewTraits';
import { fitAlphaNeck, markJointCuts, packCrowdParts } from '../../src/render/assets/crowdParts';
import { handHull } from '../../src/render/characters/handHull';
import { cutWounds, markRawEnds } from '../../src/render/assets/rawEnds';
import { looseClothJoint } from '../../src/render/characters/motion/apron';
import { interleaveCrowdSurface, interleaveTexturedCrowd } from '../../src/render/characters/crowdTexture';
import { markCrowdAppearance } from '../../src/render/characters/CrowdAppearance';
import { compactCrowdGeometry } from '../../src/render/characters/compactCrowdGeometry';
import { repairDeathPoses } from '../../src/render/characters/deathPose';
import { groundFalls } from '../../src/render/characters/fallGround';
import { poseBentKnees } from '../../src/render/characters/motion/crouched';
import { seatLimbs } from '../../src/render/characters/motion/armSockets';
import { clearHead } from '../../src/render/characters/motion/headRoom';
import { settleLimpFalls } from '../../src/render/characters/motion/limpFalls';
import { settleBroadFalls } from '../../src/render/characters/motion/broadFalls';
import { poseInfectedGround } from '../../src/render/characters/motion/supportedRise';
import { poseSlackCollapse } from '../../src/render/characters/motion/slightAlpha';
import { poseSlackBody } from '../../src/render/characters/motion/slackBody';
import { streetPerformance } from '../../src/render/characters/motion/infectedPoses';
import { animalPerformance } from '../../src/render/characters/motion/animalPoses';
import { civilianPoseAtlas } from '../../src/render/characters/motion/civilianPoses';
import { bindFace } from '../../src/render/characters/facialMotion';
import { CrowdPosePalette } from '../../src/render/characters/CrowdPosePalette';
import { civilianMaterial } from '../../src/render/npc/CivilianMaterial';
import { toyEyeModels } from '../../src/render/npc/civilian/shared';
import { fitForearms } from '../../src/render/npc/fitForearms';
import type { PreparedCivilian } from '../../src/render/npc/prepareCivilianGeometry';
import type { Materials } from '../../src/render/Materials';
import { species, type Tier } from './catalog';

export function surface(id: string, lod: Tier, model: Group, baked: PreparedCivilian, scale: number, shading: Materials) {
  const geometry = baked.geometry;
  const atlas = baked.texture!;
  const civilian = id.startsWith('npc.');
  const animal = species(id),
    healthy = id.startsWith('amb.'),
    alpha = alphaLookAssets.includes(id);
  const def = crowdDefinitions(new Set(), animal ? [animal] : []).find(d => crowdBakeId(d) === id);
  if (civilian) {
    interleaveCrowdSurface(geometry);
    fitForearms(baked);
    baked.clip = civilianPoseAtlas(baked, model, id);
    baked.clip.rawEnds = markRawEnds(geometry, baked.clip);
    baked.clip.hands = handHull(geometry, baked.clip);
    geometry.userData.cutWounds = cutWounds(geometry, baked.clip);
    bindFace(geometry, model.getObjectByName('root')?.userData.figureKitFaceModel ?? id, new Matrix4().fromArray(baked.clip.binds, baked.clip.parts.indexOf('head') * 16), lod);
  } else {
    const asset = def?.asset ?? id;
    const traits = assetView(id) ?? assetView(asset);
    baked.clip.headSink = traits?.headSinkM;
    baked.clip.limpFalls = traits?.limpFalls;
    baked.clip.softShins = traits?.softShins;
    baked.clip.wristCut = traits?.wristCut;
    baked.clip.shoulderCut = traits?.shoulderCut;
    baked.clip.palmForeArm = traits?.palmForeArm;
    baked.clip.straightPalms = traits?.straightPalms;
    baked.clip.wristBend = traits?.wristBend;
    baked.clip.handRaise = traits?.handRaise;
    baked.clip.stumpCaps = traits?.stumpCaps;
    baked.clip.hipCut = traits?.hipCut;
    baked.clip.cutInset = traits?.cutInset;
    baked.clip.looseCloth = looseClothJoint(traits, baked.clip.parts);
    baked.clip.drapedSkirt = traits?.hangingSkirt === 'draped';
    baked.clip.lapApron = traits?.lapApron;
    baked.clip.shinDrop = traits?.shinDrop;
    baked.clip.borrowedRig = !!assetView(asset)?.ownMotion && id !== asset && !assetView(id)?.rigMotion;
    baked.clip.ownStrikes = assetView(id)?.ownStrikes;
    const sockets = assetView(id);
    baked.clip = seatLimbs(baked.clip, sockets);
    // The civilian bake worker repairs deaths before the live pose layers.
    repairDeathPoses(baked.clip, geometry, { prone: !!traits?.proneDeath, supineFalls: traits?.supineFalls });
    baked.clip = animal ? animalPerformance(baked.clip, !healthy, asset, geometry) : streetPerformance(baked.clip, asset, geometry);
    repairDeathPoses(baked.clip, geometry, { prone: alpha || !!traits?.proneDeath, supineFalls: traits?.supineFalls });
    baked.clip.fistCrawl = traits?.kneeCrawl === 'fists';
    if (traits?.bentKnees) poseBentKnees(baked.clip);
    if (traits?.headRoom) clearHead(baked.clip, traits.headRoom);
    const slack = traits?.slackCollapse;
    if (slack === 'loose') poseSlackBody(baked.clip, geometry, traits?.crumpleBack, traits?.pacedFalls, !!traits?.kneeCrawl, traits?.firmNeck);
    else if (slack) poseSlackCollapse(baked.clip, slack === 'crumple', traits?.kneeFold, traits?.forearmsAhead);
    // The repaired deaths bend the donor's limbs anew.
    baked.clip = seatLimbs(baked.clip, sockets);
    if (!animal) groundFalls(baked.clip, geometry);
    if (!animal) settleLimpFalls(baked.clip, geometry, traits?.pacedFalls && slack !== 'loose');
    if (slack === 'crumple') settleBroadFalls(baked.clip, geometry);
    if (!animal) poseInfectedGround(baked.clip, geometry, traits);
    packCrowdParts(geometry);
    if (!animal) markCrowdAppearance(geometry);
    compactCrowdGeometry(geometry);
    if (!animal) baked.clip.rawEnds = markRawEnds(geometry, baked.clip);
    if (traits?.stumpCaps === 'joints') markJointCuts(geometry, baked.clip);
    if (alpha) fitAlphaNeck(geometry, baked.clip, scale, assetView(id)?.ownHead);
  }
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
    edgeLight: assetView(id)?.edgeLight,
    outline: assetView(id)?.outline,
  });
  return {
    tint,
    state,
    frame,
    material: shared.material,
    bind: () => shared.bindTexture(poses.texture, baked.texture),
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
