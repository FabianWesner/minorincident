import { Euler, Group, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { LimbIK } from './LimbIK';
import { assetView, assetViewTraits, type AssetViewTraits } from '../../assets/viewTraits';

/** Stock/tube clearance at the courier's dominant shoulder (world metres). */
export const gunHoldOffset = (assetId: string): number => assetView(assetId)?.gunHoldOffset ?? 0.06;
/** Fitted to the chibi arm span: fore-end contact relative to the trigger grip,
 * +X barrel, +Y up. Crowd weapons rotate this contact into their +Z barrel frame below. */
export interface LongGunHold {
  scale: number;
  /** The heroine's own gun scale when it differs from the crowd's `scale`: full authored size, as in the motion workbench. */
  courierScale?: number;
  elbowOut?: number;
  stockFit?: NonNullable<AssetViewTraits['courierHold']>['stockFit'];
  cheekRoll?: number;
  pumpStroke?: number;
  support: [number, number, number];
  stance: number;
  reach: number;
  drop: number;
  lateral: number;
  protract?: number;
}
export const longGunHolds: Record<string, LongGunHold> = Object.fromEntries(
  Object.entries(assetViewTraits).flatMap(([id, traits]) => (traits.longGunHold ? [[id, traits.longGunHold]] : [])),
);
const COURIER_SUPPORT_EASE = 1;
/** A fitted third-person hold takes precedence over the shared grip with courier scaling. */
export const courierGunHold = (assetId: string, firstPerson = false, raised = 1): LongGunHold | undefined => {
  const hold = longGunHolds[assetId];
  if (firstPerson || hold?.courierScale === undefined) return hold;
  const fit = assetView(assetId)?.courierHold;
  if (fit) return { ...fit, scale: hold.courierScale, drop: fit.carryDrop + (fit.drop - fit.carryDrop) * raised, cheekRoll: fit.cheekRoll * raised };
  // The chibi arm span does not grow with the gun: keep the support hand where it was (world metres) while the gun is bigger.
  const keep = (hold.scale / hold.courierScale) * COURIER_SUPPORT_EASE;
  return { ...hold, scale: hold.courierScale, support: [hold.support[0] * keep, hold.support[1], hold.support[2]] };
};
/** The gunner on the mounted minigun: right hand on the right spade grip, the support hand on the left one (axes of the support offset
 * are the right-hand socket's), body square to the aim. Tuned in the Scene Lab close-ups of `l10-minigun-gunner`. */
export const mountedGunHold: LongGunHold = { scale: 1, support: [0, 0, -0.34], stance: 0, reach: 0.5, drop: 0.12, lateral: 0.17 };
/** Same authored grips as the courier, rotated from +X into crowd prop +Z. */
export const crowdGunHolds: Record<string, LongGunHold> = Object.fromEntries(
  Object.entries({ rifle: 'wpn.assault-rifle', hmg: 'wpn.machine-gun', shotgun: 'wpn.shotgun', 'hunting-rifle': 'wpn.hunting-rifle' }).map(
    ([prop, asset]) => {
      const hold = longGunHolds[asset];
      return [prop, { ...hold, support: [-hold.support[2], hold.support[1], hold.support[0]] }];
    },
  ),
);

/** Two-handed low ready keeps the barrel forward, clear of the road. */
export const gunCarryElevation = (assetId: string): number =>
  assetView(assetId)?.courierHold?.carryPitch ?? (longGunHolds[assetId] ? -0.18 : -0.75);

/** Last upper-body layer: firing/carry grips independent of the animated gait.
 * +X is the asset barrel direction; crowd props use +Z instead. */
export class GunAim {
  private readonly arm: LimbIK;
  private readonly shoulderFrames: Object3D[] = [];
  private readonly supportArm?: LimbIK;
  private readonly supportTarget = new Vector3();
  private readonly contact = new Vector3();
  private readonly actualContact = new Vector3();
  private supportGap = 0;
  private readonly palmOffset = new Vector3();
  private readonly supportRotation = new Quaternion();
  private readonly roll = new Quaternion();
  private readonly gaze = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly target = new Vector3();
  private readonly direction = new Vector3();
  private readonly scale = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly barrelFrame = new Quaternion();
  private readonly gunAngles = new Euler(0, 0, 0, 'YXZ');
  private readonly barrel = new Vector3(1, 0, 0);
  private readonly torsoRotation = new Quaternion();
  private readonly parentRotation = new Quaternion();
  private readonly torsoAngles = new Euler(0, 0, 0, 'YXZ');
  private readonly pole = new Vector3(0, -1, 0);
  private readonly worldPosition = new Vector3();
  private readonly worldScale = new Vector3();
  /** The caller has refreshed this chain; Three's world getters would walk
   * every ancestor again for each shoulder, grip and head read. */
  private worldQuaternion(node: Object3D, target: Quaternion): Quaternion {
    node.matrixWorld.decompose(this.worldPosition, target, this.worldScale);
    return target;
  }
  constructor(
    private readonly upper: Object3D,
    middle: Object3D,
    end: Object3D,
    private readonly torso?: Object3D,
    support?: [Object3D, Object3D, Object3D],
    private readonly sockets?: [Object3D, Object3D],
    private readonly head?: Object3D,
    private readonly faceElevation = 0,
  ) {
    this.arm = new LimbIK(upper, middle, end);
    if (support) {
      this.supportArm = new LimbIK(...support);
      // The skin rig has spine/chest/clavicle joints between torso and arms.
      // Its gait swing must not pull either shoulder away from a rigid grip.
      for (const arm of [upper, support[0]])
        for (let node = arm.parent; node && node !== torso; node = node.parent) {
          if (!this.shoulderFrames.includes(node)) this.shoulderFrames.push(node);
        }
    }
  }
  private fitted = false;
  private rightZ = 0;
  private leftZ = 0;
  private readonly triggerPosition = new Vector3();
  private readonly triggerRest = new Quaternion();
  private readonly triggerRotation = new Quaternion();
  /** Restore the rig before the next animation, including on unequip and view changes. */
  resetGrip(): void {
    if (!this.fitted || !this.supportArm || !this.sockets) return;
    this.upper.position.z = this.rightZ;
    this.supportArm.upper.position.z = this.leftZ;
    this.sockets[0].position.copy(this.triggerPosition);
    this.sockets[0].quaternion.copy(this.triggerRest);
    this.fitted = false;
  }
  /** Bring the shoulders apart along the clavicles without stretching either arm.
   * Roll the wrist around the pistol grip and counter-rotate the socket to keep the barrel upright. */
  private fitStock(fit: NonNullable<LongGunHold['stockFit']>, axis: Vector3): void {
    if (!this.supportArm || !this.sockets) return;
    this.fitted = true;
    this.rightZ = this.upper.position.z;
    this.leftZ = this.supportArm.upper.position.z;
    this.upper.position.z += fit.shoulderSlide;
    this.supportArm.upper.position.z -= fit.shoulderSlide;
    const trigger = this.sockets[0];
    this.triggerPosition.copy(trigger.position);
    this.triggerRest.copy(trigger.quaternion);
    this.triggerRotation.setFromAxisAngle(axis, fit.triggerRoll);
    trigger.quaternion.copy(this.triggerRotation).invert();
    trigger.position.sub(this.palmOffset.fromArray(fit.palm).applyQuaternion(trigger.quaternion));
  }
  apply(
    direction: { x: number; z: number },
    barrelAxis = this.barrel,
    elevation = 0,
    reach = 0.995,
    turnTorso = true,
    lateral = 0,
    hold?: LongGunHold,
    firstPerson = false,
    riderWeight?: number,
  ): void {
    this.resetGrip();
    if (hold?.stockFit) this.fitStock(hold.stockFit, barrelAxis);
    if (!firstPerson) {
      if (hold) for (const node of this.shoulderFrames) node.quaternion.identity();
      if ((turnTorso || hold) && this.torso?.parent) {
        this.torso.updateWorldMatrix(true, true);
        this.torsoAngles.setFromQuaternion(this.worldQuaternion(this.torso, this.torsoRotation), 'YXZ');
        // A bladed stance brings the support shoulder forward without stretching either arm.
        this.torsoAngles.y = -Math.atan2(direction.z, direction.x) - (hold?.stance ?? 0);
        if (hold) {
          this.torsoAngles.x = 0;
          this.torsoAngles.z = 0;
        }
        this.torsoRotation.setFromEuler(this.torsoAngles);
        this.worldQuaternion(this.torso.parent, this.parentRotation).invert().multiply(this.torsoRotation);
        this.torso.quaternion.copy(this.parentRotation);
        this.torso.updateWorldMatrix(false, true);
      }
    }
    if (hold?.protract && this.supportArm) this.protract(direction, hold.protract);
    this.upper.updateWorldMatrix(true, true);
    this.direction.set(direction.x * Math.cos(elevation), Math.sin(elevation), direction.z * Math.cos(elevation)).normalize();
    const length = this.arm.middle.position.length() + this.arm.end.position.length();
    this.upper.matrixWorld.decompose(this.worldPosition, this.parentRotation, this.scale);
    const scale = this.scale.y;
    // 99.5% reach leaves a small natural elbow bend (< 10 degrees), below the shoulder.
    this.target
      .setFromMatrixPosition(this.upper.matrixWorld)
      .addScaledVector(this.direction, length * scale * (hold ? hold.reach - (0.995 - reach) : reach));
    const offset = hold?.lateral ?? lateral;
    this.target.x -= direction.z * offset;
    this.target.z += direction.x * offset;
    if (hold) {
      if (firstPerson) {
        // The first-person body pitches with the camera: a fitted stock drop follows the camera up axis, not world up.
        const horizontal = Math.hypot(direction.x, direction.z) || 1,
          hx = direction.x / horizontal,
          hz = direction.z / horizontal,
          sin = Math.sin(elevation),
          cos = Math.cos(elevation);
        this.target.x += hx * sin * hold.drop;
        this.target.y -= cos * hold.drop;
        this.target.z += hz * sin * hold.drop;
      } else this.target.y -= hold.drop;
    }
    // A forward vector alone leaves roll undefined near the reverse heading.
    // Build pitch/yaw with a stable up axis for a fitted grip or first-person aim; map the prop's barrel axis.
    if (hold || firstPerson || riderWeight !== undefined) {
      this.gunAngles.set(0, -Math.atan2(direction.z, direction.x), elevation);
      this.rotation.setFromEuler(this.gunAngles).multiply(this.barrelFrame.setFromUnitVectors(barrelAxis, this.barrel));
    } else this.rotation.setFromUnitVectors(barrelAxis, this.direction);
    // Tuck the stock inside the trigger arm. The support elbow still hangs below its hand.
    if (hold?.elbowOut) this.pole.set(-direction.z * hold.elbowOut, -1, direction.x * hold.elbowOut);
    const wrist = this.fitted ? this.triggerRotation.premultiply(this.rotation) : this.rotation;
    // The handlebar wrist points up. Blend the reach from that grip, keeping
    // the pistol pointed down and forward throughout the draw and return.
    if (riderWeight !== undefined && riderWeight < 1)
      this.target.lerp(this.contact.setFromMatrixPosition(this.arm.end.matrixWorld), 1 - riderWeight);
    this.arm.solve(this.target, this.pole, wrist, 1, true);
    // Keep the steering arm and seated spine on the bike. Let the rider look
    // into the shot without turning her neck past the shoulder.
    if (riderWeight !== undefined && this.head?.parent && this.torso) {
      this.torsoAngles.setFromQuaternion(this.worldQuaternion(this.torso, this.torsoRotation), 'YXZ');
      const yaw = this.torsoAngles.y;
      const delta = -Math.atan2(direction.z, direction.x) - yaw;
      const look = Math.max(-1.15, Math.min(1.15, Math.atan2(Math.sin(delta), Math.cos(delta))));
      this.gaze.setFromAxisAngle(this.up, yaw + look * riderWeight);
      this.head.quaternion.copy(this.worldQuaternion(this.head.parent, this.parentRotation).invert()).multiply(this.gaze);
      this.head.rotateZ(-this.faceElevation - 0.12 * (1 - riderWeight));
    }
    if (hold?.elbowOut) this.pole.set(0, -1, 0);
    if (hold && this.supportArm && this.sockets) {
      const [trigger, support] = this.sockets;
      this.supportTarget.fromArray(hold.support).multiplyScalar(hold.scale).applyMatrix4(trigger.matrixWorld);
      this.contact.copy(this.supportTarget);
      this.supportRotation.copy(this.rotation).multiply(this.roll.setFromAxisAngle(barrelAxis, -Math.PI / 2));
      // Contact is the palm socket, rather than the wrist joint. Keep the palm
      // below the fore-end and the fingers outside its solid surface.
      this.supportArm.end.matrixWorld.decompose(this.worldPosition, this.parentRotation, this.scale);
      this.palmOffset.copy(support.position).multiply(this.scale).applyQuaternion(this.supportRotation);
      this.supportTarget.sub(this.palmOffset);
      this.supportArm.solve(this.supportTarget, this.pole, this.supportRotation, 1, true);
      this.supportGap = this.actualContact.setFromMatrixPosition(support.matrixWorld).distanceTo(this.contact);
      if (!firstPerson && this.head?.parent) {
        this.worldQuaternion(this.head.parent, this.parentRotation).invert();
        this.gaze.setFromAxisAngle(this.up, -Math.atan2(direction.z, direction.x));
        this.head.quaternion.copy(this.parentRotation).multiply(this.gaze);
        // This absolute orientation replaces the compensated clip gaze.
        if (hold.cheekRoll) this.head.rotateX(hold.cheekRoll);
        if (this.faceElevation) this.head.rotateZ(-this.faceElevation);
      }
    }
  }
  /** Swing the support clavicle forward about the vertical: the support
   * shoulder reaches the fore-end while the chest stays near the aim. */
  private protract(direction: { x: number; z: number }, angle: number): void {
    const clavicle = this.supportArm!.upper.parent;
    if (!clavicle || !this.shoulderFrames.includes(clavicle) || !clavicle.parent) return;
    clavicle.updateWorldMatrix(true, true);
    const shoulder = this.supportArm!.upper.getWorldPosition(this.target).sub(clavicle.getWorldPosition(this.contact));
    const sign = Math.sign(shoulder.z * direction.x - shoulder.x * direction.z) || 1;
    clavicle.getWorldQuaternion(this.torsoRotation).premultiply(this.roll.setFromAxisAngle(this.up, sign * angle));
    clavicle.quaternion.copy(clavicle.parent.getWorldQuaternion(this.parentRotation).invert().multiply(this.torsoRotation));
    clavicle.updateWorldMatrix(false, true);
  }
  get contactGap(): number {
    return this.supportGap;
  }
}

/** CPU rig mirror for the crowd's mutable pose row. Every child keeps its local
 * transform; the corrected matrices drive both GPU geometry and held props. */
export class CrowdGunAim {
  private readonly root = new Group();
  private readonly nodes: Object3D[];
  private readonly parents: number[];
  private readonly active: number[] = [];
  private readonly upperBody: number[] = [];
  private readonly parentInverses = new Map<number, Matrix4>();
  private readonly matrix = new Matrix4();
  private readonly parent = new Matrix4();
  private readonly aim: GunAim;
  private readonly armIK: Record<'L' | 'R', LimbIK>;
  private readonly shoulder = new Vector3();
  private readonly goal = new Vector3();
  private readonly frameQ = new Quaternion();
  private readonly forward = new Vector3(1, 0, 0);
  private readonly barrel = new Vector3(0, 0, 1);
  constructor(
    model: Object3D,
    private readonly parts: string[],
    faceElevation = 0,
  ) {
    this.nodes = parts.map(name => {
      const node = new Object3D();
      node.name = name;
      node.quaternion._onChange(() => {});
      return node;
    });
    this.parents = parts.map(name => {
      let parent = model.getObjectByName(name)?.parent;
      while (parent && !parts.includes(parent.name)) parent = parent.parent;
      return parent ? parts.indexOf(parent.name) : -1;
    });
    const torso = parts.indexOf('torso');
    for (let i = 0; i < parts.length; i++) {
      let ancestor = i;
      while (ancestor >= 0 && ancestor !== torso) ancestor = this.parents[ancestor];
      let parent = torso;
      while (parent >= 0 && parent !== i) parent = this.parents[parent];
      if (ancestor === torso) this.upperBody.push(i);
      if (ancestor === torso || parent === i) {
        this.active.push(i);
        if (this.parents[i] >= 0) this.parentInverses.set(this.parents[i], new Matrix4());
      } else {
        this.nodes[i].matrixAutoUpdate = false;
        this.nodes[i].matrixWorldAutoUpdate = false;
      }
    }
    model.updateWorldMatrix(true, true);
    this.nodes.forEach((node, i) => {
      (this.nodes[this.parents[i]] ?? this.root).add(node);
      const source = model.getObjectByName(parts[i])!;
      this.matrix.copy(source.matrixWorld);
      if (this.parents[i] >= 0)
        this.matrix.premultiply(this.parent.copy(model.getObjectByName(parts[this.parents[i]])!.matrixWorld).invert());
      this.matrix.decompose(node.position, node.quaternion, node.scale);
    });
    const arm = (side: string) =>
      new LimbIK(
        this.nodes[parts.indexOf('arm' + side)],
        this.nodes[parts.indexOf('foreArm' + side)],
        this.nodes[parts.indexOf('hand' + side)],
      );
    this.armIK = { L: arm('L'), R: arm('R') };
    this.aim = new GunAim(
      this.nodes[parts.indexOf('armR')],
      this.nodes[parts.indexOf('foreArmR')],
      this.nodes[parts.indexOf('handR')],
      this.nodes[parts.indexOf('torso')],
      ['armL', 'foreArmL', 'handL'].map(name => this.nodes[parts.indexOf(name)]) as [Object3D, Object3D, Object3D],
      [this.nodes[parts.indexOf('weaponSocketR')], this.nodes[parts.indexOf('weaponSocketL')]],
      this.nodes[parts.indexOf('head')],
      faceElevation,
    );
  }
  /** Small hand props (cup, phone): the elbow is bent, the hand rests at chest height in front of the body (`sip` 0) and a
   * cup-sized offset raises it to the mouth (`sip` 1). Offsets are in torso axes (+X forward, +Y up, +Z the figure's right) and
   * measured in arm lengths, so every body size gets the same pose. `socket` is the prop's offset from the hand (cup centre). */
  hold(pose: Float32Array, sip = 0, socket: [number, number, number] = [0, 0, 0], sipGrip?: Vector3, side: 'L' | 'R' = 'R'): void {
    const arm = this.armIK[side],
      sign = side === 'R' ? 1 : -1;
    this.load(pose);
    this.root.updateMatrixWorld(true);
    const torso = this.nodes[this.parts.indexOf('torso')],
      head = this.nodes[this.parts.indexOf('head')],
      upper = arm.upper;
    const length = (arm.middle.position.length() + arm.end.position.length()) * upper.getWorldScale(this.goal).y;
    torso.getWorldQuaternion(this.frameQ);
    upper.getWorldPosition(this.shoulder);
    const chest = new Vector3(0.55 * length, -0.12 * length, -0.14 * sign * length - socket[2] * 0.6);
    const mouth =
      sipGrip ??
      head
        .getWorldPosition(new Vector3())
        .add(new Vector3(0.12, -0.05, 0).applyQuaternion(this.frameQ))
        .sub(new Vector3(socket[0] + 0.04, socket[1] + 0.02, socket[2]).applyQuaternion(this.frameQ));
    this.goal.copy(chest).applyQuaternion(this.frameQ).add(this.shoulder).lerp(mouth, sip);
    // Short arms (the elderly) cannot reach the mouth straight: stop at a bent elbow.
    const reach = this.goal.distanceTo(this.shoulder);
    if (reach > 0.85 * length)
      this.goal
        .sub(this.shoulder)
        .multiplyScalar((0.85 * length) / reach)
        .add(this.shoulder);
    // Elbow low and slightly back, the way a held mug sits.
    arm.solve(this.goal, new Vector3(-0.3, -1, 0.2 * sign).applyQuaternion(this.frameQ), this.frameQ.clone());
    this.root.updateMatrixWorld(true);
    this.store(pose);
  }
  private load(pose: Float32Array): void {
    // Aiming only reads the torso branch and its ancestors; legs retain their
    // authoritative atlas matrices. Siblings share one inverse parent pose.
    for (const [parent, inverse] of this.parentInverses) inverse.fromArray(pose, parent * 16).invert();
    for (const i of this.active) {
      const node = this.nodes[i];
      this.matrix.fromArray(pose, i * 16);
      if (this.parents[i] >= 0) this.matrix.premultiply(this.parentInverses.get(this.parents[i])!);
      this.matrix.decompose(node.position, node.quaternion, node.scale);
    }
  }
  private store(pose: Float32Array): void {
    for (const i of this.upperBody) this.nodes[i].matrixWorld.toArray(pose, i * 16);
  }
  apply(
    pose: Float32Array,
    direction: { x: number; y?: number; z: number } = this.forward,
    elevation = Math.atan2(direction.y ?? 0, Math.hypot(direction.x, direction.z)),
    reach = 0.995,
    hold?: LongGunHold,
  ): void {
    this.load(pose);
    this.root.updateMatrixWorld(true);
    this.aim.apply(direction, this.barrel, elevation, reach, true, 0, hold);
    this.root.updateMatrixWorld(true);
    this.store(pose);
  }
}
