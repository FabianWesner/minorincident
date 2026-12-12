import { Group, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../assets/crowd';
import { GroundContacts } from './GroundContacts';
import { updateWorldTranslation } from './updateWorldTranslation';
import type { CharacterRig } from './rig';
import { cadenceStride, gaitShape, strides } from './clips';
import { PawContacts } from './PawContacts';
import { CourierGroundContacts, type GaitStyle } from './CourierGroundContacts';
import { authoredSoles } from './footSoles';
import { LimbIK } from './LimbIK';
import type { CrowdPosePalette } from './CrowdPosePalette';
import type { AnimalPose } from './AnimalMoves';
import { EntityCache, fixedEpoch, type EpochClock } from '../EntityCache';
import { assetView } from '../../assets/viewTraits';

/** Presentation-only pose layers on top of the baked clip (zombie move set, hunch). Body space: +x forward, +z lateral. */
export interface CrowdLayers {
  /** Small local head turn used to keep an in-person speaker's gaze on the courier while the body turns. */
  headYaw?: number;
  /** Forward hunch about the hips (rad) and side roll (rad). */
  lean?: number;
  roll?: number;
  /** Fit a locomotion hunch to this hip-to-head angle (rad), before planting the feet. */
  maxBodyLean?: number;
  /** Authored hip-to-shoulder pitch for a heavy locomotion silhouette (rad). */
  bodyLean?: number;
  /** Flinch 0..1 away from a hit coming along (hitX, hitZ) in body space. */
  flinch?: number;
  hitX?: number;
  hitZ?: number;
  /** Pelvis lunge forward over the planted feet (m, negative coils back). */
  lunge?: number;
  /** Ordinary infected attack phase (0..1): coil, contact strike, then recoil. Render only. */
  attack?: number;
  /** 0 bite-lunge, 1 two-hand swipe, 2 ground grab, 3 shield shove. */
  attackStyle?: number;
  /** Lurching torso: weight 0..1, rolls and pitches with the gait phase. */
  lurch?: number;
  /** Seconds into the gorilla chest-beat telegraph. */
  chestBeat?: number;
  /** Low, wide arm carriage for the Mega Alpha's heavy lope. */
  heavyGait?: number;
  trunkSwipe?: number;
  throwPose?: number;
  /** Riot shield arm pulled aside during its short break window. */
  shieldBreak?: number;
  /** Animal signature-move pose (AnimalMoves). */
  animal?: AnimalPose;
}
/** Clips that stand on their feet: footwork locks the feet and turns become steps. */
const standingClips = new Set([
  'idle',
  'infected-idle',
  'infected-search',
  'npc-look-around',
  'npc-gesture',
  'npc-water',
  'npc-wave',
  'npc-glance',
  'npc-give',
  'npc-sign',
  'npc-wave-in',
  'npc-bang',
  'npc-plead',
  'npc-press',
  'npc-hug',
  'ff-pry',
  'npc-stand-back',
  'shoot',
  'civ-startle',
  'windup',
  'swing',
  'hurt',
  'stagger-left',
  'stagger-right',
  'alpha-strike',
  'alpha-roar',
  'alpha-slam',
  'alpha-heave',
]);
/** Crowd gait styles: stance (cycle fraction), run blend, knee scale. Shorter stance at speed keeps chibi legs within reach. */
const gaitStyles: Record<string, { stance: number; run: number; knee?: number }> = {
  crawl: { stance: 0.3, run: 0.25, knee: 0.65 },
  walk: { stance: 0.55, run: 0 },
  'npc-walk': { stance: 0.55, run: 0 },
  'npc-walk-relaxed': { stance: 0.56, run: 0, knee: 0.9 },
  'npc-carry': { stance: 0.56, run: 0, knee: 0.9 },
  'npc-cane': { stance: 0.6, run: 0, knee: 0.8 },
  shamble: { stance: 0.6, run: 0, knee: 0.8 },
  'infected-frail': { stance: 0.5, run: 0.35, knee: 0.85 },
  'infected-lurch': { stance: 0.3, run: 0.85 },
  'infected-sprint': { stance: 0.26, run: 1, knee: 1.1 },
  run: { stance: 0.3, run: 1 },
  'infected-run': { stance: 0.3, run: 1 },
  'civ-flee': { stance: 0.3, run: 1 },
};
const correctedJoints = new Set(['hip', 'torso', 'head', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR']);
const Z = new Vector3(0, 0, 1),
  X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0);
export interface Footwork {
  contacts: CourierGroundContacts;
  owner: CrowdLocomotion;
  time: number;
  weight: number;
  active: number;
  run: number;
  stance: number;
}
/** Per-figure footwork shared by every LOD batch of one crowd, with a per-frame budget of fully solved figures. */
export class CrowdFootwork {
  readonly states = new EntityCache<Footwork>(() => this.epochs());
  readonly animalContacts = new EntityCache<{ contacts: PawContacts; owner: CrowdLocomotion; time: number }>(() => this.epochs());
  readonly far = new EntityCache<{ contacts: GroundContacts; owner: CrowdLocomotion; time: number }>(() => this.epochs());
  private frame = 0;
  private admitted = 0;
  get frameId(): number {
    return this.frame;
  }
  /** Figures solved this frame (tests and perf probes). */
  count = 0;
  constructor(
    public cap = 64,
    readonly epochs: EpochClock = fixedEpoch,
  ) {}
  begin(time: number): void {
    this.frame++;
    this.admitted = 0;
    this.count = 0;
    this.prune(time);
  }
  /** Figures already stepping keep their slot; newcomers enter while the budget allows. */
  admit(id: number): boolean {
    const state = this.states.get(id),
      held = !!state && state.active >= this.frame - 1 && state.weight > 0;
    if (this.admitted >= (held ? this.cap * 1.5 : this.cap)) return false;
    this.admitted++;
    return true;
  }
  mark(state: Footwork): void {
    state.active = this.frame;
    this.count++;
  }
  /** Drop figures that have not been drawn for a while (removed, culled, LOD-switched away). */
  private prune(time: number): void {
    if (this.frame % 120 !== 0) return;
    for (const [id, s] of this.states) if (time - s.time > 2 || time < s.time) this.states.delete(id);
    for (const [id, s] of this.far) if (time - s.time > 2 || time < s.time) this.far.delete(id);
    for (const [id, s] of this.animalContacts) if (time - s.time > 2 || time < s.time) this.animalContacts.delete(id);
  }
}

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
/** One small off-scene skeleton per batch; figures retain only their contact
 * state. The scene still contains instanced meshes, never per-person actors. */
export class CrowdLocomotion {
  /** Borrowed scratch input, reused by sequential figure submissions to avoid per-frame option allocations. */
  readonly presentation: CrowdPresentation = {
    frame: 0,
    blend: [0, 1],
    clip: '',
    phase: 0,
    instance: new Matrix4(),
    scale: 1,
    speed: 0,
    time: 0,
    near: false,
  };

  private readonly frame = new Group();
  private readonly nodes: Object3D[];
  private readonly parents: number[];
  private readonly restParents: Matrix4[];
  private readonly world: Matrix4[];
  private readonly parentInverses = new Map<number, Matrix4>();
  private readonly inverse = new Matrix4();
  private readonly scale = new Vector3();
  private readonly point = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly rig: CharacterRig;
  private readonly soleLegs: LimbIK[] = [];
  private readonly contacts = new EntityCache<GroundContacts>(() => this.footwork.epochs());
  private readonly heldPoses = new EntityCache<{ clip: string; frame: number; instance: Matrix4; time: number; seen: number }>(() =>
    this.footwork.epochs(),
  );
  private prunedAt = -1;
  private readonly paws = new EntityCache<PawContacts>(() => this.footwork.epochs());
  private readonly animal: boolean;
  private readonly animalSkin: boolean;
  private readonly openWingRest: boolean;
  private readonly fourLegs: boolean;
  private readonly groundedAnimal: boolean;
  private readonly preserveAnimalJoints: boolean;
  private readonly rest: { position: Vector3; quaternion: import('three').Quaternion; scale: Vector3 }[];
  readonly reach: number;
  /** Rest ankle height in foot-local units (sole contact offset for probes). */
  readonly sole: number;
  private readonly solePoints?: Vector3[][];
  /** An authored sole box that does not span its own ankle (the shared Alpha body's right foot reaches 0.3-1.05 m
   * ahead of it) has no toe edge the heel-to-toe roll can pivot on: rolled about the generic toe, its far edge sank
   * up to 40 cm and `ground` lifted the whole figure off its plants. Such soles plant flat, like the Mega's. */
  private readonly flatSoles: boolean;
  private readonly pawSoles: { node: Object3D; points: Vector3[] }[];
  constructor(
    private readonly model: Object3D,
    clip: CrowdClip,
    readonly footwork = new CrowdFootwork(),
  ) {
    this.openWingRest = model.getObjectByName('root')?.userData.openWingRest === true;
    this.fourLegs = !!model.getObjectByName('legFL');
    this.animalSkin =
      model.getObjectByName('root')?.userData.crowdQuadruped === true || !!model.getObjectByName('root')?.userData.animalSoles;
    this.animal = this.fourLegs || this.animalSkin;
    this.groundedAnimal =
      this.animal &&
      (model.getObjectByName('root')?.userData.groundedAnimal === true || !!model.getObjectByName('root')?.userData.animalSoles);
    this.preserveAnimalJoints =
      model.getObjectByName('root')?.userData.ss_preserveAnimalJoints === true && !model.getObjectByName('root')?.userData.animalSoles;
    model.updateMatrixWorld(true);
    this.solePoints = authoredSoles(model);
    this.flatSoles = !!this.solePoints?.some(points => points.every(p => p.x > 0) || points.every(p => p.x < 0));
    const originals = clip.parts.map(name => model.getObjectByName(name)!);
    this.nodes = originals.map(node => {
      const copy = new Object3D();
      copy.name = node.name;
      // These private pose bones only use quaternions. Euler synchronization would convert every bone again.
      copy.quaternion._onChange(() => {});
      // Rigid decorations only inherit their atlas matrix; contacts/layers never modify their TRS.
      copy.matrixAutoUpdate = this.animal || correctedJoints.has(node.name);
      return copy;
    });
    this.parents = originals.map(node => originals.indexOf(node.parent!));
    for (const parent of this.parents) if (parent >= 0 && !this.parentInverses.has(parent)) this.parentInverses.set(parent, new Matrix4());
    this.restParents = originals.map(node => node.parent?.matrixWorld.clone() ?? new Matrix4());
    this.world = originals.map(node => node.matrixWorld.clone());
    this.rest = originals.map(node => ({
      position: node.position.clone(),
      quaternion: node.quaternion.clone(),
      scale: node.scale.clone(),
    }));
    this.nodes.forEach((node, i) => {
      const parent = this.parents[i];
      (parent < 0 ? this.frame : this.nodes[parent]).add(node);
      if (parent < 0) this.world[i].decompose(node.position, node.quaternion, node.scale);
      else {
        node.position.copy(this.rest[i].position);
        node.quaternion.copy(this.rest[i].quaternion);
        node.scale.copy(this.rest[i].scale);
      }
      if (!node.matrixAutoUpdate) node.updateMatrix();
    });
    this.rig = Object.fromEntries(this.nodes.map(node => [node.name, node])) as CharacterRig;
    // The instance frame supplies heading and world scale; internal GLB scale remains on the skeleton.
    this.rig.root = this.frame;
    let declaredPaws = this.animal
      ? (model.getObjectByName('root')?.userData.animalSoles as Record<string, number[][]> | undefined)
      : undefined;
    if (this.animal && !this.fourLegs && this.solePoints)
      declaredPaws = Object.fromEntries(this.solePoints.map((points, side) => [side ? 'footR' : 'footL', points.map(p => p.toArray())]));
    this.pawSoles = Object.entries(declaredPaws ?? {}).flatMap(([name, points]) => {
      const node = this.nodes.find(n => n.name === name);
      return node ? [{ node, points: points.map(p => new Vector3().fromArray(p)) }] : [];
    });
    this.frame.updateMatrixWorld(true);
    this.reach =
      this.rig.legL && this.rig.shinL && this.rig.footL
        ? this.rig.legL.getWorldPosition(new Vector3()).distanceTo(this.rig.shinL.getWorldPosition(new Vector3())) +
          this.rig.shinL.getWorldPosition(new Vector3()).distanceTo(this.rig.footL.getWorldPosition(new Vector3()))
        : 0;
    this.sole =
      this.rig.footL && this.rig.hip
        ? this.rig.footL.getWorldPosition(new Vector3()).y / this.rig.hip.parent!.getWorldScale(new Vector3()).y
        : 0;
  }
  stance(name: string, stride: number, rootScale = 1): number {
    return Math.min(gaitShape[name]?.stance ?? 0.5, (this.reach * rootScale * 0.75) / Math.max(0.001, stride));
  }
  /** Contact geometry is measured from rest, never from another figure's pose. */
  private toRest(): void {
    this.frame.matrixAutoUpdate = true;
    this.frame.position.set(0, 0, 0);
    this.frame.quaternion.identity();
    this.frame.scale.setScalar(1);
    this.nodes.forEach((node, i) => {
      node.position.copy(this.rest[i].position);
      node.quaternion.copy(this.rest[i].quaternion);
      node.scale.copy(this.rest[i].scale);
      if (this.parents[i] < 0) {
        node.updateMatrix();
        this.inverse.copy(this.restParents[i]).multiply(node.matrix).decompose(node.position, node.quaternion, node.scale);
      }
      if (!node.matrixAutoUpdate) node.updateMatrix();
    });
    this.frame.updateMatrixWorld(true);
  }
  private load(pose: Float32Array, instance: Matrix4, layers?: CrowdLayers, phase = 0, style?: GaitStyle): void {
    this.nodes.forEach((_, i) => this.world[i].fromArray(pose, i * 16));
    // Siblings share a parent pose; invert it once for this figure.
    for (const [parent, inverse] of this.parentInverses) inverse.copy(this.world[parent]).invert();
    this.nodes.forEach((node, i) => {
      const parent = this.parents[i];
      node.matrixAutoUpdate = this.animal || correctedJoints.has(node.name);
      if (parent < 0) this.inverse.identity();
      else this.inverse.copy(this.parentInverses.get(parent)!);
      this.inverse.multiply(this.world[i]);
      if (node.matrixAutoUpdate) this.inverse.decompose(node.position, node.quaternion, node.scale);
      else {
        node.matrix.copy(this.inverse);
        node.matrixWorldNeedsUpdate = true;
      }
    });
    this.frame.matrixAutoUpdate = false;
    this.frame.matrix.copy(instance);
    this.frame.matrixWorldNeedsUpdate = true;
    if (layers) {
      // Layers only read the hip ancestor scale. Refresh that short chain before
      // applying them, then expand the complete posed hierarchy exactly once.
      this.rig.hip?.parent?.updateWorldMatrix(true, false);
      this.layer(layers, phase);
    }
    if (this.openWingRest) this.foldFlamingoWings(layers?.animal);
    this.frame.updateMatrixWorld(true);
    if (layers?.bodyLean !== undefined && this.rig.hip && this.rig.armL && this.rig.armR) {
      const hip = this.rig.hip;
      this.inverse.copy(hip.parent!.matrixWorld).invert();
      const shoulders = this.point.setFromMatrixPosition(this.rig.armL.matrixWorld);
      shoulders
        .add(this.scale.setFromMatrixPosition(this.rig.armR.matrixWorld))
        .multiplyScalar(0.5)
        .applyMatrix4(this.inverse)
        .sub(hip.position);
      const pitch = Math.atan2(shoulders.x, shoulders.y);
      hip.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, pitch - layers.bodyLean));
      hip.updateWorldMatrix(false, true);
    } else if (layers?.maxBodyLean && this.rig.hip && this.rig.head) {
      // Some short civilian rigs inherit a much deeper baked lurch than the
      // infected atlas. Fit the actual body line, preserving its heading and
      // all animation below the bound; the contact solve then replants feet.
      const hip = this.rig.hip,
        parent = hip.parent!;
      const head = this.point.setFromMatrixPosition(this.rig.head.matrixWorld);
      const origin = this.scale.setFromMatrixPosition(hip.matrixWorld);
      head.sub(origin).normalize();
      const angle = Math.acos(Math.max(-1, Math.min(1, head.y)));
      if (angle > layers.maxBodyLean) {
        const target = this.scale.copy(head);
        target.y = 0;
        target.normalize().multiplyScalar(Math.sin(layers.maxBodyLean));
        target.y = Math.cos(layers.maxBodyLean);
        this.inverse.copy(parent.matrixWorld).invert();
        head.transformDirection(this.inverse);
        target.transformDirection(this.inverse);
        hip.quaternion.premultiply(this.rotation.setFromUnitVectors(head, target));
        hip.updateWorldMatrix(false, true);
      }
    }
    if (style?.pelvisHeight !== undefined && this.rig.hip) {
      const hip = this.rig.hip,
        parentScale = hip.parent!.getWorldScale(this.scale).y;
      const targetY = this.frame.matrixWorld.elements[13] + style.pelvisHeight;
      hip.position.y += (targetY - hip.matrixWorld.elements[13]) / parentScale;
      hip.updateWorldMatrix(false, true);
    }
  }
  private store(pose: Float32Array, instance: Matrix4): void {
    this.inverse.copy(instance).invert();
    const m = this.inverse.elements;
    // Ordinary instance frames have yaw and translation only. Preserve the
    // general inverse above, but avoid multiplying known zeros for every part.
    if (m[1] === 0 && m[3] === 0 && m[4] === 0 && m[5] === 1 && m[6] === 0 && m[7] === 0 && m[9] === 0 && m[11] === 0 && m[15] === 1) {
      for (let i = 0; i < this.nodes.length; i++) {
        const w = this.nodes[i].matrixWorld.elements,
          offset = i * 16;
        for (let column = 0; column < 12; column += 4) {
          pose[offset + column] = m[0] * w[column] + 0 + m[8] * w[column + 2] + 0;
          pose[offset + column + 1] = w[column + 1] + 0;
          pose[offset + column + 2] = m[2] * w[column] + 0 + m[10] * w[column + 2] + 0;
          pose[offset + column + 3] = 0;
        }
        pose[offset + 12] = m[0] * w[12] + 0 + m[8] * w[14] + m[12];
        pose[offset + 13] = w[13] + m[13];
        pose[offset + 14] = m[2] * w[12] + 0 + m[10] * w[14] + m[14];
        pose[offset + 15] = 1;
      }
    } else this.nodes.forEach((node, i) => this.world[i].multiplyMatrices(this.inverse, node.matrixWorld).toArray(pose, i * 16));
  }
  /** Zombie moves and hunch as rotations/offsets in the hip parent's space (+x forward, +z lateral). */
  private layer(layers: CrowdLayers, phase: number): void {
    const { hip, torso, head } = this.rig;
    if (!hip || !torso) return;
    // Ordinary contacts never alter the arms. Retain their atlas matrices;
    // special upper-body layers acquire TRS only when they actually change it.
    if (layers.throwPose || layers.chestBeat || layers.shieldBreak || layers.heavyGait || layers.attack !== undefined)
      for (const node of [this.rig.armL, this.rig.armR, this.rig.foreArmL, this.rig.foreArmR]) {
        if (node && !node.matrixAutoUpdate) {
          node.matrix.decompose(node.position, node.quaternion, node.scale);
          node.matrixAutoUpdate = true;
        }
      }
    const parentScale =
      this.scale.setFromMatrixScale(hip.parent!.matrixWorld).y / this.scale.setFromMatrixScale(this.frame.matrixWorld).y || 1;
    const lean = layers.lean ?? 0,
      roll = layers.roll ?? 0,
      flinch = layers.flinch ?? 0,
      lunge = layers.lunge ?? 0,
      lurch = layers.lurch ?? 0;
    if (lean || roll)
      (layers.attack !== undefined ? torso : hip).quaternion
        .premultiply(this.rotation.setFromAxisAngle(Z, -lean))
        .premultiply(this.rotation.setFromAxisAngle(X, roll));
    if (lunge) {
      if (layers.attack === undefined) hip.position.x += lunge / parentScale;
      torso.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, -Math.max(-0.6, Math.min(0.6, lunge * 1.6))));
    }
    if (lurch) {
      // Lurch: the torso throws its weight over each landing foot and pitches on the push-off.
      const swing = Math.sin(phase * Math.PI * 2),
        push = Math.abs(Math.cos(phase * Math.PI * 2));
      torso.quaternion
        .premultiply(this.rotation.setFromAxisAngle(X, swing * 0.16 * lurch))
        .premultiply(this.rotation.setFromAxisAngle(Z, -(0.1 + 0.1 * push) * lurch));
      head?.quaternion.premultiply(this.rotation.setFromAxisAngle(X, -swing * 0.1 * lurch));
    }
    if (layers.headYaw) head?.quaternion.premultiply(this.rotation.setFromAxisAngle(Y, layers.headYaw));
    if (layers.heavyGait) {
      const weight = layers.heavyGait,
        swing = Math.sin(phase * Math.PI * 2);
      for (const [arm, forearm, side] of [
        [this.rig.armL, this.rig.foreArmL, 1],
        [this.rig.armR, this.rig.foreArmR, -1],
      ] as const) {
        if (arm)
          arm.quaternion
            .slerp(this.rest[this.nodes.indexOf(arm)].quaternion, 0.85 * weight)
            .premultiply(this.rotation.setFromAxisAngle(X, side * 0.25 * weight))
            .premultiply(this.rotation.setFromAxisAngle(Z, (0.2 + side * swing * 0.12) * weight));
        if (forearm)
          forearm.quaternion
            .slerp(this.rest[this.nodes.indexOf(forearm)].quaternion, 0.65 * weight)
            .premultiply(this.rotation.setFromAxisAngle(Z, -0.15 * weight));
      }
    }
    if (layers.trunkSwipe !== undefined && layers.trunkSwipe !== 0) {
      const trunk = this.model.getObjectByName('trunk');
      trunk?.rotateY(layers.trunkSwipe);
    }
    if (layers.throwPose) {
      for (const arm of [this.rig.armL, this.rig.armR]) arm?.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, -layers.throwPose));
    }
    if (layers.attack !== undefined) this.attackLayer(layers.attack, layers.attackStyle ?? 0);
    if (layers.chestBeat) this.chestBeatLayer(layers.chestBeat);
    if (layers.shieldBreak) {
      // The authored riot shield is carried on the left arm. Sweep it away
      // from the chest, hold it open, then recover with the gameplay window.
      const weight = layers.shieldBreak;
      this.rig.armL?.quaternion
        .premultiply(this.rotation.setFromAxisAngle(Z, -0.95 * weight))
        .premultiply(this.rotation.setFromAxisAngle(X, 0.55 * weight));
      this.rig.foreArmL?.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, -0.8 * weight));
    }
    if (layers.animal) this.animalLayer(layers.animal, parentScale);
    if (flinch) this.flinchLayer(layers, flinch, parentScale);
  }
  /** Coil, strike and recover the upper body over an attack (style 1 swipe, 2 ground, 3 shield). */
  private attackLayer(attack: number, style: number): void {
    const { torso, head } = this.rig;
    const p = Math.max(0, Math.min(1, attack)),
      coil = 1 - Math.min(1, p * 2),
      strike = Math.sin(Math.PI * Math.max(0, Math.min(1, (p - 0.38) / 0.38))),
      recover = p > 0.76 ? 1 - (p - 0.76) / 0.24 : 0;
    const ground = style === 2,
      swipe = style === 1,
      shield = style === 3;
    const reach = Math.max(0, strike),
      guard = Math.max(0, coil * 0.85 + reach * 0.25);
    torso.quaternion.premultiply(
      this.rotation.setFromAxisAngle(Z, (ground ? -0.08 : -0.34) * coil + (ground ? 0.12 : 0.42) * reach - 0.12 * recover),
    );
    head?.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, (ground ? -0.35 : 0.28) * coil - 0.45 * reach + 0.1 * recover));
    for (const [arm, forearm, side] of [
      [this.rig.armL, this.rig.foreArmL, -1],
      [this.rig.armR, this.rig.foreArmR, 1],
    ] as const) {
      const asymmetry = swipe ? side : shield ? (side > 0 ? 0.1 : 0.8) : ground ? 0.75 : 0.35;
      arm?.quaternion.premultiply(
        this.rotation.setFromAxisAngle(
          Z,
          -guard * (ground ? 0.25 : 0.75) + reach * (swipe ? side * 1.1 : shield && side < 0 ? 0.2 : 0.8) + 0.15 * recover,
        ),
      );
      forearm?.quaternion.premultiply(
        this.rotation.setFromAxisAngle(Z, -guard * 0.5 + reach * (swipe ? -side * 0.5 : 0.65) + asymmetry * 0.2),
      );
    }
  }
  private chestBeatLayer(t: number): void {
    const weight = Math.min(1, t * 6);
    for (const [arm, forearm, side] of [
      [this.rig.armL, this.rig.foreArmL, 1],
      [this.rig.armR, this.rig.foreArmR, -1],
    ] as const) {
      const beat = Math.sin(t * Math.PI * 8 + (side > 0 ? 0 : Math.PI));
      arm?.quaternion
        .premultiply(this.rotation.setFromAxisAngle(Z, -0.6 * weight))
        .premultiply(this.rotation.setFromAxisAngle(X, side * 0.7 * weight));
      forearm?.quaternion.premultiply(this.rotation.setFromAxisAngle(Z, (-1.2 + beat * 0.25) * weight));
    }
  }
  /** Recoil away from the hit: chest and head snap back along the hit, hips give a little. */
  private flinchLayer(layers: CrowdLayers, flinch: number, parentScale: number): void {
    const { hip, torso, head } = this.rig;
    const x = layers.hitX ?? -1,
      z = layers.hitZ ?? 0;
    const trunk = this.animal ? ((this.rig as unknown as Record<string, Object3D>).body ?? torso) : torso;
    trunk.quaternion
      .premultiply(this.rotation.setFromAxisAngle(Z, -x * (this.animal ? 0.85 : 0.42) * flinch))
      .premultiply(this.rotation.setFromAxisAngle(X, z * (this.animal ? 0.45 : 0.32) * flinch));
    head?.quaternion
      .premultiply(this.rotation.setFromAxisAngle(Z, -x * 0.3 * flinch))
      .premultiply(this.rotation.setFromAxisAngle(X, z * 0.25 * flinch));
    hip.position.x += (x * 0.04 * flinch) / parentScale;
    hip.position.z += (z * 0.04 * flinch) / parentScale;
  }
  /** The spread-wing bind has separate shoulder and outer-feather pivots.
   * Fold the two joints on the ground and let the flight layer open and beat them. */
  private foldFlamingoWings(animal?: AnimalPose): void {
    const spread = Math.max(0, Math.min(1, animal?.wing ?? 0)),
      flap = animal?.flap ?? 0;
    for (const side of ['L', 'R'] as const) {
      const sign = side === 'L' ? -1 : 1;
      const arm = this.rig[`arm${side}`],
        fore = this.rig[`foreArm${side}`],
        wing = (this.rig as unknown as Record<string, Object3D>)[`wing${side}`];
      for (const joint of [arm, fore, wing]) {
        const index = this.nodes.indexOf(joint);
        if (index >= 0) joint.quaternion.copy(this.rest[index].quaternion);
      }
      arm?.quaternion.premultiply(this.rotation.setFromAxisAngle(X, sign * 0.8 * (1 - spread)));
      fore?.quaternion.premultiply(this.rotation.setFromAxisAngle(X, sign * 3.1 * (1 - spread)));
      wing?.quaternion.premultiply(this.rotation.setFromAxisAngle(X, -sign * flap));
    }
  }
  /** Species pose for the animal moves. Joints are rotated in their parent's space; planted paws re-solve the legs. */
  private animalLayer(a: AnimalPose, parentScale: number): void {
    const rig = this.rig as unknown as Record<string, Object3D | undefined>,
      { hip, torso } = this.rig;
    if (!hip || !torso) return;
    const turn = (node: Object3D | undefined, axis: Vector3, angle: number) => {
      if (node && angle) node.quaternion.premultiply(this.rotation.setFromAxisAngle(axis, angle));
    };
    if (a.crouch) hip.position.y -= a.crouch / parentScale;
    turn(hip, Z, a.pitch);
    turn(torso, X, a.roll);
    turn(rig.neck ?? rig.head, Z, a.head);
    turn(rig.jaw, Z, -a.jaw * 0.55);
    turn(rig.trunk, Z, a.trunk);
    for (const side of ['L', 'R'] as const) {
      const arm = rig[`arm${side}`],
        fore = rig[`foreArm${side}`],
        leg = rig[`leg${side}`],
        shin = rig[`shin${side}`];
      if (a.wing) {
        // Flamingo wings: swing out from the folded rest, then beat about the body's long axis.
        const out = side === 'L' ? -1 : 1;
        turn(arm, Y, out * 1.25 * a.wing);
        turn(arm, X, out * (a.flap - 0.15 * a.wing) * -1);
        turn(fore, Y, out * 0.35 * a.wing);
        // TRELLIS flamingos have dedicated feathered wing pivots below each arm.
        // Driving both levels opens the silhouette instead of rotating only the shoulder.
        turn(rig[`wing${side}`], Y, out * 0.35 * a.wing);
        turn(rig[`wing${side}`], X, out * a.flap * -0.8);
      } else {
        turn(arm, Z, a.front + (side === 'L' ? a.stamp * 0.75 : 0) + a.armsUp * 2.5);
        turn(fore, Z, -a.front * 0.45 - (side === 'L' ? a.stamp * 1.1 : 0) - a.armsUp * 0.6);
      }
      turn(leg, Z, a.hind);
      turn(shin, Z, -Math.max(0, a.hind) * 0.6);
      // This source's right ankle pivot sits at the hock, halfway down the
      // long leg. Fold that lower segment as the bird tucks for its dive.
      if (this.openWingRest && side === 'R') turn(rig.footR, Z, -Math.max(0, a.hind) * 1.5);
    }
  }
  /** Legacy stance plants (mid band): world-space stance heels, no yaw lock or turn steps. */
  correct(
    id: number,
    pose: Float32Array,
    instance: Matrix4,
    phase: number,
    name: string,
    scale: number,
    speed: number,
    layers?: CrowdLayers,
    time?: number,
    style?: GaitStyle,
    contactPhase?: number,
  ): void {
    // Authored long articulated legs (zebra) stay attached at their shoulder/hip.
    // Their atlas grounds the complete pose; single-joint paw translation cannot preserve those pivots.
    if (this.animal && this.preserveAnimalJoints) {
      if (layers) {
        this.load(pose, instance, layers, phase, style);
        this.store(pose, instance);
      }
      return;
    }
    const standing = standingClips.has(name);
    if (!layers && !this.animal && (!this.reach || (!gaitShape[name] && !standing))) return;
    let contacts = this.contacts.get(id);
    if (!contacts && !this.animal && (gaitShape[name] || standing)) {
      this.toRest();
      contacts = new GroundContacts(this.rig, name === 'crawl');
      this.contacts.set(id, contacts);
    }
    const previous = this.footwork.far.get(id);
    if (contacts && previous && previous.owner !== this && time !== undefined && time - previous.time <= 0.3) {
      const left = previous.contacts.contact(0),
        right = previous.contacts.contact(1);
      if (left && right) contacts.inherit(phase, [left, right]);
    }
    this.load(pose, instance, layers, phase, style);
    const animalGait = this.fourLegs ? (name === 'dog-gallop' || name === 'zebra-stampede' ? 'corgi-gallop' : 'corgi-trot') : name;
    const stride = cadenceStride(animalGait, scale, speed, style?.stepRate),
      run = /run|sprint|flee/.test(name) ? 1 : 0;
    if (this.animal && layers?.animal?.airborne) {
      // Leap, flight or cling: the paws follow the pose instead of staying planted on the floor below.
      this.paws.get(id)?.reset();
      this.footwork.animalContacts.delete(id);
      this.store(pose, instance);
      return;
    } else if (this.animal) {
      let paws = this.paws.get(id);
      if (!paws) {
        paws = new PawContacts(this.frame, this.model);
        this.paws.set(id, paws);
      }
      const previous = this.animalSkin ? this.footwork.animalContacts.get(id) : undefined;
      if (previous && previous.owner !== this && time !== undefined && time >= previous.time && time - previous.time <= 0.3)
        paws.inherit(previous.contacts);
      const dt = previous && time !== undefined && time >= previous.time ? Math.min(0.1, time - previous.time) : 1 / 60;
      if (speed > 0.06 && strides[name]) paws.update(contactPhase ?? phase, stride, animalGait, dt);
      else paws.hold(dt, this.groundedAnimal);
      if (this.animalSkin && time !== undefined) this.footwork.animalContacts.set(id, { contacts: paws, owner: this, time });
    } else if (contacts && standing) contacts.update(0, 0, 0, 1, 1, true, style);
    else if (contacts && strides[name] && speed > 0.06)
      contacts.update(
        phase,
        stride,
        run,
        1,
        style?.stance ?? this.stance(name, stride, this.scale.setFromMatrixScale(this.frame.matrixWorld).y),
        true,
        style,
      );
    if (contacts && time !== undefined) this.footwork.far.set(id, { contacts, owner: this, time });
    // Humans always keep the sole correction; large authored quadrupeds retain it after paw/contact pose layers.
    if (!this.animal || this.pawSoles.length || (this.groundedAnimal && (gaitStyles[name] || standingClips.has(name)))) this.ground(style);
    this.store(pose, instance);
  }
  /** Ground the drawn soles after pose layers. Heavy locomotion fits each leg
   * independently, retaining its steady pelvis instead of bobbing the whole body. */
  private ground(style?: GaitStyle): void {
    const { hip, footL, footR } = this.rig;
    // Some skinned run soles reach below the rigid contact probes (the elderly's by 0.53 mm): the model's contact target
    // gets its clearance for the weighted shoe edge.
    const soleClearance = assetView(this.model.userData.assetId as string | undefined)?.soleClearanceM ?? 0;
    if (hip && this.pawSoles.length) {
      let bottom = Infinity;
      for (const { node, points } of this.pawSoles)
        for (const point of points) bottom = Math.min(bottom, this.point.copy(point).applyMatrix4(node.matrixWorld).y);
      const delta = this.frame.matrixWorld.elements[13] - bottom;
      // Test the four drawn paws, rather than dummy humanoid sole offsets.
      // Keep swing clearance after the per-paw stance solve.
      if (delta > 1e-4) {
        hip.position.y += delta / this.scale.setFromMatrixScale(hip.parent!.matrixWorld).y;
        updateWorldTranslation(hip);
      }
      return;
    }
    if (!hip || !footL || !footR || !this.sole) return;
    const floor = this.frame.matrixWorld.elements[13] + soleClearance;
    let deficit = 0;
    for (const [side, foot] of [footL, footR].entries()) {
      let footDeficit = 0;
      if (this.solePoints)
        for (const point of this.solePoints[side])
          footDeficit = Math.max(footDeficit, floor - this.point.copy(point).applyMatrix4(foot.matrixWorld).y);
      else
        for (const x of [-0.05, 0.085])
          footDeficit = Math.max(footDeficit, floor - this.point.set(x, -this.sole, 0).applyMatrix4(foot.matrixWorld).y);
      if (style?.pelvisHeight !== undefined && footDeficit > 1e-4) {
        const leg = (this.soleLegs[side] ??= new LimbIK(
          side ? this.rig.legR : this.rig.legL,
          side ? this.rig.shinR : this.rig.shinL,
          foot,
        ));
        foot.getWorldQuaternion(this.rotation);
        this.point.setFromMatrixPosition(foot.matrixWorld).y += footDeficit;
        this.scale.set(1, 0, 0).transformDirection(this.frame.matrixWorld);
        leg.solve(this.point, this.scale, this.rotation, 1, true);
      } else deficit = Math.max(deficit, footDeficit);
    }
    if (deficit > 1e-4) {
      hip.position.y += deficit / this.scale.setFromMatrixScale(hip.parent!.matrixWorld).y;
      updateWorldTranslation(hip);
    }
  }
  reset(id: number): void {
    this.contacts.get(id)?.reset();
    this.paws.get(id)?.reset();
  }
  /**
   * Displayed atlas row for one figure. Near the camera (`near`, within the footwork budget) the courier's
   * footwork runs: world-locked feet with yaw, step turns, knee-profile swings, pelvis over the support leg.
   * Further out moving figures keep the stance plants; standing far figures show the baked clip.
   */
  present(id: number, poses: CrowdPosePalette, input: CrowdPresentation): number {
    const { blend, clip, instance, time, procedural = true, cadence = 1, holdDistanceM = 0.05 } = input;
    const step = this.footwork.frameId;
    if (step % 120 === 0 && step !== this.prunedAt) {
      this.prunedAt = step;
      for (const [key, pose] of this.heldPoses) if (time < pose.seen || time - pose.seen > 2) this.heldPoses.delete(key);
    }
    const previous = this.heldPoses.get(id);
    const a = instance.elements,
      b = previous?.instance.elements;
    const barelyMoved = cadence > 1 && b && (a[12] - b[12]) ** 2 + (a[13] - b[13]) ** 2 + (a[14] - b[14]) ** 2 <= holdDistanceM ** 2;
    // A 25 ms age limit disabled the phone's existing alternate-frame reuse at 30 Hz.
    // Retain one phone frame within the caller's small world-space motion budget.
    if (
      procedural &&
      cadence > 1 &&
      barelyMoved &&
      previous &&
      previous.clip === clip &&
      time > previous.time &&
      time - previous.time < 1 / 20 &&
      step % cadence !== id % cadence
    ) {
      // Hold the complete world pose, so even between solves a planted foot cannot slide with the root.
      const contacts = this.footwork.states.get(id);
      if (contacts && this.footwork.admit(id)) contacts.active = step;
      instance.copy(previous.instance);
      poses.reuse(id, previous.frame);
      blend[1] = 1;
      previous.seen = time;
      return previous.frame;
    }
    const result = this.solve(id, poses, input);
    if (procedural && cadence > 1) {
      const held = previous ?? { clip, frame: result, instance: new Matrix4(), time, seen: time };
      held.clip = clip;
      held.frame = result;
      held.instance.copy(instance);
      held.time = held.seen = time;
      this.heldPoses.set(id, held);
    } else this.heldPoses.delete(id);
    return result;
  }
  private solve(id: number, poses: CrowdPosePalette, input: CrowdPresentation): number {
    const { frame, blend, phase, instance, scale, speed, time, near, layers, style, procedural = true } = input;
    const clip = input.contactClip ?? input.clip;
    if (!procedural) {
      this.footwork.states.delete(id);
      this.footwork.far.delete(id);
      this.reset(id);
      // The caller tags the pose mode so entering/leaving the baked band uses the usual TRS transition.
      if (blend[1] < 1) {
        const row = poses.correct(id, frame, blend[0], blend[1], () => {});
        blend[1] = 1;
        return row;
      }
      return frame;
    }
    if (clip === 'get-up' && !this.animal && phase > 0.8 && this.sole && this.rig.footL && this.rig.footR)
      return this.settleGetUp(id, poses, input);
    const grounded = !this.animal && !!this.reach && (!!gaitStyles[clip] || standingClips.has(clip));
    let state = this.footwork.states.get(id);
    if (state && (time < state.time || time - state.time > 0.3)) {
      this.footwork.states.delete(id);
      state = undefined;
    }
    const want = near && grounded && this.footwork.admit(id);
    if (!want && state && grounded) {
      // Fading the leg solve lets a planted shoe slide toward the baked stride. Transfer its world contacts to the
      // cheaper solver instead, retaining the footwork budget for figures that are still near the camera.
      let contacts = this.contacts.get(id);
      if (!contacts) {
        this.toRest();
        contacts = new GroundContacts(this.rig, clip === 'crawl');
        this.contacts.set(id, contacts);
      }
      contacts.inherit(phase, [state.contacts.contact(0), state.contacts.contact(1)]);
      this.footwork.states.delete(id);
      state = undefined;
    }
    if (want || state) {
      state ??= this.startFootwork(id, clip, phase, time);
      this.contacts.get(id)?.reset();
      if (state.owner !== this) {
        state.contacts.rebind(this.rig, this.rig.hip.parent!);
        state.owner = this;
      }
      const dt = Math.min(0.1, time - state.time);
      state.time = time;
      state.weight = Math.max(0, Math.min(1, state.weight + ((want ? 1 : -1) * Math.max(dt, 1e-3)) / 0.12));
      if (state.weight > 0) return this.footworkRow(id, poses, input, state, dt, clip);
      this.footwork.states.delete(id);
    }
    if ((strides[clip] && speed > 0.06) || layers || (standingClips.has(clip) && (!this.animal || !this.preserveAnimalJoints))) {
      const row = poses.correct(id, frame, blend[0], blend[1], pose =>
        this.correct(id, pose, instance, phase, clip, scale, speed, layers, time, style, input.contactPhase),
      );
      blend[1] = 1;
      return row;
    }
    this.reset(id);
    if (blend[1] < 1) {
      const row = poses.correct(id, frame, blend[0], blend[1], () => {});
      blend[1] = 1;
      return row;
    }
    return frame;
  }
  /** Late in a get-up the soles settle onto the floor (the pelvis lowers by the remaining gap). */
  private settleGetUp(id: number, poses: CrowdPosePalette, input: CrowdPresentation): number {
    const { frame, blend, phase, instance, layers, style } = input;
    const row = poses.correct(id, frame, blend[0], blend[1], pose => {
      this.load(pose, instance, layers, phase, style);
      let bottom = Infinity;
      for (const [side, foot] of [this.rig.footL!, this.rig.footR!].entries()) {
        if (this.solePoints)
          for (const point of this.solePoints[side]) bottom = Math.min(bottom, this.point.copy(point).applyMatrix4(foot.matrixWorld).y);
        else for (const x of [-0.05, 0.085]) bottom = Math.min(bottom, this.point.set(x, -this.sole!, 0).applyMatrix4(foot.matrixWorld).y);
      }
      const settle = Math.min(1, (phase - 0.8) / 0.15);
      this.rig.hip.position.y +=
        ((this.frame.matrixWorld.elements[13] - bottom) * settle) / this.scale.setFromMatrixScale(this.rig.hip.parent!.matrixWorld).y;
      updateWorldTranslation(this.rig.hip);
      this.store(pose, instance);
    });
    blend[1] = 1;
    return row;
  }
  /** A newly visible figure plants at its currently drawn foot positions (or the far solver's contacts). */
  private startFootwork(id: number, clip: string, phase: number, time: number): Footwork {
    const previous = this.footwork.far.get(id);
    const far = previous && time - previous.time <= 0.3 ? previous.contacts : undefined,
      left = far?.contact(0),
      right = far?.contact(1);
    // A newly visible figure plants at its currently drawn foot positions.
    // Blending that first solve lets those contacts slide before they lock.
    this.toRest();
    const state: Footwork = {
      contacts: new CourierGroundContacts(this.rig, this.rig.hip.parent!, clip === 'crawl'),
      owner: this,
      time,
      weight: 1,
      active: 0,
      run: gaitStyles[clip]?.run ?? 0,
      stance: gaitStyles[clip]?.stance ?? 0.55,
    };
    if (left && right) state.contacts.inherit(phase, [left, right]);
    this.footwork.far.delete(id);
    this.footwork.states.set(id, state);
    return state;
  }
  /** The detailed footwork solve of one figure this frame (falls back to the baked pose if it goes non-finite). */
  private footworkRow(id: number, poses: CrowdPosePalette, input: CrowdPresentation, state: Footwork, dt: number, clip: string): number {
    const { frame, blend, phase, instance, scale, speed, layers, style } = input;
    this.footwork.mark(state);
    const footwork = state,
      gait = gaitStyles[clip],
      moving = !!gait && speed > 0.06;
    // Walk/run clip switches blend the gait shape (stance, knee flex) over ~0.15 s instead of jumping.
    if (gait) {
      const k = 1 - Math.exp(-dt / 0.15);
      state.run += (gait.run - state.run) * k;
      state.stance += (gait.stance - state.stance) * k;
    }
    const row = poses.correct(id, frame, blend[0], blend[1], pose => {
      this.load(pose, instance, layers, phase, style);
      const stride = moving ? cadenceStride(clip, scale, speed, style?.stepRate) : 0;
      // load() and layer() have already refreshed the complete rig.
      // An optional style with cleared fields must retain the shared defaults.
      footwork.contacts.update(
        moving ? phase : 0,
        stride,
        footwork.run,
        footwork.weight,
        moving ? speed : 0,
        dt,
        { ...style, stance: style?.stance ?? footwork.stance, knee: style?.knee ?? gait?.knee, maxSwing: style?.maxSwing ?? 0.4, ...(this.flatSoles ? { footRoll: 0 } : {}) },
        true,
        input.travel,
      );
      this.ground(style);
      this.store(pose, instance);
    });
    // Never draw a broken solve: a non-finite pose collapses the figure to nothing on the GPU. Drop the
    // contacts (they restart fresh) and show the baked clip pose this frame.
    if (!poses.finite(row)) {
      this.footwork.states.delete(id);
      const baked = poses.correct(id, frame, blend[0], blend[1], () => {});
      blend[1] = 1;
      return baked;
    }
    blend[1] = 1;
    return row;
  }
}
