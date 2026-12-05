/** Scene Lab actor plans, pose samples and asset lookup shared by fixture controls and probes. */
import type { LabState } from './LabState';
import manifest from '../../assets/manifest.json' with { type: 'json' };
import type { AssetDef } from '../../assets/types';
import type { Game } from '../../game/Game';
import type { Point } from '../../content/districts/types';

import { type ActorSpec } from './spec';
import { type Bone, type BoneHit, type TriangleSet } from './geometry';
import { type FootSample, type MotionFrame } from './motion';

export const assets = new Map((manifest as AssetDef[]).map(a => [a.id, a]));
export const rad = (deg: number) => (deg * Math.PI) / 180;
export type Plan =
  | { type: 'path'; points: Point[]; index: number; run: boolean; loop: boolean }
  | { type: 'moveTo'; point: Point; run: boolean }
  | { type: 'turn'; yaw: number }
  | { type: 'autoAim'; move: Point; at: number; until: number; side: 'LEFT' | 'RIGHT' }
  | { type: 'attack'; target: string; until: number; side: 'LEFT' | 'RIGHT'; move?: Point; aiming?: boolean; strafe?: boolean }
  | { type: 'mount'; bike: string; at: number }
  | { type: 'click'; entity: number; at: number }
  | { type: 'drive'; throttle: number; steer: number; until: number }
  | { type: 'interact' }
  | { type: 'gun'; at: Point | string | null; until: number };
export interface LabActor {
  distanceM?: number;
  lastAt?: { x: number; z: number };
  maxX?: number;
  id: string;
  kind: ActorSpec['kind'];
  entity: number;
  spec: ActorSpec;
  plan: Plan | null;
  track: MotionFrame[];
  lod: Record<string, number>;
  drawn: number;
  /** Frames the living actor was inside the camera frustum, and how many of those it was not drawn. */ inView: number;
  missed: number;
  sole?: number;
  /** First drawn frame and sim position; for `emerge` residents also how far past the door threshold (m, + = outside). */
  first?: { frame: number; at: [number, number]; outM?: number };
  /** Frames drawn with the far LOD (lod2) within `closeLodM` of the camera. */
  farClose: number;
  /** Spawned by `emerge` (a resident coming out of a building door). */
  emerge?: boolean;
}
/** Camera distance (m) inside which a crowd figure must not draw its far LOD. */
export const closeLodM = 14;
export interface Hit extends BoneHit {
  actor: string;
  frame: number;
  count: number;
}
export const toPoint = (p: Point | number[]) => (Array.isArray(p) ? { x: p[0], z: p[1] } : p);

/**
 * Scene Lab runtime (window.__SCENE__): builds an isolated scene with the real Game (composition, renderer, materials,
 * LOD, crowd, NPC/infected AI, physics) and steps it with a fixed 60 Hz tick while recording QA metrics.
 * Driven by tools/scenelab (CLI runner and MCP server); see docs/tools/scene-lab.md.
 */
export type LabProbes = ReturnType<Game['view']['labControls']>['staging'];
export type CrowdFigure = ReturnType<ReturnType<Game['view']['diagnostics']>['figures']>[number];
export type VehicleMotion = LabState['vehicleMotion'] extends Map<string, infer M> ? M : never;
/** Per-frame accumulators the actor samplers share. */
export interface SampleFrame {
  probes: LabProbes;
  figures: Map<number, CrowdFigure>;
  submittedFigures: CrowdFigure[];
  sim: Record<string, number>;
  drawn: Record<string, number>;
  clip: false | TriangleSet[] | null;
  torsos: { id: string; bones: Bone[] }[];
  attackerArms: { id: string; bones: Bone[] }[];
  dogBodies: Bone[][];
  courierBody?: Bone[];
  courierTorso?: Bone[];
}

export interface ActorPose {
  feet: FootSample[];
  joints: Record<string, number[]> | null;
  forward: number[];
  lod: string;
  visible: boolean;
  clipName?: string;
  label?: string;
  soleLowestY?: number;
}
