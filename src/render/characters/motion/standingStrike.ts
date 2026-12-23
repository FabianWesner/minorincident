import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import type { CourierGroundContacts } from '../CourierGroundContacts';
import type { CrowdLayers } from '../CrowdLocomotion';
import { LimbIK } from '../LimbIK';
import type { CharacterRig } from '../rig';
import { ease, pulse } from './pose';
import { strikeKeys } from './strikeKeys';

const rad = Math.PI / 180;
const forward = new Vector3(1, 0, 0);
const euler = new Euler(),
  rotation = new Quaternion(),
  correction = new Quaternion();
const point = new Vector3(),
  scale = new Vector3(),
  pole = new Vector3();

function aim(bone: Object3D, child: Object3D, frame: Quaternion, pitch: number, out: number, weight: number) {
  // Orient in the actor frame. Cancel the parent rotation (including the twisting spine)
  // and retarget from +X to the actual child offset of this rig.
  bone.parent!.matrixWorld.decompose(point, rotation, scale);
  rotation
    .invert()
    .multiply(frame)
    .multiply(correction.setFromEuler(euler.set(0, -out * rad, pitch * rad, 'YXZ')))
    .multiply(correction.setFromUnitVectors(point.copy(child.position).normalize(), forward));
  bone.quaternion.slerp(rotation, weight);
  bone.updateWorldMatrix(false, false);
}

/** Applied after gait contacts so the spine can arc past the idle lean limit,
 * with both shoe anchors available to solve the new hip height. */
export class StandingStrike {
  private readonly frame = new Quaternion();
  private readonly from = new Vector3();
  private readonly along = new Vector3();
  private readonly bend = new Vector3();
  private readonly limbs;
  private readonly plants = new WeakMap<NonNullable<CrowdLayers['technique']>, { point: Vector3; rotation: Quaternion }>();
  constructor(
    private readonly rig: CharacterRig,
    private readonly sole = 0,
    /** Where the wind-up turns into the hit, and how high a wrist stays above the road. */
    private readonly care: { onset?: number; wrist?: number; steadyElbow?: true } = {},
  ) {
    this.limbs = (['L', 'R'] as const).map(s => ({
      sign: s === 'L' ? -1 : 1,
      leg: new LimbIK(rig[`leg${s}`], rig[`shin${s}`], rig[`foot${s}`]),
      arm: new LimbIK(rig[`arm${s}`], rig[`foreArm${s}`], rig[`hand${s}`]),
      ankle: new Vector3(),
      shoe: new Quaternion(),
    }));
  }
  apply(layers: CrowdLayers, gait?: CourierGroundContacts) {
    const t = layers.attack,
      strike = layers.technique;
    if (!strike || t === undefined || t < 0 || t >= 1 || strike.move === 'ankle' || strike.move === 'snap') return;
    const { side, move } = strike;
    const { hip, torso, head } = this.rig;
    const keys = strikeKeys[move];
    const a = t <= 0.5 ? keys.wind : keys.hit,
      b = t <= 0.5 ? keys.hit : keys.follow;
    const u = t <= 0.5 ? ease(this.care.onset ?? 0.28, 0.5, t) : ease(0.5, 0.66, t);
    const w = ease(0, 0.28, t) * ease(1, 0.66, t);
    const mix = (x: number, y: number) => x + (y - x) * u;
    const frame = this.frame;
    hip.parent!.matrixWorld.decompose(point, frame, scale);
    const unit = scale.y;
    const length = this.limbs[0].leg.middle.position.length() + this.limbs[0].leg.end.position.length();
    const contacts = layers.strikeContacts;
    const shake = move === 'flail' ? Math.sin(34 * t + strike.count) : 0;
    const ground = this.rig.root.matrixWorld.elements[13] + this.sole * unit;
    for (const { leg, ankle, shoe, sign } of this.limbs) {
      leg.end.matrixWorld.decompose(ankle, shoe, scale);
      if (gait) {
        // A running gait can clamp the displayed ankle during toe-off. Keep
        // the original lock until release, then make room for the swing.
        const foot = gait.contact(sign < 0 ? 0 : 1);
        if (foot.locked) ankle.copy(foot.target).y += foot.rise;
      }
      if (sign !== side || !layers.strikeStep || !(keys.step[0] || keys.step[1])) continue;
      // Lift clear before advancing. Plant through the hit and overshoot, then step back.
      const travel = ease(0.22, 0.44, t) * ease(0.92, 0.72, t);
      const lift = pulse(0.15, 0.32, 0.49, t) + pulse(0.66, 0.81, 0.99, t);
      const landing = point
        .set(keys.step[0], 0, sign * keys.step[1])
        .applyQuaternion(frame)
        .multiplyScalar(length * unit)
        .add(ankle);
      if (this.sole) landing.y = ground + (gait?.contact(sign < 0 ? 0 : 1).rise ?? 0);
      contacts?.limit(landing, 0.18);
      // Hold the world-space landing against idle yaw and small ring corrections.
      // Let the gait take over again if the actor has already run past this step.
      if (travel === 1 && !this.plants.has(strike)) this.plants.set(strike, { point: landing.clone(), rotation: shoe.clone() });
      const planted = this.plants.get(strike);
      if (planted && planted.point.distanceToSquared(landing) < 0.09) {
        landing.copy(planted.point);
        shoe.slerp(planted.rotation, travel);
      }
      ankle.lerp(landing, travel);
      ankle.y += 0.16 * lift * length * unit;
    }
    const p = a[0],
      q = b[0];
    hip.position.addScaledVector(
      point.set(mix(p[0], q[0]) * (layers.strikeStep ? 1 : 0.51), -mix(p[1], q[1]), side * mix(p[2], q[2])),
      length * w,
    );
    const r = a[1],
      s = b[1];
    const yaw = -side * mix(r[1], s[1]) * rad,
      roll = side * (mix(r[2], s[2]) + shake * 8) * rad;
    hip.quaternion.slerp(rotation.setFromEuler(euler.set(0, yaw * 0.32, 0)), w);
    rotation.setFromEuler(euler.set(roll, yaw, (mix(r[0], s[0]) + 4 * shake) * rad, 'YXZ'));
    torso.quaternion.slerp(correction.copy(hip.quaternion).invert().multiply(rotation), w);
    correction.multiplyQuaternions(hip.quaternion, torso.quaternion).invert();
    head.quaternion.slerp(
      correction.multiply(
        rotation.setFromEuler(euler.set(roll * 0.65, yaw * 0.35 + 0.28 * shake, (mix(r[3], s[3]) + shake * 13) * rad, 'YXZ')),
      ),
      w,
    );
    if (move === 'bite') head.position.y += length * 0.1 * pulse(0.28, 0.5, 0.68, t);
    hip.updateWorldMatrix(false, true);
    if (contacts) {
      point.setFromMatrixPosition(head.matrixWorld);
      if (contacts.limit(point, 0.21)) {
        point.sub(pole.setFromMatrixPosition(head.matrixWorld)).applyQuaternion(rotation.copy(frame).invert());
        hip.position.addScaledVector(point, 1 / unit);
        hip.updateWorldMatrix(false, true);
      }
    }
    this.balance(unit, length);
    for (const { leg, sign, ankle, shoe, arm } of this.limbs) {
      leg.solve(ankle, pole.set(1, 0, sign * 0.28).applyQuaternion(frame), shoe, 1, true);
      const from = sign === side ? a[2] : (a[3] ?? a[2]),
        to = sign === side ? b[2] : (b[3] ?? b[2]);
      // Scapular elevation as the upper arm passes shoulder level. The collar
      // follows the shoulder instead of leaving the high hand buried behind the head.
      const elevation = mix(from[0], to[0]);
      arm.upper.position.y += length * 0.14 * w * ease(25, 62, elevation);
      aim(arm.upper, arm.middle, frame, elevation, sign * mix(from[1], to[1]), w);
      aim(arm.middle, arm.end, frame, mix(from[2], to[2]), sign * mix(from[3], to[3]), w);
      arm.end.updateWorldMatrix(false, true);
      if (contacts || this.care.wrist) {
        arm.end.matrixWorld.decompose(point, rotation, scale);
        point.y = Math.max(point.y, this.rig.root.matrixWorld.elements[13] + Math.max(0.12, this.care.wrist ?? 0));
        if (contacts?.limit(point, 0.14) || point.y > arm.end.matrixWorld.elements[13]) {
          pole.set(-0.2, -1, sign * 0.75).applyQuaternion(frame);
          if (this.care.steadyElbow) this.raiseWrist(arm, point, rotation, ease(0.52, 0.66, t) * ease(0.8, 0.68, t));
          else arm.solve(point, pole, rotation, 1, true);
        }
      }
    }
  }

  /** The wrist meets its lowest height in mid-blow: the elbow bends on in the plane it is already in, and both bones
   * give up their roll only by `turned` (0 to 1), or the whole arm snaps over in one frame. */
  private raiseWrist(arm: LimbIK, wrist: Vector3, hand: Quaternion, turned: number) {
    const { upper, middle, end } = arm;
    const at = (bone: Object3D, to: Vector3) => to.setFromMatrixPosition(bone.matrixWorld);
    const line = at(end, this.along).sub(at(upper, this.from)).normalize();
    const elbow = at(middle, this.bend).sub(this.from);
    pole.multiplyScalar(0.01).add(elbow.addScaledVector(line, -elbow.dot(line)));
    const bones = [upper, middle].map((bone, i) => ({
      bone,
      turn: bone.getWorldQuaternion(new Quaternion()),
      way: at(i ? end : middle, new Vector3())
        .sub(at(bone, this.from))
        .normalize(),
    }));
    arm.solve(wrist, pole, hand, 1, true);
    const solved = bones.map(({ bone }) => bone.quaternion.clone());
    const ways = bones.map((_, i) =>
      at(i ? end : middle, new Vector3())
        .sub(at(i ? middle : upper, this.from))
        .normalize(),
    );
    for (const [i, { bone, turn, way }] of bones.entries()) {
      const world = new Quaternion().setFromUnitVectors(way, ways[i]).multiply(turn);
      bone.quaternion.copy(bone.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(world)).slerp(solved[i], turned);
      bone.updateWorldMatrix(false, true);
    }
    end.quaternion.copy(middle.getWorldQuaternion(new Quaternion()).invert().multiply(hand));
    end.updateWorldMatrix(false, true);
  }

  /** A sprint can leave the support ankle well behind the root. Shorten the
   * weight transfer before bending the knees, so the hips can't fall to ankle height. */
  private balance(unit: number, length: number) {
    const hip = this.rig.hip;
    const shift = pole.set(0, 0, 0);
    const reach = length * unit;
    for (const { leg, ankle } of this.limbs) {
      const offset = point.setFromMatrixPosition(leg.upper.matrixWorld).sub(ankle).add(shift);
      offset.y = 0;
      const distance = offset.length();
      if (distance > reach * 0.78) shift.addScaledVector(offset, (reach * 0.78) / distance - 1);
    }
    let drop = 0;
    for (const { leg, ankle } of this.limbs) {
      const d = point.setFromMatrixPosition(leg.upper.matrixWorld).sub(ankle).add(shift);
      const span = (leg.middle.position.length() + leg.end.position.length() - 0.0001) * unit;
      drop = Math.max(drop, d.y - Math.sqrt(Math.max(0, span * span - d.x * d.x - d.z * d.z)));
    }
    shift.y = Math.max(-drop, this.rig.root.matrixWorld.elements[13] + 0.67 * reach - hip.matrixWorld.elements[13]);
    if (shift.lengthSq() > 0) {
      hip.position.addScaledVector(shift.applyQuaternion(rotation.copy(this.frame).invert()), 1 / unit);
      hip.updateWorldMatrix(false, true);
    }
  }
}
