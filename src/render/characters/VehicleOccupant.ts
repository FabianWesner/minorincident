import { courierFace } from './courierFace';
import { faceElevation } from './facialMotion';
import { Emotion } from './emotion/model';
import { packFace } from './emotion/faces';
import { HeadTurn, speakerTurn } from './motion/gaze';
import {
  AnimationMixer,
  BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshLambertNodeMaterial,
  Quaternion,
  Vector3,
  type AnimationAction,
  type Object3D,
  type Vector4,
} from 'three/webgpu';
import { batchRigidParts } from './batchRigidParts';
import { courierBones, driveHelpers, type CourierBones } from './CourierRig';
import type { EntitySnapshot } from '../../sim/world/types';
import { passengerModel } from './passengers';
import { loadSurvivor, tierGearOf, displayTier, type TierGear } from './wardrobe';
import { disposeCharacter, type CharacterRig } from './rig';
import { characterNodes } from '../../data/survivor';
import type { Materials } from '../Materials';
import { retargetClip, sampleClip } from './clips';
import { LimbIK } from './LimbIK';
import type { AssetRegistry } from '../assets/registry';
import { prepareCivilianRig } from '../npc/prepareCivilianGeometry';
import { livingStencil } from './figureStencil';
import { talkClip } from '../npc/talkingNpc';
import { idleOffset } from '../npc/waitingIdle';
import { assetView } from '../../assets/viewTraits';

/** A seated render copy; its hidden simulation actor continues to own boarding and exits. */
export class VehicleOccupant extends Group {
  private readonly portrait?: Vector4;
  private emotion?: Emotion;
  private readonly gaze = new HeadTurn();
  private readonly hip: Object3D;
  private readonly bones?: CourierBones;
  private readonly rig: CharacterRig;
  private readonly arms: LimbIK[];
  private readonly point = new Vector3();
  private readonly pole = new Vector3();
  private readonly orientation = new Quaternion();
  private readonly parentRotation = new Quaternion();
  private readonly seatRotation = new Quaternion();
  private readonly matrixPosition = new Vector3();
  private readonly matrixScale = new Vector3();
  private readonly inverseParent = new Matrix4();
  private readonly grip = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  private readonly torso: Object3D;
  private readonly torsoRest = new Quaternion();
  readonly handGapM = [0, 0];
  private readonly hand = new Vector3();
  private readonly hipOffset = new Vector3();
  private speechMixer?: AnimationMixer;
  private speechAction?: AnimationAction;
  private speechClip?: string;
  /** Sits there as part of the place, nobody of the simulation. */
  scenery = false;
  private seatedPitch?: number;
  private readonly speechActions = new Map<string, AnimationAction>();
  private constructor(
    readonly actorId: number,
    readonly asset: string,
    readonly model: Object3D,
    private readonly ownsModel = false,
    private readonly tierGear?: TierGear,
  ) {
    super();
    this.add(model);
    this.portrait = model.getObjectByName('skin_body')?.userData.variant;
    sampleClip(model, 'npc-sit', 0);
    this.bones = courierBones(model);
    this.rig = Object.fromEntries(characterNodes.map(name => [name, model.getObjectByName(name)!])) as CharacterRig;
    this.hip = model.getObjectByName('hip')!;
    this.torso = model.getObjectByName('torso')!;
    this.torsoRest.copy(this.torso.quaternion);
    this.arms = (['L', 'R'] as const).map(
      side =>
        new LimbIK(model.getObjectByName(`arm${side}`)!, model.getObjectByName(`foreArm${side}`)!, model.getObjectByName(`hand${side}`)!),
    );
    model.updateMatrixWorld(true);
    // The civilian's standing fit lives on the model root. Seat offsets are in
    // this group's metres, so retain that scale when bringing the hip to zero.
    this.hipOffset.copy(this.hip.getWorldPosition(this.point));
    this.worldToLocal(this.hipOffset);
    model.position.sub(this.hipOffset);
  }
  static async load(
    registry: AssetRegistry,
    actorId: number,
    asset: string,
    materials: Materials,
    low = false,
    actor?: EntitySnapshot,
  ): Promise<VehicleOccupant> {
    const courierBody = assetView(asset)?.courierBody;
    if (courierBody) {
      const model = await loadSurvivor(registry, courierBody, low, false);
      const body = model.getObjectByName('skin_body') as Mesh;
      const map = (body.material as import('three').MeshBasicMaterial).map;
      const material = map
        ? materials.fromTexture(`vehicle:${asset}`, map, undefined, undefined, () => courierFace(materials).surface(map, courierBody))
        : materials.fromVertexColors(`vehicle:${asset}`);
      // Seated bodies share ordinary scene depth with their cab. Only the
      // on-foot courier can use the hull x-ray.
      material.movingFigure.value = 1;
      material.userData.sharedPalette = true;
      livingStencil(material);
      const gear = tierGearOf(model);
      if (!gear) throw new Error('Missing seated survivor outfit on ' + asset);
      const skin = gear.mesh;
      for (const source of Array.isArray(skin.material) ? skin.material : [skin.material]) source.dispose();
      skin.material = material;
      return new VehicleOccupant(actorId, asset, model, true, gear);
    }
    const passenger = passengerModel(registry, materials, asset, low, actorId, actor);
    if (passenger) return new VehicleOccupant(actorId, asset, await passenger, true);
    const model = await registry.loadAsset(asset, 'lod1');
    // Match the on-foot body size and restore sitting/lying exports before
    // sampling the common seated clip. Otherwise the vehicle copy uses a
    // different body frame (or applies a second sitting pose).
    prepareCivilianRig(model as Group, asset);
    // Registry clones share their source resources; batching owns copies only.
    // Textured figures (registry atlas route) keep the registry's shared textured material, exactly as on foot; recolouring them to
    // plain swatches made them pale. Only untextured parts take the vertex-colour route below.
    const textured = (m: import('three').Material) => !!(m as import('three').MeshStandardMaterial).map;
    model.traverse(node => {
      if (node instanceof Mesh) {
        node.geometry = node.geometry.clone();
        if ((Array.isArray(node.material) ? node.material : [node.material]).some(textured)) {
          for (const m of Array.isArray(node.material) ? node.material : [node.material])
            (m as import('../PaletteMaterial').PaletteMaterial).movingFigure.value = 1;
          return;
        }
        const copy = (m: import('three').Material) =>
          new MeshLambertNodeMaterial({ color: (m as import('three').MeshStandardMaterial).color });
        node.material = Array.isArray(node.material) ? node.material.map(copy) : copy(node.material);
      }
    });
    const material = materials.fromVertexColors(`vehicle:${asset}`);
    material.movingFigure.value = 1;
    material.userData.sharedPalette = true;
    batchRigidParts(model, characterNodes, material, source => (source as import('three').MeshStandardMaterial).color);
    model.traverse(node => {
      if (
        !(node instanceof Mesh) ||
        node.material === material ||
        (Array.isArray(node.material) ? node.material : [node.material]).some(textured)
      )
        return;
      const source = Array.isArray(node.material) ? node.material[0] : node.material;
      const color = (source as MeshLambertNodeMaterial).color.toArray(),
        count = node.geometry.getAttribute('position').count,
        colors = new Float32Array(count * 3);
      // Skinned palette pieces retain their authored paint (e.g. red firefighter helmets).
      const authored = node.geometry.getAttribute('color');
      for (let i = 0; i < count; i++)
        for (let c = 0; c < 3; c++) colors[i * 3 + c] = color[c] * (authored ? authored.getComponent(i, c) : 1);
      node.geometry.setAttribute('color', new BufferAttribute(colors, 3));
      for (const m of Array.isArray(node.material) ? node.material : [node.material]) m.dispose();
      node.material = material;
    });
    return new VehicleOccupant(actorId, asset, model, true);
  }
  dispose(): void {
    this.speechMixer?.stopAllAction();
    this.speechMixer?.uncacheRoot(this.model);
    if (this.ownsModel) disposeCharacter(this.model as Group);
    this.removeFromParent();
  }
  /** Coach seats can keep a fixed body pose while their passengers blink. */
  express(seconds: number, talking: boolean, voice?: number): void {
    if (!this.portrait) return;
    const face = (this.emotion ??= new Emotion(this.actorId)).update({ time: seconds, health: 1, talking });
    this.portrait.w = (this.portrait.w % 512) + packFace(face, seconds, talking, voice);
  }
  /** Existing upper-body gesture on a seated passenger; legs stay in their seat pose. */
  speak(seconds?: number, toward?: Object3D): void {
    if (seconds === undefined) {
      if (this.speechAction?.isRunning()) this.speechAction.stop();
      if (this.seatedPitch !== undefined) this.rig.head.rotation.set(0, 0, this.seatedPitch, 'YXZ');
      return;
    }
    this.speechMixer ??= new AnimationMixer(this.model);
    const name = talkClip(this.actorId, seconds * 60);
    if (this.speechClip !== name) {
      this.speechAction?.stop();
      let action = this.speechActions.get(name);
      if (!action) {
        const clip = retargetClip(this.model, name);
        clip.tracks = clip.tracks.filter(track => /^(head|arm[LR]|foreArm[LR]|hand[LR])\./.test(track.name));
        action = this.speechMixer.clipAction(clip);
        this.speechActions.set(name, action);
      }
      this.speechAction = action.reset().play();
      this.speechClip = name;
    }
    if (!this.speechAction!.isRunning()) this.speechAction!.reset().play();
    this.speechMixer.setTime(seconds + idleOffset(this.actorId));
    // The mixer can skip writing an unchanged key on repeated draws.
    // Reconstruct the local gaze each time so a turn never accumulates.
    if (this.seatedPitch !== undefined) {
      const beat = seconds + idleOffset(this.actorId);
      this.rig.head.rotation.set(0, 0.1 * Math.sin(beat * 1.5), this.seatedPitch + 0.035 * Math.sin(beat * 3), 'YXZ');
    }
    if (toward && this.rig.head) {
      this.updateWorldMatrix(true, true);
      toward.updateWorldMatrix(true, false);
      this.point.setFromMatrixPosition(toward.matrixWorld);
      this.worldToLocal(this.point);
      this.hand.setFromMatrixPosition(this.rig.head.matrixWorld);
      this.worldToLocal(this.hand);
      const yaw = -Math.atan2(this.point.z - this.hand.z, this.point.x - this.hand.x);
      this.rig.head.rotation.y = this.gaze.sample(seconds, speakerTurn(yaw), toward);
    }
  }
  /** Hip at the seat node, both shoes forward in the footwell; drivers grip the authored wheel. */
  pose(seat: Object3D, wheel?: Vector3, fit = 1, driverLean = -0.5, driverSlide = 0.2, gearTier = 0): void {
    displayTier(this.tierGear, gearTier);
    // Compact car cushions/roofs are authored for smaller seated figures than the standing hero.
    this.scale.setScalar(fit);
    seat.updateWorldMatrix(true, false);
    this.parent!.updateWorldMatrix(true, false);
    this.parent!.matrixWorld.decompose(this.matrixPosition, this.parentRotation, this.matrixScale);
    seat.matrixWorld.decompose(this.matrixPosition, this.seatRotation, this.matrixScale);
    this.position.setFromMatrixPosition(seat.matrixWorld).applyMatrix4(this.inverseParent.copy(this.parent!.matrixWorld).invert());
    this.quaternion.copy(this.parentRotation).invert().multiply(this.seatRotation);
    if (wheel) this.position.x += Math.max(0, Math.min(driverSlide, wheel.x - this.position.x - 0.35 * fit)); // stay within the cushion
    this.torso.quaternion.copy(this.torsoRest);
    this.torso.rotateZ(wheel ? driverLean : -0.25);
    const elevation = this.model.userData.fieldResident ? faceElevation(this.asset) : this.rig.root.userData.faceElevation;
    if (elevation) {
      this.seatedPitch = -elevation - this.torso.rotation.z - this.hip.rotation.z;
      this.rig.head.rotation.set(0, 0, this.seatedPitch, 'YXZ');
    }
    this.updateWorldMatrix(true, true);
    for (let i = 0; i < 2; i++) {
      // Repeated renders can sample the same speech time. The mixer then keeps
      // its cached value, so don't overwrite the speaking arms with seated IK.
      if (!wheel && this.speechAction?.isRunning()) continue;
      if (wheel) {
        this.point.copy(wheel).add(new Vector3(-0.04, 0.025, i === 0 ? -0.12 : 0.12));
        this.point.applyMatrix4(this.parent!.matrixWorld);
      } else this.point.set(0.2, 0.1, i === 0 ? -0.11 : 0.11).applyMatrix4(this.matrixWorld);
      this.pole.set(0.15, -0.8, i === 0 ? -0.3 : 0.3).transformDirection(this.parent!.matrixWorld);
      this.orientation.copy(this.parentRotation).multiply(this.grip);
      this.arms[i].solve(this.point, this.pole, this.orientation, 1, true);
      this.handGapM[i] = this.hand.setFromMatrixPosition(this.arms[i].end.matrixWorld).distanceTo(this.point);
    }
    if (this.bones) driveHelpers(this.rig, this.bones);
  }
}
