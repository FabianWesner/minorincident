import { Euler, type Object3D, Quaternion, Vector3 } from 'three';
import type { DeliveryLook } from './handoff';
import { ease, pulse } from './pose';

export type Noise = { tick: number; source: { x: number; z: number } };

/** Keep the animator's track values so even a paused mixer can be sampled again. */
export class CorgiReaction {
  private readonly joints = new Map<string, { node: Object3D; p: Vector3; q: Quaternion }>();
  private readonly euler = new Euler();
  private readonly turn = new Quaternion();
  private readonly source = new Vector3();
  private readonly parcel = new Vector3();
  private watchedAt?: number;
  private active = false;
  private readonly size: number;
  constructor(private readonly root: Object3D) {
    this.size = root.getObjectByName('root')?.userData.companionScale ?? 1;
    for (const name of ['body', 'head', 'jaw', 'tail', 'packSocket', 'tongue']) {
      const node = root.getObjectByName(name)!;
      if (!node) continue;
      this.joints.set(name, { node, p: node.position.clone(), q: node.quaternion.clone() });
    }
  }

  restore() {
    if (!this.active) return;
    for (const { node, p, q } of this.joints.values()) {
      node.position.copy(p);
      node.quaternion.copy(q);
    }
    this.active = false;
  }

  private remember() {
    if (this.active) return;
    this.active = true;
    for (const { node, p, q } of this.joints.values()) {
      p.copy(node.position);
      q.copy(node.quaternion);
    }
  }

  /** Pull the tongue behind the teeth while the lip curls. */
  snarl() {
    this.remember();
    const tongue = this.joints.get('tongue')?.node;
    if (tongue) {
      tongue.position.x -= 0.14 * this.size;
      tongue.position.y += 0.085 * this.size;
    }
  }

  /** A low reach on approach, or a brief recoil and tucked tail on contact.
   * Keep the leg tracks intact for the paw solver. */
  respond(reach: number, recoil: number, bite = 0) {
    this.remember();
    // Keep the muzzle level as the forequarters dip into the bite.
    this.joints.get('head')!.node.rotateZ(-0.49 * reach + 0.21 * recoil + 0.09 * bite);
    this.joints.get('head')!.node.rotateX(0.17 * recoil);
    this.joints.get('body')!.node.rotateZ(-0.075 * reach - 0.09 * recoil - 0.08 * bite);
    this.joints.get('jaw')!.node.rotateZ(-0.18 * recoil - 0.15 * bite);
    this.joints.get('tail')!.node.rotateZ(0.68 * recoil);
  }

  /** A paw by itself cannot clear the high stone lip. Move the
   * weight back over the hind legs before turning toward the box. */
  brace() {
    this.remember();
    const { z } = this.root.position;
    const back = 0.187 * ease(-12.5, -12.736, z) * ease(-12.91, -12.79, z);
    this.joints.get('body')!.node.position.add(this.source.set(0, 0, back).applyQuaternion(this.turn.copy(this.root.quaternion).invert()));
  }

  /** Follow the parcel in the parent's animated frame. A sitting dog
   * already looks up. Keep that spine angle out of the neck correction. */
  watch({ x, z, height, weight, tick: t, releaseTicks }: DeliveryLook) {
    const head = this.joints.get('head')!.node;
    // On a skip the dog can turn to follow immediately. Release the last
    // local look without tracking the parcel around behind the dog.
    const point = this.parcel;
    if (releaseTicks === undefined || this.watchedAt !== t) {
      head.parent!.worldToLocal(point.set(x, height, z)).sub(head.position);
      this.watchedAt = t;
    }
    const distance = Math.hypot(point.x, point.z);
    const yaw = Math.atan2(-point.z, point.x);
    // Drop attention if the box passes directly behind a running dog.
    weight *= ease(4.5, 2.9, distance) * ease(Math.PI, 2.23, Math.abs(yaw));
    if (!weight) return;
    this.remember();
    const sniff = pulse(36, 44, 53, t) + 0.81 * pulse(53, 61, 72, t);
    // Let the shoulders lead a look over the shoulder, then replant
    // diagonally. Use the same joint recovery as a flinch on pause.
    const shoulderTurn = Math.sign(yaw) * 0.58 * ease(1.02, 2.15, Math.abs(yaw)) * ease(36, 82, t);
    this.joints.get('body')!.node.rotateY(shoulderTurn * weight);
    const pitch = Math.min(0.52, Math.atan2(point.y, distance)) + 0.114 * sniff + 0.024 * Math.sin(t * 0.098);
    const turn = Math.max(-1.18, Math.min(1.18, yaw - shoulderTurn));
    head.quaternion.slerp(this.turn.setFromEuler(this.euler.set(parcelTilt(t), turn, pitch, 'YZX')), weight);
    this.joints.get('jaw')!.node.quaternion.slerp(this.turn.setFromAxisAngle(axis, -0.164 * pulse(78, 123, 212, t)), weight);
    const wag = 0.18 + 0.53 * pulse(0, 29, 86, t) + 0.46 * pulse(152, 187, 253, t);
    const tail = this.joints.get('tail')!.node;
    tail.rotateY(weight * wag * Math.sin(t * 0.31));
    // Flick the brush over the rump on the first step away. Leave
    // space for the courier's leading foot as the two turn together.
    if (releaseTicks !== undefined) tail.rotateZ(-1.06 * weight * pulse(0, 6, 19, releaseTicks));
    return weight;
  }

  /** Run before the paw solve. The approach gait and any seated pose retain
   * their original support height. Never redirect a warning look. */
  startle({ tick: t, source }: Noise, standing: boolean) {
    if (t <= 0 || t >= 146) return;
    this.remember();
    const jump = pulse(0, 4, 12, t);
    const fold = ease(3, 12, t) * ease(71, 34, t);
    const look = ease(30, 65, t) * ease(142, 106, t);
    const tilt = pulse(65, 83, 106, t);
    const weight = ease(0, 7, t) * ease(146, 115, t);
    this.root.worldToLocal(this.source.set(source.x, 0, source.z));
    const yaw = Math.max(-1.04, Math.min(1.04, Math.atan2(-this.source.z, this.source.x)));
    const body = this.joints.get('body')!.node;
    if (standing) {
      body.position.x -= 0.012 * fold * this.size;
      body.position.y -= (0.102 * fold + 0.024 * pulse(26, 33, 47, t)) * this.size;
      body.rotateZ(-0.078 * fold);
    }
    const head = this.joints.get('head')!.node;
    head.quaternion.slerp(
      this.turn.setFromEuler(this.euler.set(-0.09 * fold + 0.294 * tilt, yaw * look, 0.163 * jump - 0.365 * fold + 0.203 * look, 'YXZ')),
      weight,
    );
    this.joints.get('jaw')!.node.quaternion.slerp(this.turn.setFromAxisAngle(axis, -0.212 * jump - 0.094 * look), weight);
    this.joints.get('tail')!.node.quaternion.slerp(this.turn.setFromAxisAngle(axis, 0.77 * fold + 0.25 * look), weight);
    this.joints.get('packSocket')!.node.rotateZ(0.126 * pulse(3, 9, 15, t) - 0.089 * pulse(11, 16, 29, t));
  }
}
const axis = new Vector3(0, 0, 1);
export const parcelTilt = (t: number) => 0.39 * (pulse(86, 116, 161, t) - 0.78 * pulse(173, 195, 234, t));

/** The near ear comes up first. A second twitch follows the head turn. */
export function listen(root: Object3D, t: number) {
  const shut = ease(0, 3, t) * ease(24, 15, t) + 0.67 * pulse(28, 31, 35, t);
  for (const side of ['L', 'R']) {
    const k = side === 'R' ? 1 : -1;
    const lag = k * 5;
    const flat = ease(0, 7, t) * ease(57 + lag, 34 + lag, t);
    const perk = pulse(44 + lag, 56 + lag, 69 + lag, t) + 0.56 * pulse(83 + lag, 87 + lag, 96 + lag, t);
    const ear = root.getObjectByName('ear' + side)!;
    ear.rotation.z += 0.86 * flat - 0.33 * perk;
    ear.rotation.x += k * (0.65 * flat + 0.22 * perk);
    root.getObjectByName('eye' + side)!.scale.y *= 1 - 0.94 * shut;
  }
}
