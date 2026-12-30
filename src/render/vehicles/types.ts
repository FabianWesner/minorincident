/** Retained vehicle LOD records, paint state, wheel contacts and occupant requests. */
import type { Box3, Group, Object3D, Matrix4, Vector3, Mesh, MeshBasicNodeMaterial, Node, UniformNode } from 'three/webgpu';
import type { ApcDamage } from '../apcDamage';
import type { VehicleFeedbackEvent } from '../vfx/VehicleFeedback';
import type { AssetQuality } from '../../assets/types';
import type { SimWorld } from '../../sim/root/SimWorld';
export type GroundHeight = ((x: number, z: number) => number | null) | null;
export type Car = NonNullable<SimWorld['systems']['vehicles']>['cars'] extends Map<number, infer C> ? C : never;
export type Occupancy = { actorId: number; seat: string; driver: boolean };
/** What a car id holds besides its active record. */
export interface CarState {
  /** Built variants by `${lod}:${decay}` (the active record is one of them). */
  variants: Map<string, VehicleRecord>;
  /** The car's own damage/reveal material copies, shared by its retained LODs. */
  paintCopies: Map<import('three').Material, VehicleRecord['paint'][number]>;
  /** `on`: 0 off, 1 bounded hull disc. A vehicle never opens its roof over riders: riders stay under the closed roof. */
  reveal?: { on: UniformNode<'float', number>; mask: Node };
  /** The last feedback event, replayed onto a variant built later. */
  feedback?: VehicleFeedbackEvent;
}
export interface VehicleRecord {
  bounds: Box3;
  apc?: ApcDamage;
  doorHeldAt: number;
  decay?: string;
  lod: AssetQuality;
  parent: Group;
  model: Object3D;
  wheels: {
    rim?: Object3D;
    node: Object3D;
    /** Index of the physics wheel this pivot follows. */
    physics: number;
    y: number;
    steer: number;
    spin: number;
    contacts: Vector3[];
    contactPose: Matrix4;
    contactOffset: number;
    contactGround: GroundHeight;
  }[];
  brake: MeshBasicNodeMaterial;
  sirens: MeshBasicNodeMaterial[];
  smoke: Group;
  fire: Mesh;
  door: Mesh;
  paint: (import('three').Material & { bloodCoverage: { value: number } })[];
  blood: number;
  charred: boolean;
  feel: { tick: number; speed: number; accel: number; roll: number; pitch: number; restRoll: number; restPitch: number };
}
