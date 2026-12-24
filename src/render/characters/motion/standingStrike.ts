import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import type { CourierGroundContacts } from '../CourierGroundContacts';
import type { CrowdLayers } from '../crowdLayers';
import { hullLow } from '../handHull';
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

/** Where the drawn fingers of both hands point, in their own joint. `right`: the right ones in the rest pose. */
export function fingerLines({ parts, binds }: CrowdClip, right?: readonly [number, number, number]): Vector3[] | undefined {
  if (!right || !binds) return;
  return (['L', 'R'] as const).map(s =>
    new Vector3(right[0], right[1], s === 'L' ? -right[2] : right[2]).transformDirection(
      new Matrix4().fromArray(binds, parts.indexOf('hand' + s) * 16),
    ),
  );
}

type Curve = { late: boolean; u: number; ratio: number };
// Written anew by every strike of every frame.
const trunkCurve: Curve = { late: false, u: 0, ratio: 1 },
  armCurve: Curve = { late: false, u: 0, ratio: 1 };
/** Place on the curve wind-up, hit (0.5), follow-through (`end`): the half and the share of it. */
function strikeCurve(out: Curve, onset: number, end: number, t: number): Curve {
  out.late = t > 0.5;
  out.u = Math.max(0, Math.min(1, out.late ? (t - 0.5) / (end - 0.5) : (t - onset) / (0.5 - onset)));
  out.ratio = (end - 0.5) / (0.5 - onset);
  return out;
}
/** The body passes through the hit instead of stopping in it, wherever the blow goes on the same way. */
function along({ late, u, ratio }: Curve, wind: number, hit: number, follow: number): number {
  const before = hit - wind,
    after = (follow - hit) / ratio,
    // Harmonic mean, so neither half overshoots.
    speed = before * after <= 0 ? 0 : (2 * before * after) / (before + after),
    v = 1 - u;
  return late
    ? hit * (1 + 2 * u) * v * v + follow * u * u * (3 - 2 * u) + speed * ratio * u * v * v
    : wind * (1 + 2 * u) * v * v + hit * u * u * (3 - 2 * u) - speed * u * u * v;
}

/** Applied after gait contacts so the spine can arc past the idle lean limit,
 * with both shoe anchors available to solve the new hip height. */
export class StandingStrike {
  private readonly frame = new Quaternion();
  private readonly from = new Vector3();
  private readonly along = new Vector3();
  private readonly bend = new Vector3();
  private readonly opened = new Quaternion();
  private readonly limbs;
  private readonly plants = new WeakMap<NonNullable<CrowdLayers['technique']>, { point: Vector3; rotation: Quaternion }>();
  constructor(
    private readonly rig: CharacterRig,
    private readonly sole = 0,
    /** Where the wind-up turns into the hit, how high a wrist stays above the road, how far above that its elbow starts to turn out,
     * how far a hanging hand rises (degrees), and how curled fingers open (`fingerLines`). */
    private readonly care: {
      onset?: number;
      wrist?: number;
      ease?: number;
      raise?: number;
      steadyElbow?: true;
      claw?: { open: number };
      fingers?: readonly Vector3[];
    } = {},
    private readonly hands?: readonly Float32Array[],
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
    const { attack: t, technique: strike, strikeContacts: contacts } = layers;
    if (!strike || t === undefined || t < 0 || t >= 1 || strike.move === 'ankle' || strike.move === 'snap') return;
    const { side, move } = strike;
    const { hip, torso, head } = this.rig;
    const keys = strikeKeys[move];
    const { wind: a, hit: b, follow: c } = keys;
    const trunk = strikeCurve(trunkCurve, this.care.onset ?? 0.28, 0.64, t),
      reach = strikeCurve(armCurve, this.care.onset ?? 0.28, 0.7, t);
    const w = ease(0, 0.28, t) * ease(1, 0.66, t);
    const mix = (x: number, y: number, z: number) => along(trunk, x, y, z);
    const frame = this.frame;
    hip.parent!.matrixWorld.decompose(point, frame, scale);
    const unit = scale.y;
    const length = this.limbs[0].leg.middle.position.length() + this.limbs[0].leg.end.position.length();
    const raise = move === 'reach' || move === 'shove' ? (this.care.raise ?? 0) * (move === 'shove' ? ease(0.36, 0.52, t) : ease(0.5, 0.64, t)) : 0;
    const shake = move === 'flail' ? Math.sin(34 * t + strike.count) : 0;
    this.placeFeet(layers, keys, t, unit, length, gait);
    const p = a[0],
      q = b[0],
      o = c[0];
    hip.position.addScaledVector(
      point.set(mix(p[0], q[0], o[0]) * (layers.strikeStep ? 1 : 0.51), -mix(p[1], q[1], o[1]), side * mix(p[2], q[2], o[2])),
      length * w,
    );
    if (keys.save && layers.strikeStep) this.runOn(t, side, length);
    const r = a[1],
      s = b[1],
      e = c[1];
    const yaw = -side * mix(r[1], s[1], e[1]) * rad,
      roll = side * (mix(r[2], s[2], e[2]) + shake * 8) * rad;
    hip.quaternion.slerp(rotation.setFromEuler(euler.set(0, yaw * 0.32, 0)), w);
    rotation.setFromEuler(euler.set(roll, yaw, (mix(r[0], s[0], e[0]) + 4 * shake) * rad, 'YXZ'));
    torso.quaternion.slerp(correction.copy(hip.quaternion).invert().multiply(rotation), w);
    correction.multiplyQuaternions(hip.quaternion, torso.quaternion).invert();
    head.quaternion.slerp(
      correction.multiply(
        rotation.setFromEuler(euler.set(roll * 0.65, yaw * 0.35 + 0.28 * shake, (mix(r[3], s[3], e[3]) + shake * 13) * rad, 'YXZ')),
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
        to = sign === side ? b[2] : (b[3] ?? b[2]),
        past = sign === side ? c[2] : (c[3] ?? c[2]);
      // Scapular elevation as the upper arm passes shoulder level. The collar
      // follows the shoulder instead of leaving the high hand buried behind the head.
      const elevation = along(reach, from[0], to[0], past[0]);
      arm.upper.position.y += length * 0.14 * w * ease(25, 62, elevation);
      aim(arm.upper, arm.middle, frame, elevation, sign * along(reach, from[1], to[1], past[1]), w);
      aim(arm.middle, arm.end, frame, along(reach, from[2], to[2], past[2]) + raise, sign * along(reach, from[3], to[3], past[3]), w);
      arm.end.updateWorldMatrix(false, true);
      if (this.care.fingers) this.openHand(arm, this.care.fingers[sign < 0 ? 0 : 1], (this.care.claw?.open ?? 0) * w);
      if (contacts || this.care.wrist) {
        arm.end.matrixWorld.decompose(point, rotation, scale);
        const floor = this.rig.root.matrixWorld.elements[13] + Math.max(0.12, this.care.wrist ?? 0),
          near = this.care.ease ? ease(floor + this.care.ease, floor, point.y) : 0;
        point.y = Math.max(point.y, floor);
        const held = contacts?.limit(point, 0.14) || point.y > arm.end.matrixWorld.elements[13];
        if (held || near > 0) {
          pole.set(-0.2, -1, sign * 0.75).applyQuaternion(frame);
          if (this.care.steadyElbow) this.raiseWrist(arm, point, rotation, ease(0.52, 0.66, t) * ease(0.8, 0.68, t));
          else arm.solve(point, pole, rotation, held ? 1 : near, true);
        }
      }
      this.clearHand(arm, sign);
    }
  }

  /** Where both ankles go in this strike: on their present ground, or on a step into the hit and back. */
  private placeFeet(layers: CrowdLayers, keys: (typeof strikeKeys)[keyof typeof strikeKeys], t: number, unit: number, length: number, gait?: CourierGroundContacts) {
    const strike = layers.technique!,
      { side } = strike,
      { frame } = this,
      contacts = layers.strikeContacts;
    const ground = this.rig.root.matrixWorld.elements[13] + this.sole * unit;
    for (const { leg, ankle, shoe, sign } of this.limbs) {
      leg.end.matrixWorld.decompose(ankle, shoe, scale);
      if (gait) {
        // A running gait can clamp the displayed ankle during toe-off. Keep
        // the original lock until release, then make room for the swing.
        const foot = gait.contact(sign < 0 ? 0 : 1);
        if (foot.locked) ankle.copy(foot.target).y += foot.rise;
      }
      const lead = sign === side;
      const step = lead ? keys.step : keys.save;
      if (!step || !layers.strikeStep || !(step[0] || step[1])) continue;
      // Lift clear before advancing. Plant through the hit and overshoot, then step back.
      // Where he stumbles on, the other foot catches him first and is the last to go back.
      const back = keys.save ? 0.08 : 0;
      const travel = lead ? ease(0.22, 0.44, t) * ease(0.92 - back, 0.72 - back, t) : ease(0.49, 0.62, t) * ease(1, 0.86, t);
      const lift = lead
        ? pulse(0.15, 0.32, 0.49, t) + pulse(0.66 - back, 0.81 - back, 0.99 - back, t)
        : pulse(0.47, 0.55, 0.63, t) + pulse(0.83, 0.92, 1, t);
      const landing = point
        .set(step[0], 0, sign * step[1])
        .applyQuaternion(frame)
        .multiplyScalar(length * unit)
        .add(ankle);
      if (this.sole) landing.y = ground + (gait?.contact(sign < 0 ? 0 : 1).rise ?? 0);
      contacts?.limit(landing, 0.18);
      // Hold the world-space landing against idle yaw and small ring corrections.
      // Let the gait take over again if the actor has already run past this step.
      if (lead && travel === 1 && !this.plants.has(strike)) this.plants.set(strike, { point: landing.clone(), rotation: shoe.clone() });
      const planted = lead ? this.plants.get(strike) : undefined;
      if (planted && planted.point.distanceToSquared(landing) < 0.09) {
        landing.copy(planted.point);
        shoe.slerp(planted.rotation, travel);
      }
      ankle.lerp(landing, travel);
      ankle.y += 0.16 * lift * length * unit;
    }
  }

  /** Turns the fingers from under the palm towards the line of the forearm, by at most `open` rad. */
  private openHand(arm: LimbIK, fingers: Vector3, open: number) {
    const at = point.setFromMatrixPosition(arm.end.matrixWorld);
    const palm = at.sub(pole.setFromMatrixPosition(arm.middle.matrixWorld)).normalize();
    const line = pole.copy(fingers).transformDirection(arm.end.matrixWorld);
    const angle = line.angleTo(palm);
    if (angle < 1e-3) return;
    arm.end.getWorldQuaternion(rotation);
    correction.identity().slerp(this.opened.setFromUnitVectors(line, palm), Math.min(1, open / angle));
    rotation.premultiply(correction);
    arm.end.quaternion.copy(arm.middle.getWorldQuaternion(correction).invert().multiply(rotation));
    arm.end.updateWorldMatrix(false, true);
  }

  /** Lifts a hand by what its drawn fingers reach under the road, with the elbow bending further the way it already does. */
  private clearHand(arm: LimbIK, sign: number) {
    if (!this.hands) return;
    const sunk = this.rig.root.matrixWorld.elements[13] - hullLow(this.hands[sign < 0 ? 0 : 1], arm.end.matrixWorld.elements);
    if (sunk <= 0) return;
    arm.end.matrixWorld.decompose(point, rotation, scale);
    pole.setFromMatrixPosition(arm.upper.matrixWorld).add(point).multiplyScalar(-0.5);
    pole.add(scale.setFromMatrixPosition(arm.middle.matrixWorld)).add(scale.set(-0.02, 0, sign * 0.02).applyQuaternion(this.frame));
    point.y += sunk;
    arm.solve(point, pole, rotation, 1, true);
  }

  /** His weight runs on over the saving foot, sinks into that knee and is pushed back off it. */
  private runOn(t: number, side: number, length: number) {
    const caught = ease(0.5, 0.64, t) * ease(1, 0.76, t);
    this.rig.hip.position.addScaledVector(point.set(0.3 * caught, -0.13 * pulse(0.58, 0.68, 0.84, t), -0.15 * side * caught), length);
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
