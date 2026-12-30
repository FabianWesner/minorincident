import { cupRadius, cupSocket, cupSide, rimHeight } from '../characters/motion/coffee';
import { WaterFlow } from './WaterFlow';
import type { Transform } from '../../sim/world/types';
import { carton } from '../actions/carriedProps';
import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  Color,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshLambertNodeMaterial,
  Vector3,
  type BufferGeometry,
  type NodeMaterial,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute } from 'three/tsl';
import type { AssetRegistry } from '../assets/registry';
import { longGunHolds } from '../characters/GunAim';
import type { Materials } from '../Materials';
import { crowdWeaponAssets, crowdWeaponGeometry, isCrowdGun, type CrowdGun } from './crowdWeapons';
import type { CivilianProp } from '../../sim/npc/types';
import { staticInstanceAttributes } from '../StaticInstanceAttributes';
import { EntityCache, fixedEpoch, type EpochClock } from '../EntityCache';
import { viewProbes } from '../../presentation/ViewQa';
import type { Clip } from './civilian/shared';

/** An authored talking animation and a weighted world-space gaze direction. */
export interface TalkGesture {
  readonly clip: Clip;
  readonly yaw: number;
  readonly weight: number;
}
/** An authored clip and its start tick that remain visible during a spoken line. */
export interface SpokenStoryClip {
  readonly clip: Clip;
  readonly start: number;
}
/** A rendered actor pose and travel distance, with the path that must remain clear. */
export interface StagedActorMotion {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly speed: number;
  readonly distance: number;
  readonly clearance: { readonly x: number; readonly z: number };
  readonly radius: number;
}

/** `feet`: the heading from the pillow to the foot of the bed. The crowd's sleeper lies on his side, across his own heading. */
export type StagedPose = Transform & { waveAt?: number; feet?: number; bracedWrists?: { L: Vector3; R: Vector3; weight?: number } };

const caneHandle = new Vector3(0.035, -0.045, 0.025);
/** Small shared rigid accessories follow the same baked hand matrix as the GPU civilian. */
export class RoutineProps extends Group {
  benchTime = 0;
  /** Per-actor prop choices submitted by a level view. */
  preferred: ReadonlyMap<number, CivilianProp> = new Map();
  conversationObstacles: ReadonlyMap<number, readonly { x: number; z: number }[]> = new Map();
  talkGestures: ReadonlyMap<number, TalkGesture> = new Map();
  stagedMotions: ReadonlyMap<number, StagedActorMotion> = new Map();
  stagedPoses: ReadonlyMap<number, StagedPose> = new Map();
  idleClips: ReadonlyMap<number, Clip> = new Map();
  conversationParticipants: ReadonlySet<number> = new Set();
  conversationStarts: ReadonlyMap<number, readonly { x: number; z: number }[]> = new Map();
  spokenStoryClips: ReadonlyMap<number, SpokenStoryClip> = new Map();
  readonly contacts: { entity: number; prop: CivilianProp; hand: Float32Array; geometry: BufferGeometry; matrix: Matrix4 }[] = [];
  /** Authored barrel endpoints in prop-local metres (+Z). */
  readonly guns: { entity: number; geometry: BufferGeometry; matrix: Matrix4 }[] = [];
  readonly muzzles = new EntityCache<Vector3>(() => this.epochs());
  /** World position of a tilted watering can's spout while its holder pours (kept between frames; removed when the pour ends). */
  readonly spouts = new EntityCache<Vector3>(() => this.epochs());
  private readonly pours = new WaterFlow(128);
  private readonly flower = new Vector3();
  readonly aiming = new EntityCache<{ until: number; direction: { x: number; y?: number; z: number } }>(() => this.epochs());
  private readonly weaponMuzzles = new Map<CrowdGun, Vector3>();
  private readonly meshes = new Map<CivilianProp | 'hmg', InstancedMesh>();
  /** Authored geometry per prop: a grown batch re-derives its placement geometry from it. */
  private readonly sources = new Map<CivilianProp | 'hmg', BufferGeometry>();
  /** One vertex-colour material for every prop and weapon. Per-draw placement attributes
   * (StaticInstanceAttributes) let all batches share one node build per pass instead of one per prop. */
  private readonly material: NodeMaterial;
  private readonly caneGrips = new WeakMap<Float32Array, Vector3>();
  private readonly gripMatrix = new Matrix4();
  private readonly droppedMatrix = new Matrix4();
  private readonly droppedTilt = new Matrix4().makeRotationZ(-Math.PI / 2);
  private readonly droppedBounds = new Box3();
  private readonly point = new Vector3();
  private readonly contactPool: RoutineProps['contacts'] = [];
  private readonly gunPool: (RoutineProps['guns'][number] & { muzzle: Vector3 })[] = [];
  constructor(
    shading?: Materials,
    private readonly epochs: EpochClock = fixedEpoch,
  ) {
    super();
    this.name = 'morning-props';
    this.add(this.pours);
    this.material = shading?.shaded(attribute('color', 'vec3')) ?? new MeshLambertNodeMaterial({ vertexColors: true });
    this.material.userData.batchFeatures = 'routine-props';
    const part = (geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0) => {
      geometry.translate(x, y, z);
      const rgb = new Color(color),
        count = geometry.getAttribute('position').count;
      const values = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) values.set(rgb.toArray(), i * 3);
      geometry.setAttribute('color', new BufferAttribute(values, 3));
      return geometry;
    };
    const bar = (length: number, x: number, y: number, z: number, color: string) =>
      part(new CylinderGeometry(0.01, 0.01, length, 8).rotateX(Math.PI / 2), color, x, y, z);
    const shapes: Record<CivilianProp, BufferGeometry[]> = {
      coffee: [
        part(new CylinderGeometry(0.042, 0.034, 0.13, 16), '#f5e6c7', 0, 0),
        part(new CylinderGeometry(0.04, 0.04, 0.006, 16), '#563c2c', 0, rimHeight - 0.0025),
        part(new CylinderGeometry(0.042, 0.041, 0.014, 16), '#16616a', 0, 0.043),
        part(new CylinderGeometry(cupRadius, 0.043, 0.009, 16), '#f2a94c', 0, rimHeight - 0.0045),
        part(new CylinderGeometry(0.036, 0.035, 0.012, 16), '#176268', 0, -0.06),
      ],
      bag: [
        part(new BoxGeometry(0.26, 0.34, 0.18), '#ba8c53', 0.035, -0.32),
        bar(0.16, 0.035, -0.045, 0, '#6e5537'),
        ...[-0.08, 0.08].map(z => part(new CylinderGeometry(0.01, 0.01, 0.11, 8), '#6e5537', 0.035, -0.1, z)),
        part(new CylinderGeometry(0.028, 0.035, 0.23, 8), '#76a14e', 0.1, -0.21),
      ],
      phone: [
        part(new BoxGeometry(0.018, 0.12, 0.065), '#292537', 0.079, -0.03),
        part(new BoxGeometry(0.004, 0.085, 0.05), '#75b8cf', 0.09, -0.022),
      ],
      cane: [
        part(new CylinderGeometry(0.018, 0.021, 0.73, 8), '#71513e', 0.035, -0.415, 0.105),
        bar(0.16, caneHandle.x, caneHandle.y, caneHandle.z, '#493d34'),
        part(new CylinderGeometry(0.027, 0.027, 0.035, 8), '#292537', 0.035, -0.795, 0.105),
      ],
      parcel: [carton()],
      // E22 weapons (code art, held at the right hand): long guns point along the forearm's forward axis, bats and pipes hang along the hand.
      rifle: [],
      pistol: [],
      shotgun: [],
      'hunting-rifle': [],
      pipe: [part(new CylinderGeometry(0.028, 0.028, 0.85, 8), '#79808a', 0, -0.3)],
      bat: [
        part(new CylinderGeometry(0.045, 0.025, 0.85, 10), '#b98a55', 0, -0.32),
        part(new CylinderGeometry(0.03, 0.03, 0.08, 8), '#493d34', 0, 0.12),
      ],
      crowbar: [
        part(new CylinderGeometry(0.022, 0.022, 0.7, 8), '#5b5f66', 0, -0.25),
        part(new BoxGeometry(0.06, 0.06, 0.16), '#5b5f66', 0, -0.62, 0.06),
      ],
      'watering-can': [
        part(new CylinderGeometry(0.13, 0.13, 0.22, 12), '#68a093', 0.035, -0.29),
        bar(0.18, 0.035, -0.045, 0, '#426b60'),
        ...[-0.09, 0.09].map(z => part(new CylinderGeometry(0.01, 0.01, 0.14, 8), '#426b60', 0.035, -0.11, z)),
        part(new CylinderGeometry(0.033, 0.045, 0.3, 8).rotateZ(-0.85), '#68a093', 0.225, -0.22),
        part(new CylinderGeometry(0.065, 0.025, 0.05, 10).rotateZ(-0.85), '#bec9ba', 0.335, -0.13),
      ],
    };
    for (const [name, parts] of Object.entries(shapes)) {
      if (!parts.length) continue;
      const geometry = mergeGeometries(parts)!;
      parts.forEach(p => p.dispose());
      geometry.computeBoundingBox();
      this.batch(name as CivilianProp, geometry, 128);
    }
  }
  private batch(prop: CivilianProp | 'hmg', geometry: BufferGeometry, capacity: number, name?: string): InstancedMesh {
    const mesh = new InstancedMesh(geometry, this.material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    if (name) mesh.name = name;
    // White identity tint: the shared placement layout carries a colour attribute.
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    staticInstanceAttributes(mesh);
    this.sources.set(prop, geometry);
    this.meshes.set(prop, mesh);
    this.add(mesh);
    return mesh;
  }
  /** Shared registry and one owned vertex-colour batch per authored weapon. */
  async init(registry: Pick<AssetRegistry, 'loadAsset'>): Promise<void> {
    const entries = Object.entries(crowdWeaponAssets);
    const roots = await Promise.all(entries.map(([, id]) => registry.loadAsset(id, 'lod1')));
    for (const [index, [prop, id]] of entries.entries()) {
      const root = roots[index];
      const { geometry, muzzle } = crowdWeaponGeometry(root, longGunHolds[id]?.scale ?? 0.8);
      this.batch(prop as CrowdGun, geometry, 128, id);
      this.weaponMuzzles.set(prop as CrowdGun, muzzle);
    }
  }
  /** Drawn counts per batch. A shot's muzzle solve (CivilianCrowd.shotMuzzle) places the shooter's gun outside the frame's
   * begin()..finish(); restoring the counts keeps that solve from drawing (l4-weapon-litter: guns piled up at every shot). */
  counts(): Map<CivilianProp | 'hmg', number> {
    return new Map([...this.meshes].map(([prop, mesh]) => [prop, mesh.count]));
  }
  restore(counts: Map<CivilianProp | 'hmg', number>): void {
    for (const [prop, mesh] of this.meshes) mesh.count = Math.min(mesh.count, counts.get(prop) ?? 0);
  }
  begin(): void {
    this.pours.count = 0;
    this.contacts.length = 0;
    this.guns.length = 0;
    this.muzzles.clear();
    for (const mesh of this.meshes.values()) mesh.count = 0;
  }
  /** Place the handle against the palm. A scanned hand can hang below and
   * outside the wrist pivot, so fingertip reach alone leaves a visible gap. */
  private caneGrip(hand: Float32Array): Vector3 {
    let grip = this.caneGrips.get(hand);
    if (!grip) {
      const bounds = new Box3().setFromArray(hand);
      grip = bounds.getCenter(new Vector3());
      // The grip runs across Z. Keep the shaft outside the fingers.
      grip.x = bounds.max.x;
      grip.sub(caneHandle);
      this.caneGrips.set(hand, grip);
    }
    return grip;
  }
  held(prop: CivilianProp, matrix: Matrix4, entity: number, hand?: Float32Array, reach = 0.07, machineGun = false, groundY?: number): void {
    // Off-duty HMG crews still carry the weapon assignment during their coffee break.
    const key = machineGun && prop === 'rifle' ? 'hmg' : prop;
    // Handles start at x=.025 (.035 centre minus the 1 cm radius).
    // A cane's wider shaft reaches x=.014 beside the lower fingers; fit that
    // surface too, including while its length is adjusted to the floor.
    // Seat that surface against each native hand's fingertips, as the phone
    // already does, rather than cutting a fixed handle through wider palms.
    const handled = prop === 'bag' || prop === 'cane' || prop === 'watering-can' || prop === 'parcel';
    if (prop === 'coffee') this.gripMatrix.makeTranslation(...cupSocket[cupSide(entity)]);
    else if (prop === 'cane' && hand?.length) this.gripMatrix.makeTranslation(this.caneGrip(hand));
    else this.gripMatrix.makeTranslation(prop === 'phone' ? reach - 0.07 : handled ? reach - (prop === 'cane' ? 0.014 : 0.025) : 0, 0, 0);
    this.gripMatrix.premultiply(matrix);
    if (prop === 'cane' && groundY !== undefined) {
      const bottom = this.meshes.get('cane')!.geometry.boundingBox!.min.y,
        m = this.gripMatrix.elements;
      // Keep the grip at the hand while the shaft meets the holder's floor,
      // including the inherited rig scale and raised pavements.
      if (bottom < 0 && m[5] > 0 && m[13] > groundY) {
        const scale = (m[13] - groundY) / (-bottom * m[5]);
        for (const axis of [4, 5, 6]) m[axis] *= scale;
      }
    }
    this.place(key, this.gripMatrix);
    const muzzle = isCrowdGun(key) ? this.weaponMuzzles.get(key) : undefined;
    if (muzzle) {
      const gun = (this.gunPool[this.guns.length] ??= {
        entity,
        geometry: this.meshes.get(key)!.geometry,
        matrix: new Matrix4(),
        muzzle: new Vector3(),
      });
      gun.entity = entity;
      gun.geometry = this.meshes.get(key)!.geometry;
      gun.matrix.copy(this.gripMatrix);
      gun.muzzle.copy(muzzle).applyMatrix4(this.gripMatrix);
      this.muzzles.set(entity, gun.muzzle);
      this.guns.push(gun);
    }
    if (hand && viewProbes.routineHands) {
      const contact = (this.contactPool[this.contacts.length] ??= {
        entity,
        prop,
        hand: new Float32Array(hand.length),
        geometry: this.meshes.get(key)!.geometry,
        matrix: new Matrix4(),
      });
      if (contact.hand.length !== hand.length) contact.hand = new Float32Array(hand.length);
      for (let i = 0; i < hand.length; i += 3) this.point.fromArray(hand, i).applyMatrix4(matrix).toArray(contact.hand, i);
      contact.entity = entity;
      contact.prop = prop;
      contact.geometry = this.meshes.get(key)!.geometry;
      contact.matrix.copy(this.gripMatrix);
      this.contacts.push(contact);
    }
  }
  place(prop: CivilianProp | 'hmg', matrix: Matrix4): void {
    let mesh = this.meshes.get(prop)!;
    if (mesh.count === mesh.instanceMatrix.count) {
      this.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
      const grown = this.batch(prop, this.sources.get(prop)!, mesh.count * 2, mesh.name || undefined);
      grown.instanceMatrix.array.set(mesh.instanceMatrix.array);
      grown.count = mesh.count;
      mesh = grown;
    }
    if (prop === 'parcel') viewProbes.figures?.exchange(matrix);
    mesh.setMatrixAt(mesh.count++, matrix);
  }
  dropped(prop: CivilianProp, at: { x: number; y: number; z: number; yaw: number }): void {
    const mesh = this.meshes.get(prop)!,
      pose = this.droppedMatrix.makeRotationY(at.yaw).multiply(this.droppedTilt);
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const floor = this.droppedBounds.copy(mesh.geometry.boundingBox!).applyMatrix4(pose).min.y;
    pose.setPosition(at.x, at.y - floor + 0.015, at.z);
    this.place(prop, pose);
  }
  /** Called immediately after placing the can, so the tip includes the native palm offset. */
  pour(id: number, facing: { x: number; z: number }, actor: Transform, time: number, can = this.gripMatrix) {
    const tip = this.spouts.get(id) ?? new Vector3();
    tip.set(0.354, -0.114, 0).applyMatrix4(can);
    this.spouts.set(id, tip);
    // The routine faces the nearest edge of the planter. Carry the pour past its lip.
    this.flower.set(facing.x + 0.22 * Math.cos(actor.yaw), actor.y - 0.7 + 0.37, facing.z - 0.22 * Math.sin(actor.yaw));
    this.pours.arc(tip, this.flower, time, 0.032, 0.055);
  }
  finish(): void {
    this.pours.finish();
    for (const mesh of this.meshes.values()) if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    this.pours.dispose();
    for (const mesh of this.meshes.values()) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    for (const geometry of this.sources.values()) geometry.dispose();
    this.material.dispose();
    this.clear();
  }
}
