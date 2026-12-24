/** The one place that turns a delivered crowd figure into the figure that is drawn: its falls, rises, crawls and rests are
 * fitted to its own body, in this order. The bake worker, the fallback on the main thread and the figure workbench all call it,
 * so a pose pass added here reaches all of them. It works on CPU data alone and depends only on the bake and the view traits. */
import type { Group } from 'three';
import { assetView, type AssetViewTraits } from '../../assets/viewTraits';
import { alphaLookAssets } from '../../data/alphaLooks';
import { dogCoat } from '../../data/dogAppearance';
import { animalInfected } from '../../data/infected';
import { fitAlphaNeck, markJointCuts, packCrowdParts } from '../assets/crowdParts';
import type { CrowdClip } from '../assets/crowd';
import { cutWounds, markRawEnds } from '../assets/rawEnds';
import { outfitRigs } from '../crowdModels';
import { fitCupGrip } from '../npc/civilianGrip';
import { fitForearms } from '../npc/fitForearms';
import type { PreparedCivilian } from '../npc/prepareCivilianGeometry';
import { measureWoundFrame } from './combat/WoundAnchors';
import { facePalette } from './residentFace';
import { compactCrowdGeometry } from './compactCrowdGeometry';
import { interleaveCrowdSurface } from './crowdTexture';
import { bearBody, matchReach } from './trunkContacts';
import { repairDeathPoses } from './deathPose';
import { falls, groundFalls, settleLevel } from './fallGround';
import { handHull } from './handHull';
import { markCrowdAppearance } from './markCrown';
import { animalPerformance } from './motion/animalPoses';
import { looseClothJoint, skirtDrape } from './motion/apron';
import { skirtPoints } from './motion/skirtCloth';
import { seatLimbs } from './motion/armSockets';
import { settleBroadFalls } from './motion/broadFalls';
import { civilianPoseAtlas } from './motion/civilianPoses';
import { coffeeLips } from './motion/coffee';
import { hangArms, tense } from './motion/hangingArms';
import { poseBentKnees } from './motion/crouched';
import { alphaCrowdClips } from './crowdClipNames';
import { clearHead } from './motion/headRoom';
import { tipHead } from './motion/headTip';
import { streetPerformance } from './motion/infectedPoses';
import { crumpleBack, settleLimpFalls } from './motion/limpFalls';
import { poseSlackBody } from './motion/slackBody';
import { poseSlackCollapse } from './motion/slightAlpha';
import { poseInfectedGround } from './motion/supportedRise';

/** `id` names the drawn figure (`crowdBakeId`), `rig` its skeleton where the bake does not carry one. `near` is the same figure at
 * its nearest detail level, already fitted: a coarser level takes over its poses, so that nothing moves when the level changes
 * with the distance. Fitted to its own few triangles, a fallen arm came to lie up to 1.3 m elsewhere. */
export function fitFigure(baked: PreparedCivilian, id: string, rig: Group | undefined = baked.rig, near?: PreparedCivilian): PreparedCivilian {
  if (baked.fitted) return baked;
  if (baked.geometry.userData.vertexSkin) {
    if (!rig) throw new Error(`${id} has no skeleton to pose`);
    fitResident(baked, id, rig, near);
  } else fitInfected(baked, id, near);
  baked.fitted = true;
  return baked;
}

/** The poses of the nearest level on this surface. Both surfaces stand in the same rest pose, so its rest joints come along: they
 * differ by up to 20 cm between levels. What is measured on the drawn surface is left for the caller. */
function nearPoses(baked: PreparedCivilian, near: PreparedCivilian): PreparedCivilian['clip'] {
  const { clip } = near;
  if (clip.parts.join() !== baked.clip.parts.join()) throw new Error('The detail levels of a figure need the same joints');
  const moved = clip.binds.some((v, i) => Math.abs(v - baked.clip.binds[i]) > 0.003);
  const own = { ...clip, nearRest: moved || undefined, matrices: Float32Array.from(clip.matrices), woundFrame: undefined, rawEnds: undefined, neckCut: undefined };
  matchReach(baked.geometry, near.geometry, clip.parts.length);
  bearBody(baked.geometry, near.geometry, clip, falls.filter(name => !/^(get-up|infection-(rise|stagger))$/.test(name)));
  settleLevel(own, baked.geometry, near);
  // The step belongs to the leg joints: with one of its own a level walks out of phase with the others.
  baked.strideScale = near.strideScale;
  baked.geometry.userData.crowdBinds = near.geometry.userData.crowdBinds;
  return own;
}

function fitResident(baked: PreparedCivilian, id: string, rig: Group, near?: PreparedCivilian): void {
  const { geometry } = baked;
  interleaveCrowdSurface(geometry);
  fitForearms(baked);
  if (coffeeLips[id]) baked.cupHands = { L: fitCupGrip(baked, 'L'), R: fitCupGrip(baked, 'R') };
  if (near) {
    baked.clip = { ...baked.clip, ...facePalette(baked, rig) };
    baked.clip = nearPoses(baked, near);
  } else baked.clip = civilianPoseAtlas(baked, rig, id);
  const { clip } = baked;
  clip.rawEnds = markRawEnds(geometry, clip);
  clip.hands ??= handHull(geometry, clip);
  geometry.userData.cutWounds = cutWounds(geometry, clip);
  baked.marked = true;
}

/** The figure whose skeleton and motion a costume or a coat wears. */
export function rigOf(id: string): string {
  const coat = dogCoat(id);
  return outfitRigs[id] ?? (coat ? id.slice(0, -coat.length - 1) : id);
}

function fitInfected(baked: PreparedCivilian, id: string, near?: PreparedCivilian): void {
  const { geometry } = baked,
    asset = rigOf(id),
    animal = isAnimal(id),
    own = assetView(id),
    // An outfit on a borrowed rig carries its own traits.
    traits = own ?? assetView(asset);
  if (near) baked.clip = nearPoses(baked, near);
  else poseInfected(baked, id);
  const seated = baked.clip;
  packCrowdParts(geometry);
  seated.woundFrame ??= measureWoundFrame(geometry, seated);
  if (!animal) markCrowdAppearance(geometry);
  compactCrowdGeometry(geometry);
  if (!animal) seated.rawEnds = markRawEnds(geometry, seated);
  if (traits?.stumpCaps === 'joints') markJointCuts(geometry, seated);
  // Whoever draws the figure sets the scale it stands at (`standAt`).
  if (alphaLookAssets.includes(asset)) fitAlphaNeck(geometry, seated, 1, own?.ownHead);
}

const isAnimal = (id: string) => animalInfected.some(def => def.id === 'infected.' + id.split('.')[1]);

function poseInfected(baked: PreparedCivilian, id: string): void {
  const { geometry } = baked,
    asset = rigOf(id),
    animal = isAnimal(id),
    alpha = alphaLookAssets.includes(asset),
    own = assetView(id),
    traits = own ?? assetView(asset);
  // The rows of a bake made at load are shared between looks.
  baked.clip = { ...baked.clip, matrices: Float32Array.from(baked.clip.matrices) };
  dress(baked.clip, traits);
  if (traits?.hangingSkirt) baked.clip.skirt = skirtPoints(geometry, baked.clip.parts);
  baked.clip.borrowedRig = !!assetView(asset)?.ownMotion && id !== asset && !own?.rigMotion;
  baked.clip.ownStrikes = own?.ownStrikes;
  baked.clip = seatLimbs(baked.clip, own);
  const supineFalls = traits?.supineFalls;
  repairDeathPoses(baked.clip, geometry, { prone: !!traits?.proneDeath, supineFalls });
  // The old zoo dog has no surface of its own and keeps its plain clips.
  if (geometry.userData.sculptedCrown !== undefined)
    baked.clip = animal
      ? animalPerformance(baked.clip, !id.startsWith('amb.'), asset, geometry)
      : streetPerformance(baked.clip, asset, geometry);
  const { clip } = baked;
  // Alphas fall onto their faces (live and frozen share the clip).
  repairDeathPoses(clip, geometry, { prone: alpha || !!traits?.proneDeath, supineFalls });
  clip.fistCrawl = traits?.kneeCrawl === 'fists';
  if (traits?.bentKnees) poseBentKnees(clip);
  if (traits?.headRoom) clearHead(clip, traits.headRoom);
  const slack = traits?.slackCollapse;
  if (slack === 'loose') poseSlackBody(clip, geometry, traits?.crumpleBack, traits?.pacedFalls, !!traits?.kneeCrawl, traits?.firmNeck);
  else if (slack) poseSlackCollapse(clip, slack === 'crumple', traits?.kneeFold, traits?.forearmsAhead);
  // The repaired deaths bend the donor's limbs anew.
  const seated = (baked.clip = seatLimbs(clip, own));
  if (slack && slack !== 'loose' && traits?.crumpleBack) crumpleBack(seated);
  if (!animal) {
    groundFalls(seated, geometry);
    settleLimpFalls(seated, geometry, traits?.pacedFalls && slack !== 'loose', traits?.evenFling);
  }
  if (slack === 'crumple') settleBroadFalls(seated, geometry);
  if (traits?.headTip) tipHead(seated, traits.headTip);
  if (!animal) poseInfectedGround(seated, geometry, traits);
  if (!animal && !own?.wideArms) hangArms(seated, seated.matrices as Float32Array, geometry, alphaCrowdClips, tense);
}

/** What the figure's clothes and joints ask of the pose passes and of the live motion. */
function dress(clip: CrowdClip, traits: AssetViewTraits | undefined): void {
  clip.headSink = traits?.headSinkM;
  clip.limpFalls = traits?.limpFalls;
  clip.softShins = traits?.softShins;
  clip.wristCut = traits?.wristCut;
  clip.shoulderCut = traits?.shoulderCut;
  clip.headCut = traits?.headCut;
  clip.palmForeArm = traits?.palmForeArm;
  clip.straightPalms = traits?.straightPalms;
  clip.wristBend = traits?.wristBend;
  clip.handRaise = traits?.handRaise;
  clip.stumpCaps = traits?.stumpCaps;
  clip.hipCut = traits?.hipCut;
  clip.cutInset = traits?.cutInset;
  clip.looseCloth = looseClothJoint(traits, clip.parts);
  clip.drapedSkirt = skirtDrape(traits);
  clip.lapApron = traits?.lapApron;
  clip.shinDrop = traits?.shinDrop;
}
