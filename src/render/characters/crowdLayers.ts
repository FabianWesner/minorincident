import type { Matrix4 } from 'three';
import type { AnimalPose } from './AnimalMoves';
import type { GaitStyle } from './GaitStyle';
import type { KnuckleMove } from './knuckleArms';

/** Presentation-only pose layers on top of the baked clip (zombie move set, hunch). Body space: +x forward, +z lateral. */
export interface CrowdLayers {
  /** Small local head turn used to keep an in-person speaker's gaze on the courier while the body turns. */
  headYaw?: number;
  /** Elevation of the painted eyes relative to the head joint, in radians. */
  faceElevation?: number;
  /** Forward hunch about the hips (rad) and side roll (rad). */
  lean?: number;
  roll?: number;
  /** Fit a locomotion hunch to this hip-to-head angle (rad), before planting the feet. */
  maxBodyLean?: number;
  /** Flinch 0..1 away from a hit coming along (hitX, hitZ) in body space. */
  flinch?: number;
  hitX?: number;
  hitZ?: number;
  /** Pelvis lunge forward over the planted feet (m, negative coils back). */
  lunge?: number;
  /** Ordinary infected attack phase (0..1): coil, contact strike, then recoil. Render only. */
  attack?: number;
  strikeStep?: boolean;
  strikeContacts?: import('./motion/StrikeContacts').StrikeContacts;
  technique?: import('../../sim/ai/types').InfectedState['strike'];
  /** 0 bite-lunge, 1 two-hand swipe, 2 ground grab, 3 shield shove. */
  attackStyle?: number;
  /** Lurching torso: weight 0..1, rolls and pitches with the gait phase. */
  lurch?: number;
  /** Seconds into the gorilla chest-beat telegraph. */
  chestBeat?: number;
  /** A gorilla's arms are solved from the shoulder to the fists (`knuckleArms.ts`). */
  knuckle?: KnuckleMove;
  /** The Mega's living body: limited shoulders, sprung joints and arms that fall when it lies down. */
  heavyBody?: boolean;
  /** Squat, weight shift and arm carriage of its idle and lope. */
  heavyGait?: number;
  /** Its step size (0 standing .. 1 running) and how far it is into a run. */
  heavyStride?: number;
  heavyRun?: number;
  /** The gait clip it is carried by, and its own version of a signature move with that move's clock (heavySpecial). */
  heavyClip?: string;
  heavyMove?: string;
  heavyAt?: number;
  /** Off the ground in a leap: the shoes follow the body, knees tucked this far (0..1). */
  heavyAir?: number;
  throwPose?: number;
  /** Riot shield arm pulled aside during its short break window. */
  shieldBreak?: number;
  /** How far the blow that took the shield throws the body back, and how deep the knees then catch it (0-1). */
  shieldRecoil?: number;
  shieldLoad?: number;
  /** Animal signature-move pose (AnimalMoves). */
  animal?: AnimalPose;
}

/** One figure's clip, place and layers in this frame: what `CrowdLocomotion.present` draws. */
export interface CrowdPresentation {
  frame: number;
  blend: [number, number];
  clip: string;
  phase: number;
  instance: Matrix4;
  scale: number;
  speed: number;
  time: number;
  near: boolean;
  /** Resolved world travel, including sideways vehicle and crowd pushes. */
  travel?: { x: number; z: number };
  /** Full locomotion cycle when an action uses only a slice of its body clip. */
  contactPhase?: number;
  /** Contact policy for a grounded stance that shares an airborne action's pose atlas. */
  contactClip?: string;
  layers?: CrowdLayers;
  style?: GaitStyle;
  procedural?: boolean;
  cadence?: number;
  holdDistanceM?: number;
}
