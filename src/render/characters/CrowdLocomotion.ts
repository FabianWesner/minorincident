import { Group, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { armRest, moveWrist, solveArm, stanceWrist, type ArmRest, type KnuckleMove } from './knuckleArms';
import type { CrowdClip } from '../assets/crowd';
import { bearing } from './motion/seatFists';
import { fingerLines, StandingStrike } from './motion/standingStrike';
import { ease } from './motion/pose';
import { heavyFloor, heavyJoints, heavyRepose, type HeavyJoints } from './heavyJoints';
import { heavyFall } from './heavyGait';
import { CrowdFootwork, type Footwork } from './CrowdFootwork';
import type { CrowdLayers, CrowdPresentation } from './crowdLayers';
import { CrowdPoseLayers } from './CrowdPoseLayers';
import { GroundContacts } from './GroundContacts';
import { updateWorldTranslation } from './updateWorldTranslation';
import type { CharacterRig } from './rig';
import { contactGait, cadenceStride, gaitShape, strides } from './clips';
import { palmClips, PalmContacts } from './PalmContacts';
import { PawContacts } from './PawContacts';
import { CourierGroundContacts, type GaitStyle } from './CourierGroundContacts';
import { authoredSoles, soleRoll } from './footSoles';
import { LimbIK } from './LimbIK';
import { seatedRest } from './motion/legSockets';
import { easeShins } from './motion/softShins';
import { hangSkirt, panelSolver, skirtJoints, type SkirtJoints } from './motion/apron';
import { bracePalms, elbowHeights, raisePalms } from './motion/kneelingArms';
import type { CrowdPosePalette } from './CrowdPosePalette';
import { EntityCache } from '../EntityCache';
import { motionView, type AssetViewTraits } from '../../assets/viewTraits';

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
  'alpha-bash',
  'alpha-roar',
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
  run: { stance: 0.255, run: 1 },
  'infected-run': { stance: 0.3, run: 1 },
  'civ-flee': { stance: 0.3, run: 1 },
};
const correctedJoints = new Set(['hip', 'torso', 'head', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR']);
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
  private readonly binds: CrowdClip['binds'];
  private readonly partNames: readonly string[];
  private knuckles?: { rest: ArmRest; nodes: Object3D[] }[];
  private readonly restParents: Matrix4[];
  private readonly world: Matrix4[];
  private readonly parentInverses = new Map<number, Matrix4>();
  private readonly inverse = new Matrix4();
  private readonly scale = new Vector3();
  private readonly point = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly rig: CharacterRig;
  private strike?: StandingStrike;
  private readonly hands?: CrowdClip['hands'];
  /** Springs and clock of the heavy figure being solved. */
  private heavy?: HeavyJoints;
  private heavyTime = 0;
  private readonly poseLayers: CrowdPoseLayers;
  private readonly soleLegs: LimbIK[] = [];
  private readonly contacts = new EntityCache<GroundContacts>(() => this.footwork.epochs());
  private readonly heldPoses = new EntityCache<{ clip: string; frame: number; instance: Matrix4; time: number; seen: number }>(() =>
    this.footwork.epochs(),
  );
  private prunedAt = -1;
  private readonly paws = new EntityCache<PawContacts>(() => this.footwork.epochs());
  private readonly animal: boolean;
  private readonly animalSkin: boolean;
  readonly fourLegs: boolean;
  private readonly groundedAnimal: boolean;
  private readonly preserveAnimalJoints: boolean;
  private readonly ownAnkles: boolean;
  private readonly rest: { position: Vector3; quaternion: import('three').Quaternion; scale: Vector3 }[];
  readonly reach: number;
  /** Rest ankle height in foot-local units (sole contact offset for probes). */
  readonly sole: number;
  private readonly solePoints?: Vector3[][];
  private readonly soleRoll: ReturnType<typeof soleRoll>; // computed once with solePoints: soles with no toe edge plant flat
  private readonly pawSoles: { node: Object3D; points: Vector3[] }[];
  private readonly highStep: number | undefined;
  private readonly fistDrop: number;
  private readonly traits: AssetViewTraits | undefined;
  private readonly strikeCare;
  private readonly skirt?: SkirtJoints;
  /** Lays an apron over the solved legs (motion/apron.ts). */
  private readonly layApron: ReturnType<typeof panelSolver>;
  constructor(
    private readonly model: Object3D,
    clip: CrowdClip,
    readonly footwork = new CrowdFootwork(),
    strikePose?: (rig: CharacterRig, phase: number) => void,
    private readonly footRise?: ((side: number, matrix: Matrix4, floor: number) => number) & { points?: Vector3[][] },
  ) {
    this.highStep = clip.highStep;
    this.traits = motionView(clip, model.userData.assetId as string | undefined);
    const care = clip.ownStrikes?.care ?? this.traits?.strikeCare;
    this.strikeCare = { ...care, raise: clip.handRaise, fingers: fingerLines(clip, care?.claw?.fingers) };
    if (this.traits?.hangingSkirt) this.skirt = skirtJoints(clip);
    this.fourLegs = !!model.getObjectByName('legFL');
    this.animalSkin =
      model.getObjectByName('root')?.userData.crowdQuadruped === true || !!model.getObjectByName('root')?.userData.animalSoles;
    this.animal = this.fourLegs || this.animalSkin;
    this.groundedAnimal =
      this.animal &&
      (model.getObjectByName('root')?.userData.groundedAnimal === true || !!model.getObjectByName('root')?.userData.animalSoles);
    this.preserveAnimalJoints =
      (model.getObjectByName('root')?.userData.ss_preserveAnimalJoints === true && !model.getObjectByName('root')?.userData.animalSoles) ||
      !!this.traits?.ownLegs;
    this.ownAnkles = !!this.traits?.ownAnkles;
    if (clip.seatedLegs || clip.nearRest) model = seatedRest(model, clip);
    if (this.traits?.lapApron) this.layApron = panelSolver(clip);
    model.updateMatrixWorld(true);
    this.binds = clip.binds;
    this.hands = clip.hands;
    this.fistDrop = clip.fistDrop ?? 0;
    this.partNames = clip.parts;
    this.soleRoll = soleRoll((this.solePoints = authoredSoles(model, !!footRise)), footRise?.points);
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
    this.poseLayers = new CrowdPoseLayers(this.frame, this.rig, this.nodes, this.rest, this.animal, this.traits, strikePose);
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
      this.poseLayers.apply(layers, phase, this.heavy);
    }
    this.frame.updateMatrixWorld(true);
    if (layers?.knuckle) this.knuckleArms(layers.knuckle);
    if (layers?.maxBodyLean && !this.heavy?.fall && this.rig.hip && this.rig.head) {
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
    if (this.heavy?.laid !== undefined) {
      if (this.heavy.laid) heavyRepose(this.rig, this.frame.matrixWorld.elements[13], this.heavy);
      heavyJoints(this.rig, this.heavy, this.heavyTime, false);
    }
    else if (this.heavy) {
      heavyRepose(this.rig, this.frame.matrixWorld.elements[13], this.heavy);
      heavyJoints(this.rig, this.heavy, this.heavyTime, !this.heavy.fall && !!(layers?.heavyGait || layers?.heavyMove));
      this.rig.hip?.updateWorldMatrix(false, true);
      heavyFloor(this.rig, this.frame.matrixWorld.elements[13], this.heavy.fall);
    }
    const skull = this.rig.head;
    if (layers?.faceElevation !== undefined && skull) {
      const m = skull.matrixWorld.elements;
      // Project world up into the skull's local XY plane. This measures
      // pitch around the same local Z axis we correct, even during a roll.
      const elevation = Math.atan2(m[1], m[5]) + layers.faceElevation;
      const correction = Math.max(-0.2, Math.min(0, elevation)) - elevation;
      if (correction) {
        skull.rotateZ(correction);
        skull.updateWorldMatrix(false, true);
      }
    }
    if (style?.pelvisHeight !== undefined && this.rig.hip) {
      const hip = this.rig.hip,
        parentScale = hip.parent!.getWorldScale(this.scale).y;
      const targetY = this.frame.matrixWorld.elements[13] + style.pelvisHeight;
      hip.position.y += (targetY - hip.matrixWorld.elements[13]) / parentScale;
      if (style.pelvisAhead) hip.position.x += style.pelvisAhead / parentScale;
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
    if (this.skirt) hangSkirt(this.skirt, pose);
    this.layApron?.(pose, 0);
  }
  /** Gorilla arms: the fists stay where the clip or the signature move puts them while the layers move the body above. */
  private knuckleArms(move: KnuckleMove): void {
    this.knuckles ??= (['L', 'R'] as const).map(side => {
      const names = ['arm' + side, 'foreArm' + side, 'hand' + side],
        rest = names.map(name => new Matrix4().fromArray(this.binds as unknown as number[], this.partNames.indexOf(name) * 16).invert());
      return {
        rest: armRest(side === 'L' ? -1 : 1, rest[0], rest[1], rest[2]),
        nodes: names.map(name => this.nodes.find(node => node.name === name)!),
      };
    });
    const frame = this.frame.matrixWorld,
      figure = frame.clone().invert(),
      floor = stanceWrist.y - this.fistDrop;
    for (const { rest, nodes } of this.knuckles) {
      const shoulder = new Vector3().setFromMatrixPosition(nodes[0].matrixWorld).applyMatrix4(figure),
        drawn = new Vector3().setFromMatrixPosition(nodes[2].matrixWorld).applyMatrix4(figure),
        target = new Vector3().setFromMatrixPosition(this.world[this.nodes.indexOf(nodes[2])]),
        key = new Vector3(),
        played = moveWrist(move, rest.side, key);
      let lift = Math.max(0, Math.min(1, (target.y - 0.4) / 0.8));
      if (played) {
        key.y -= this.fistDrop * bearing(key.y - stanceWrist.y);
        target.lerp(key, played.weight);
        lift += (played.lift - lift) * played.weight;
      } else if (target.y >= floor - 0.002 && target.distanceToSquared(drawn) < 1e-6) continue;
      target.y = Math.max(target.y, floor);
      const solved: [Matrix4, Matrix4, Matrix4] = [new Matrix4(), new Matrix4(), new Matrix4()];
      solveArm(rest, shoulder, target, lift, solved);
      nodes.forEach((node, i) => {
        node.matrix.copy(node.parent!.matrixWorld).invert().multiply(frame).multiply(solved[i]);
        node.matrix.decompose(node.position, node.quaternion, node.scale);
        node.matrixAutoUpdate = false;
        node.matrixWorld.multiplyMatrices(node.parent!.matrixWorld, node.matrix);
        for (const child of node.children) child.updateMatrixWorld(true);
      });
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
        // Several tonnes rear, stamp and charge over their feet: a signature pose may not push one under the road.
        if (this.traits?.heavyTread && layers.animal) this.ground(style);
        this.store(pose, instance);
      }
      return;
    }
    if (layers?.heavyAir) {
      this.contacts.get(id)?.reset();
      this.load(pose, instance, layers, phase, style);
      this.store(pose, instance);
      return;
    }
    const standing = standingClips.has(name);
    if (!layers && !this.animal && (!this.reach || (!gaitShape[name] && !standing))) return;
    let contacts = this.contacts.get(id);
    if (!contacts && !this.animal && (gaitShape[name] || standing)) {
      this.toRest();
      contacts = new GroundContacts(this.rig, name === 'crawl', this.ownAnkles);
      this.contacts.set(id, contacts);
    }
    const previous = this.footwork.far.get(id);
    if (contacts && previous && previous.owner !== this && time !== undefined && time - previous.time <= 0.3) {
      const left = previous.contacts.contact(0),
        right = previous.contacts.contact(1);
      if (left && right) contacts.inherit(phase, [left, right]);
    }
    this.load(pose, instance, layers, phase, style);
    const animalGait = contactGait(this.fourLegs, name),
      stride = cadenceStride(animalGait, scale, speed, style?.stepRate),
      run = /run|sprint|flee/.test(name) ? 1 : 0;
    if (this.animal && layers?.animal?.airborne) {
      // Leap, flight or cling: the paws follow the pose instead of staying planted on the floor below.
      this.paws.get(id)?.reset();
      this.footwork.animalContacts.delete(id);
      // A landing bird meets the ground with its soles, not its shins.
      if (layers.animal.own) this.ground(style);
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
      else paws.hold(dt, this.groundedAnimal, false, name === 'idle' && !!this.traits?.raisesFoot);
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
    if (layers?.technique)
      (this.strike ??= new StandingStrike(
        this.rig,
        this.sole,
        this.strikeCare,
        this.hands,
      )).apply(layers);
    // Humans always keep the sole correction; large authored quadrupeds retain it after paw/contact pose layers.
    // A falling heavy body is already fitted to the floor as a whole in its atlas; its tilted soles say nothing.
    if (
      (!this.animal && !(layers?.heavyBody && !standing && !gaitShape[name])) ||
      this.pawSoles.length ||
      (this.groundedAnimal && (gaitStyles[name] || standingClips.has(name)))
    ) {
      this.ground(style, this.animal ? layers?.animal?.own : 0);
      // The feet have just set the height of the body: the fists come back to the floor under it.
      if (layers?.knuckle) this.knuckleArms(layers.knuckle);
    }
    this.store(pose, instance);
  }
  /** Ground the drawn soles after pose layers. Heavy locomotion fits each leg
   * independently, retaining its steady pelvis instead of bobbing the whole body. */
  private ground(style?: GaitStyle, settle = 0): void {
    const { hip, footL, footR } = this.rig;
    // Preserve the model's additional clearance at the weighted shoe edge.
    const view = this.traits,
      soleClearance = view?.soleClearanceM ?? 0;
    if (hip && this.pawSoles.length) {
      let bottom = Infinity;
      for (const { node, points } of this.pawSoles)
        for (const point of points) bottom = Math.min(bottom, this.point.copy(point).applyMatrix4(node.matrixWorld).y);
      const deficit = this.frame.matrixWorld.elements[13] - bottom,
        // Check the drawn paws and keep their swing clearance; a crouching bird also comes down onto its folded legs.
        delta = deficit > 0 ? deficit : deficit * settle;
      if (Math.abs(delta) > 1e-4) {
        hip.position.y += delta / this.scale.setFromMatrixScale(hip.parent!.matrixWorld).y;
        updateWorldTranslation(hip);
      }
      return;
    }
    if (!hip || !footL || !footR || !this.sole) return;
    const floor = this.frame.matrixWorld.elements[13] + soleClearance;
    let deficit = 0;
    for (const [side, foot] of [footL, footR].entries()) {
      let footDeficit = this.footRise?.(side, foot.matrixWorld, floor) ?? 0;
      if (this.solePoints)
        for (const point of this.solePoints[side])
          footDeficit = Math.max(footDeficit, floor - this.point.copy(point).applyMatrix4(foot.matrixWorld).y);
      else
        for (const x of [-0.05, 0.085])
          footDeficit = Math.max(footDeficit, floor - this.point.set(x, -this.sole, 0).applyMatrix4(foot.matrixWorld).y);
      const ownLeg = this.footRise || style?.pelvisHeight !== undefined || view?.legSoles;
      if (ownLeg && footDeficit > 1e-4) {
        const leg = (this.soleLegs[side] ??= new LimbIK(
          side ? this.rig.legR : this.rig.legL,
          side ? this.rig.shinR : this.rig.shinL,
          foot,
        ));
        foot.getWorldQuaternion(this.rotation);
        this.point.setFromMatrixPosition(foot.matrixWorld).y += footDeficit;
        this.scale.set(1, 0, 0).transformDirection(this.frame.matrixWorld);
        const ankle = this.point.y;
        leg.solve(this.point, this.scale, this.rotation, 1, true);
        // A short shin cannot fold any further: what it leaves under the road lifts the pelvis.
        if (view?.legSoles) deficit = Math.max(deficit, ankle - foot.matrixWorld.elements[13]);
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
      // The LOW hold must never borrow a neighbouring pose at a strike key.
      !(input.layers?.technique && (Math.abs(input.layers.attack! - 0.28) < 0.018 || input.layers.attack === 0.5)) &&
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
    const result = this.holdPalms(id, poses, input, this.solve(id, poses, input));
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
  /** Bearing palms of a crawl or a rise keep their place on the road. */
  private holdPalms(id: number, poses: CrowdPosePalette, input: CrowdPresentation, drawn: number): number {
    const { frame, blend, instance, time, procedural = true } = input,
      clip = input.contactClip ?? input.clip;
    if (!poses.clip.palms || this.animal || !procedural || !palmClips.has(clip)) return drawn;
    let palms = this.footwork.palms.get(id);
    if (!palms) this.footwork.palms.set(id, (palms = new PalmContacts()));
    const row = drawn === frame ? poses.correct(id, frame, blend[0], blend[1], () => {}) : drawn;
    blend[1] = 1;
    poses.amend(row, pose => palms.apply(pose, poses.clip, instance, clip, time));
    return row;
  }
  private solve(id: number, poses: CrowdPosePalette, input: CrowdPresentation): number {
    const { frame, blend, phase, instance, scale, speed, time, near, layers, style, procedural = true } = input;
    const clip = input.contactClip ?? input.clip;
    this.heavy = procedural && layers?.heavyBody ? this.footwork.heavy(id, time) : undefined;
    this.heavyTime = time;
    if (this.heavy) {
      this.heavy.fall = heavyFall(layers?.heavyClip);
      this.heavy.laid = clip === 'get-up' ? 1 - ease(0.02, 0.14, phase) : undefined;
    }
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
    // A body on a borrowed rig (a coarser level of detail) has no traits here: its clip says whether it kneels.
    const kneeling = clip === 'crawl' && (!!poses.clip.kneeCrawl || !!this.traits?.kneeCrawl);
    if (kneeling) return this.kneelingRow(id, poses, input);
    const grounded =
      !this.animal &&
      !!this.reach &&
      (!!gaitStyles[clip] || standingClips.has(clip) || !!layers?.heavyGait) &&
      !layers?.heavyAir &&
      !this.heavy?.fall;
    if (layers?.heavyAir || this.heavy?.fall) this.footwork.states.delete(id);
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
        contacts = new GroundContacts(this.rig, clip === 'crawl', this.ownAnkles);
        this.contacts.set(id, contacts);
      }
      contacts.inherit(phase, [state.contacts.contact(0), state.contacts.contact(1)]);
      this.footwork.states.delete(id);
      state = undefined;
    }
    if (want || state) {
      state ??= this.startFootwork(id, clip, phase, time, speed);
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
      const row = poses.correct(
        id,
        frame,
        blend[0],
        blend[1],
        pose => this.correct(id, pose, instance, phase, clip, scale, speed, layers, time, style, input.contactPhase),
        // The infected elephant's and gorilla's big signature rotations are added on the atlas frame, then blended: added after
        // the blend they would stack on the outgoing pose, which already holds them, at every change of row.
        !!this.traits?.heavyTread || !!layers?.knuckle?.move,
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
  /** A crawl on the knees keeps its authored contacts under the usual reaction layers. */
  private kneelingRow(id: number, poses: CrowdPosePalette, { frame, blend, phase, instance, layers, style }: CrowdPresentation): number {
    this.footwork.states.delete(id);
    this.footwork.far.delete(id);
    this.reset(id);
    if (!layers && blend[1] >= 1) return frame;
    const row = poses.correct(id, frame, blend[0], blend[1], pose => {
      if (!layers) return;
      const view = this.traits,
        elbows = poses.clip.kneeCrawl?.straight && elbowHeights(pose, poses.clip);
      // The crawl rows own the spine and the pelvis height: the upright hunch would push the knees and palms into the road.
      const own = view?.crouched;
      this.load(pose, instance, own ? { ...layers, lean: 0, roll: 0, maxBodyLean: undefined } : layers, phase, own ? undefined : style);
      this.store(pose, instance);
      if (elbows) raisePalms(pose, poses.clip, elbows);
      else bracePalms(pose, poses.clip);
    });
    blend[1] = 1;
    return row;
  }
  /** Late in a get-up the soles settle onto the floor (the pelvis lowers by the remaining gap). */
  private settleGetUp(id: number, poses: CrowdPosePalette, input: CrowdPresentation): number {
    const { frame, blend, phase, instance, layers, style } = input;
    const settle = Math.min(1, (phase - 0.8) / 0.15);
    const row = poses.correct(id, frame, blend[0], blend[1], pose => {
      if (!layers) {
        // Lowered as a whole. Taken apart into its joints, a row between two others would tip the shoes: its shins are sheared.
        let gap = Infinity;
        for (const [side, foot] of [this.rig.footL!, this.rig.footR!].entries()) {
          const joint = this.world[0].fromArray(pose, this.nodes.indexOf(foot) * 16);
          if (this.solePoints) for (const point of this.solePoints[side]) gap = Math.min(gap, this.point.copy(point).applyMatrix4(joint).y);
          else for (const x of [-0.05, 0.085]) gap = Math.min(gap, this.point.set(x, -this.sole!, 0).applyMatrix4(joint).y);
        }
        for (const [i, name] of this.partNames.entries()) if (name !== 'root') pose[i * 16 + 13] -= gap * settle;
        return;
      }
      this.load(pose, instance, layers, phase, style);
      let bottom = Infinity;
      for (const [side, foot] of [this.rig.footL!, this.rig.footR!].entries()) {
        if (this.solePoints)
          for (const point of this.solePoints[side]) bottom = Math.min(bottom, this.point.copy(point).applyMatrix4(foot.matrixWorld).y);
        else for (const x of [-0.05, 0.085]) bottom = Math.min(bottom, this.point.set(x, -this.sole!, 0).applyMatrix4(foot.matrixWorld).y);
      }
      this.rig.hip.position.y +=
        ((this.frame.matrixWorld.elements[13] - bottom) * settle) / this.scale.setFromMatrixScale(this.rig.hip.parent!.matrixWorld).y;
      updateWorldTranslation(this.rig.hip);
      this.store(pose, instance);
    });
    blend[1] = 1;
    return row;
  }
  private gaitStyle(clip: string, speed: number) {
    // A walking stance cannot be kept at a run: the leg hangs stretched behind and then whips forward.
    return gaitStyles[clip === 'infected-frail' && speed > 2.6 ? 'infected-lurch' : clip];
  }
  /** A newly visible figure plants at its currently drawn foot positions (or the far solver's contacts). */
  private startFootwork(id: number, clip: string, phase: number, time: number, speed: number): Footwork {
    const previous = this.footwork.far.get(id);
    const far = previous && time - previous.time <= 0.3 ? previous.contacts : undefined,
      left = far?.contact(0),
      right = far?.contact(1);
    // A newly visible figure plants at its currently drawn foot positions.
    // Blending that first solve lets those contacts slide before they lock.
    this.toRest();
    const state: Footwork = {
      contacts: new CourierGroundContacts(this.rig, this.rig.hip.parent!, clip === 'crawl', this.ownAnkles),
      owner: this,
      time,
      weight: 1,
      active: 0,
      run: this.gaitStyle(clip, speed)?.run ?? 0,
      stance: this.gaitStyle(clip, speed)?.stance ?? 0.55,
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
      gait = this.gaitStyle(clip, speed),
      // During a close strike, use the solver's one-foot turn and drift steps for
      // small ring corrections. The sprint cycle would release both shoes.
      moving = !!gait && speed > (layers?.strikeStep !== undefined ? 1.65 : 0.06);
    // Walk/run clip switches blend the gait shape (stance, knee flex) over ~0.15 s instead of jumping.
    if (gait) {
      const k = 1 - Math.exp(-dt / 0.15);
      state.run += (gait.run - state.run) * k;
      state.stance += (gait.stance - state.stance) * k;
    }
    const row = poses.correct(id, frame, blend[0], blend[1], pose => {
      this.load(pose, instance, layers, phase, style);
      const stride = moving ? cadenceStride(clip, scale, speed, style?.stepRate) : 0,
        highStep = footwork.run > 0.5 ? this.highStep : undefined;
      // load() and layer() have already refreshed the complete rig.
      // An optional style with cleared fields must retain the shared defaults.
      footwork.contacts.update(
        moving ? phase : 0,
        stride,
        footwork.run,
        footwork.weight,
        moving ? speed : 0,
        dt,
        {
          ...style,
          widen: style?.widen ?? (moving ? undefined : this.traits?.wideStance),
          kneeOut: style?.kneeOut ?? (this.traits?.wideStance && !moving ? 0.3 : undefined),
          // A dragging walker keeps the back shoe down until the front one has landed.
          stance: style?.stance ?? (!footwork.run && this.traits?.legSoles ? 0.68 : footwork.stance),
          knee: style?.knee ?? (highStep ? 1.38 : gait?.knee),
          maxSwing: style?.maxSwing ?? 0.4,
          softSteps: this.traits?.softSteps,
          highStep: style?.highStep ?? highStep,
          ...this.soleRoll,
        },
        true,
        input.travel,
      );
      if (layers?.technique)
        (this.strike ??= new StandingStrike(
          this.rig,
          this.sole,
          this.strikeCare,
          this.hands,
        )).apply(layers, footwork.contacts);
      this.ground(style);
      if (layers?.knuckle) this.knuckleArms(layers.knuckle);
      this.store(pose, instance);
      if (poses.clip.softShins) easeShins(pose, poses.clip);
    }, !!layers?.knuckle?.move);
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
