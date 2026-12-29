/** Civilian clip choices, routine constants and per-person presentation sample types. */
import { residentAppearance, residentBody } from '../../crowdModels';
import { infectedDefinitions } from '../../../data/infected';
import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { coreCivilianModels } from '../../../data/npcs';
import { civilianClips } from '../../characters/bakeInfected';
import type { EntitySnapshot } from '../../../sim/world/types';
import { type PreparedCivilian } from '../prepareCivilianGeometry';
import { assetView } from '../../../assets/viewTraits';
import { viewProbes } from '../../../presentation/ViewQa';
import type { CivilianPose } from './batch/CivilianPose';
import type { CivilianRoutine } from './batch/CivilianRoutine';
// A held world pose can span a single jog step. Changes in clip, speed
// and stance are resolved by the locomotion solver.
export const jogStepM = 5 / 60;
export const pistolCarryRotation = new Quaternion()
  .setFromEuler(new Euler(0, 0, -0.8, 'YXZ'))
  .multiply(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(1, 0, 0)));
export const weaponProps = new Set<string>(['rifle', 'pistol', 'shotgun', 'hunting-rifle', 'pipe', 'bat', 'crowbar']);
export const finishedPose = (e: EntitySnapshot) => ({ ...e.transform, y: e.transform.y - 0.7 });
export const preparedCrowds = new Map<string, PreparedCivilian>();
export const preparedCrowdLimit = coreCivilianModels.length * 2;
export function rememberPreparedCrowd(key: string, cached: PreparedCivilian | undefined, baked: PreparedCivilian): void {
  preparedCrowds.delete(key);
  preparedCrowds.set(key, cached || { ...baked, geometry: baked.geometry.clone(), shirtColor: baked.shirtColor?.clone() });
  if (preparedCrowds.size > preparedCrowdLimit) {
    const oldest = preparedCrowds.keys().next().value!;
    preparedCrowds.get(oldest)!.geometry.dispose();
    preparedCrowds.delete(oldest);
  }
}
export const noFigures: readonly EntitySnapshot[] = [];
export type Clip = (typeof civilianClips)[number];
export type ConversationPosition = { x: number; z: number; tick: number; distance: number; speed: number; yaw: number };
/** The model the crowd draws this person with; null when the crowd does not draw them. */
export function crowdModelOf(e: EntitySnapshot): string | null {
  return viewProbes.figures?.draws(e) ? null : lookModelOf(e);
}
/** The model this person looks like, whoever draws them. */
export function lookModelOf(e: EntitySnapshot): string | null {
  const appearance = residentAppearance(e);
  if (e.escort || e.civilian?.enclosureAnimal || e.civilian?.pet || assetView(appearance?.asset)?.roleModel) return null;
  const c = e.civilian;
  // Old checkpoints may still contain an adult skin on a protected child.
  if (c?.adult === false && !c.pet) return 'npc.civilian-kid';
  const look = appearance?.asset ?? c?.model ?? (c ? (assetView(c.variant)?.civilianModel ?? 'npc.civilian-man-a') : null);
  return look && residentBody(e, look);
}
export const loopingStory = new Set<string>([
  'npc-wave-in',
  'npc-glance',
  'npc-bang',
  'npc-plead',
  'npc-press',
  'npc-cower',
  'npc-hug',
  'ff-pry',
  'npc-stand-back',
]);
export const windups = new Map(infectedDefinitions.map(d => [d.id, d.windup]));
export const clipOr = (name: string, fallback: Clip): Clip =>
  (civilianClips as readonly string[]).includes(name) ? (name as Clip) : fallback;
export const tierGait = {
  frail: clipOr('infected-frail', 'infected-run'),
  average: clipOr('infected-lurch', 'infected-run'),
  athletic: clipOr('infected-sprint', 'infected-run'),
} as const;
export const civStartle = clipOr('civ-startle', 'hurt'),
  civFlee = clipOr('civ-flee', 'run'),
  civGrabbed = clipOr('civ-grabbed', 'hurt');
export function infectedClip(state: string, speed: number, tier: 'frail' | 'average' | 'athletic', windup: boolean): Clip {
  if (state === 'dead') return 'death-back';
  // Below 0.1 m/s the body is standing (sim jitter and arrival creep); gait there would read as moon-walking.
  if (state === 'attack' && speed <= 0.1) return windup ? 'windup' : 'swing';
  if (speed > 2.6) return tierGait[tier];
  if (speed > 0.1) return slowGait[tier];
  return state === 'search' ? infectedSearch : infectedIdle;
}
export const slowGait = {
  frail: clipOr('infected-frail', 'shamble'),
  average: clipOr('infected-lurch', 'shamble'),
  athletic: clipOr('infected-lurch', 'shamble'),
} as const;
export const infectedIdle = clipOr('infected-idle', 'idle'),
  infectedSearch = clipOr('infected-search', 'idle');
export const toyEyeModels = new Set([
  'npc.civilian-woman-b',
  'npc.civilian-elderly',
  'npc.civilian-woman-b.aftermath',
  'npc.mr-okafor.aftermath',
  'npc.dale.aftermath',
  'npc.rosa.aftermath',
  'npc.sam.aftermath',
]);
export type CivilianPerson = EntitySnapshot & { civilian: NonNullable<EntitySnapshot['civilian']> };
export type PersonCues = ReturnType<CivilianRoutine['personCues']>;
export type ConversationStart = ReturnType<CivilianRoutine['conversationStart']>;
export type ConversationStep = ReturnType<CivilianRoutine['conversationStep']>;
export type WorkSpot = ReturnType<CivilianRoutine['workSpot']>;
export type PersonActivity = ReturnType<CivilianRoutine['personActivity']>;
export type PersonClip = ReturnType<CivilianRoutine['personClip']>;
export type PersonPhase = ReturnType<CivilianPose['personPhase']>;
export type PersonTransform = ReturnType<CivilianPose['personTransform']>;
export type PersonProp = ReturnType<CivilianPose['personProp']>;
export type PersonLocomotion = ReturnType<CivilianPose['personLocomotion']>;
export type PersonGesture = ReturnType<CivilianPose['personGesture']>;
export type PersonHold = ReturnType<CivilianPose['personHold']>;
