/** Blast event types, pool limits, shared geometry construction and effect constants. */
import {
  BoxGeometry,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Node,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import type { GameEvent } from '../../../sim/world/types';
import { seeThrough, seeThroughHole } from '../../SeeThrough';
import { FxPool } from '../FxPool';
import type { LightField } from '../../LightField';
import { type AccentFire } from '../../NightAccents';

export type Blast = Extract<GameEvent, { type: 'explosion' }>;
export interface Column {
  visible?: boolean;
  /** Moving source (floor APC): extra puffs per metre driven, short-lived low trail puffs. */ trail?: number;
  /** Blast plume: buoyant, front-loaded, dense dark column. */ plume?: boolean;
  street?: boolean;
  lawn?: boolean;
  crop?: boolean;
  ground?: number;
  born: number;
  x: number;
  z: number;
  until: number;
  rate: number;
  size: number;
  heat: number;
  acc: number;
  shade: number;
  cloud: number;
  light?: { remove(): void; move?(x: number, z: number): void } | null;
  /** A level's moving fire (`Blasts.movingFire`): kept by the 4 Hz source sync, posed by its owner every frame. */ moving?: boolean;
  /** Render-only accent fire (night accents): no entity behind it. */ ambient?: AccentFire;
}
export interface Glow {
  ground?: number;
  x: number;
  z: number;
  radius: number;
  color: number;
  intensity: number;
  born: number;
  life: number;
}
/** E25 light-field pool (LightField.addTransient): intensity on the §6 0..10 scale; ttl seconds (Infinity until removed). */
export type BlastLight = (
  x: number,
  z: number,
  hex: string,
  intensity: number,
  radius: number,
  ttl: number,
  flicker: boolean,
) => { remove(): void; move?(x: number, z: number): void } | null;
export interface BlastHost {
  camera?(): Camera;
  particles: FxPool;
  shake(strength: number): void;
  roll?(strength: number): void;
  focus?(): { x: number; z: number };
  light?: BlastLight;
  field?: LightField;
  ambient?: Node<'float'>;
  sunDirection?(): { x: number; y: number; z: number };
}

/** A level's ambient emitter into the shared smoke puff pool (`Blasts.addPuffSource`). */
export type PuffSource = (now: number) => void;
export const PUFFS = 400,
  PUFFS_LOW = 120,
  FIREBALLS = 192,
  FIREBALLS_LOW = 96,
  DEBRIS = 256,
  FLAMES = 128,
  JET_FLAMES = 32,
  JET_FLAMES_LOW = 24,
  GLOWS = 40,
  PARTS = 12;
export const wind = { x: 0.55, z: 0.25 };
/** Smoke grenade clouds and small debris fires (size < 1, a lick of flame) cast no long moon/sun shadow strip. */
export const castsColumnShadow = (c: { cloud?: number; size: number }): boolean => !c.cloud && c.size >= 1;
export const identity = new Matrix4();
export const up = new Vector3(0, 1, 0);
/** Drop the expired tail without moving a single live particle. Interior holes
 * must keep their slot until reuse, including delayed emissions. */
export function trimExpired(mesh: InstancedMesh, expiry: Float64Array, now: number) {
  while (mesh.count && expiry[mesh.count - 1] <= now) mesh.count--;
  mesh.visible = mesh.count > 0;
}

export function instanced(
  geometry: BufferGeometry,
  material: MeshBasicNodeMaterial | MeshLambertNodeMaterial,
  cap: number,
  attributes: Record<string, number>,
): { mesh: InstancedMesh; attrs: Record<string, InstancedBufferAttribute> } {
  const attrs: Record<string, InstancedBufferAttribute> = {};
  for (const [name, size] of Object.entries(attributes)) {
    attrs[name] = new InstancedBufferAttribute(new Float32Array(cap * size), size).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, attrs[name]);
  }
  const mesh = new InstancedMesh(geometry, material, cap);
  mesh.frustumCulled = false;
  mesh.visible = false;
  for (let i = 0; i < cap; i++) mesh.setMatrixAt(i, identity);
  return { mesh, attrs };
}
export const blastHole = () => seeThroughHole(1.9, seeThrough.solidRadius, 0.47);
export function panelMesh(): InstancedMesh {
  const panel = new RoundedBoxGeometry(0.96, 0.96, 0.86, 1, 0.065);
  const ribs = [-0.3, 0.3].map(y => new BoxGeometry(0.78, 0.055, 0.1).translate(0, y, 0.45).toNonIndexed());
  const panelGeometry = mergeGeometries([panel, ...ribs], true)!;
  panel.dispose();
  for (const rib of ribs) rib.dispose();
  const parts = new InstancedMesh(
    panelGeometry,
    [
      new MeshLambertNodeMaterial({ color: 0x9a8074 }),
      new MeshLambertNodeMaterial({ color: 0xb6bcc2 }),
      new MeshLambertNodeMaterial({ color: 0xb6bcc2 }),
    ],
    PARTS,
  );
  // Opaque scenery must not hide the first fragment draw from Metal's lazy
  // pipeline specialization. Exercise every panel/rib material during loading.
  parts.userData.preRenderSolo = true;
  parts.count = 0;
  parts.frustumCulled = false;
  parts.castShadow = true;
  return parts;
}
