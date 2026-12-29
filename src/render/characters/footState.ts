/** What the footwork solver (CourierGroundContacts) keeps per foot and per frame, and the triangle of thigh and shin it solves with. */
import type { Vector3 } from 'three';
import type { GaitStyle } from './GaitStyle';
import type { LimbIK } from './LimbIK';

export interface Swing {
  from: Vector3;
  fromYaw: number;
  fromPitch: number;
  offset: Vector3;
  start: number;
  duration: number;
  gait: boolean;
  u: number;
  knee0: number;
  dip: number;
  land: Vector3 | undefined;
  releaseP: number;
  landingHeight?: number;
  /** Height a crowd shoe has risen to; caps the lift per frame. */
  lifted?: number;
  landYaw?: number;
  last?: Vector3;
  approach?: { from: Vector3; v: Vector3; to: Vector3; u0: number; T: number };
}
export interface Foot {
  ik: LimbIK;
  a: number;
  b: number;
  rest: Vector3;
  side: number;
  /** Rest height of this ankle over the left one, for rigs whose ankles differ. */
  rise: number;
  target: Vector3;
  yaw: number;
  pitch: number;
  locked: boolean;
  fresh: boolean;
  planted: Vector3;
  plantYaw: number;
  phase: number;
  swing: Swing | undefined;
  hold?: boolean;
}
/** Per-frame inputs and derived gait values shared by the update steps (one reused object per solver). */
export interface FrameState {
  phase: number;
  stride: number;
  run: number;
  weight: number;
  speed: number;
  dt: number;
  style: GaitStyle | undefined;
  s: number;
  ground: number;
  heading: number;
  yawRate: number;
  moving: boolean;
  stopped: boolean;
  stance: number;
  reach: number;
  heelOff: number;
  heelStrike: number;
  strikeWindow: number;
  toe: number;
  heel: number;
  soleDepth: number;
  /** Pelvis target and bounds (settlePelvis). */
  height: number;
  minimumHeight: number;
  /** How low the bent knees of a standing figure may let the pelvis sink: it jumps up when a foot is set down. */
  kneeHeight: number;
  maximumHeight: number;
}
export function legLength(c: FrameState, foot: Foot, knee: number): number {
  return Math.sqrt(foot.a ** 2 + foot.b ** 2 + 2 * foot.a * foot.b * Math.cos(knee)) * c.s;
}
/** Knee flexion for a hip-to-ankle distance (world). */
export function kneeOf(c: FrameState, foot: Foot, distance: number): number {
  const d = Math.min(distance / c.s, foot.a + foot.b);
  return Math.PI - Math.acos(Math.max(-1, Math.min(1, (foot.a ** 2 + foot.b ** 2 - d * d) / (2 * foot.a * foot.b))));
}
