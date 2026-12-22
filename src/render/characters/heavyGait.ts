import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { CharacterRig } from './rig';
import type { CrowdLayers } from './CrowdLocomotion';
import type { GaitStyle } from './GaitStyle';

const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const turn = new Quaternion(),
  wrist = new Vector3();

/** Hip-to-head limit: the fitted chest already pitches about 32 degrees forward in bind space. */
export const heavyLean = (50 * Math.PI) / 180;
/** Metres per second above which the heavy body is fully running. */
const runs = (speed: number) => Math.max(0, Math.min(1, (speed - 1.5) / 1.5));
/** Step cycles per second of the broad boss body. */
export const heavyCadence = (speed: number) => 1.05 + (2.2 - 1.05) * runs(speed);

/** Refit the shared zombie clips to a broad, heavy body: a deep squat, long low
 * steps and flat shoe plants, with the pelvis sinking onto each landing foot. */
export function heavyGait(layers: CrowdLayers, style: GaitStyle, speed: number, moving: boolean, phase: number, standing: number): void {
  const run = runs(speed),
    rate = heavyCadence(speed);
  layers.heavyGait = 1;
  layers.heavyStride = moving ? 0.55 + 0.45 * run : 0;
  layers.heavyRun = moving ? run : 0;
  layers.lurch = 0;
  style.drag = 0;
  style.stance = Math.min(0.56 - 0.24 * run, (0.8 * rate) / Math.max(1, speed));
  style.knee = 0.55 + 0.13 * run;
  style.stepRate = rate;
  style.maxLift = 0.08 + 0.06 * run;
  // Twice per cycle, just after each shoe lands.
  const landing = moving ? 0.5 + 0.5 * Math.cos((phase - 0.09) * Math.PI * 4) : 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
  style.pelvisHeight = ((moving ? 0.98 : 0.9) - (moving ? 0.06 : 0.012) * landing) * standing;
  style.footRoll = 0;
}

/** Carry the shoulders wide over the squat, the weight on the standing leg and the fists on a slow pendulum.
 * Left lands at phase 0, right half a cycle later; +x is forward and the left side is -z. */
export function heavyPose(rig: CharacterRig, rest: (node: Object3D) => Quaternion, layers: CrowdLayers, phase: number, unit: number): void {
  const weight = layers.heavyGait ?? 0,
    stride = layers.heavyStride ?? 0,
    run = layers.heavyRun ?? 0;
  const { hip, torso, head } = rig;
  if (!hip || !torso) return;
  const cycle = phase * Math.PI * 2,
    support = Math.cos(cycle - 0.9) * stride,
    step = Math.cos(cycle) * stride,
    breath = stride ? 0 : Math.sin(cycle);
  const rotate = (node: Object3D, axis: Vector3, angle: number) => node.quaternion.premultiply(turn.setFromAxisAngle(axis, angle * weight));
  hip.position.z -= (0.07 * support * weight) / unit;
  rotate(hip, Y, -0.065 * step);
  rotate(torso, X, -0.1 * support);
  rotate(torso, Y, 0.195 * step);
  rotate(torso, Z, -(0.03 + 0.16 * run + 0.02 * breath + 0.03 * Math.cos(cycle * 2) * stride));
  if (head) {
    rotate(head, X, 0.07 * support);
    rotate(head, Y, -0.13 * step);
  }
  for (const [arm, forearm, side] of [
    [rig.armL, rig.foreArmL, 1],
    [rig.armR, rig.foreArmR, -1],
  ] as const) {
    // Each fist swings against its own leg and trails the shoulder.
    const swing = -side * Math.cos(cycle - 0.35) * stride * 0.38,
      late = -side * Math.cos(cycle - 0.95) * stride * 0.38;
    if (arm) {
      arm.quaternion.slerp(rest(arm), weight);
      rotate(arm, X, side * (0.3 * (1 - 0.6 * stride) + 0.02 * breath));
      rotate(arm, Z, -0.05 + swing);
    }
    if (forearm) {
      forearm.quaternion.slerp(rest(forearm), weight);
      rotate(forearm, Z, 1.45 - 0.7 * stride + late * 0.6 + 0.03 * breath);
    }
  }
}

/** Per-figure joint springs: the massive body takes a few frames to follow a clip and settles with a small overshoot. */
export interface HeavyJoints {
  time: number;
  joints: Map<string, { q: Quaternion; spin: Vector3 }>;
}
const springJoints = ['torso', 'head', 'armL', 'armR', 'foreArmL', 'foreArmR'] as const;
/** Natural frequency (rad/s), damping ratio and top joint speed (rad/s). */
const stiffness = 26,
  damping = 0.68,
  topSpin = 15;
const direction = new Vector3(),
  restDirection = new Vector3(),
  swing = new Quaternion(),
  error = new Quaternion(),
  inverse = new Matrix4();

/** Fists go up in front of the head instead of behind the back: the vest is modelled over hanging arms. */
export function heavyRaise(rig: CharacterRig, rest: (node: Object3D) => Quaternion, raise: number): void {
  const weight = Math.min(1, raise / 0.6);
  for (const [arm, forearm, side] of [
    [rig.armL, rig.foreArmL, 1],
    [rig.armR, rig.foreArmR, -1],
  ] as const) {
    arm?.quaternion
      .slerp(rest(arm), weight)
      .premultiply(turn.setFromAxisAngle(X, side * 0.12 * raise))
      .premultiply(turn.setFromAxisAngle(Z, 0.85 * raise));
    forearm?.quaternion.slerp(rest(forearm), weight).premultiply(turn.setFromAxisAngle(Z, 0.5 * raise));
  }
}

/** Keep each shoulder inside the range its vest and sleeve can follow. */
export function heavyShoulders(rig: CharacterRig, rest: (node: Object3D) => Quaternion): void {
  for (const [arm, forearm] of [
    [rig.armL, rig.foreArmL],
    [rig.armR, rig.foreArmR],
  ] as const) {
    if (!arm || !forearm) continue;
    const base = rest(arm);
    restDirection.copy(forearm.position).applyQuaternion(base).normalize();
    direction.copy(forearm.position).applyQuaternion(arm.quaternion).normalize();
    // Split into the swing of the upper arm and the twist about it.
    swing.setFromUnitVectors(restDirection, direction);
    error.copy(swing).invert().multiply(arm.quaternion).multiply(turn.copy(base).invert());
    if (error.w < 0) error.set(-error.x, -error.y, -error.z, -error.w);
    const twist = 2 * Math.acos(Math.min(1, error.w));
    if (twist > shoulderTwist) error.slerp(turn.identity(), 1 - shoulderTwist / twist);
    // Never further behind the back than the hanging fist.
    if (direction.x < shoulderBack) {
      direction.x = shoulderBack;
      const side = Math.hypot(direction.y, direction.z) || 1,
        k = Math.sqrt(1 - shoulderBack * shoulderBack) / side;
      direction.y *= k;
      direction.z *= k;
      swing.setFromUnitVectors(restDirection, direction);
    }
    arm.quaternion.copy(swing).multiply(error).multiply(base);
  }
}

/** Ease every joint toward the clip. */
export function heavyJoints(rig: CharacterRig, state: HeavyJoints, time: number): void {
  const dt = Math.min(0.1, time - state.time);
  state.time = time;
  for (const name of springJoints) {
    const node = rig[name];
    if (!node) continue;
    const joint = state.joints.get(name);
    if (!joint) {
      state.joints.set(name, { q: node.quaternion.clone(), spin: new Vector3() });
      continue;
    }
    const steps = Math.max(1, Math.ceil(dt * 90)),
      h = dt / steps;
    for (let i = 0; i < steps && h > 0; i++) {
      error.copy(node.quaternion).multiply(turn.copy(joint.q).invert());
      if (error.w < 0) error.set(-error.x, -error.y, -error.z, -error.w);
      const sine = Math.hypot(error.x, error.y, error.z),
        angle = 2 * Math.atan2(sine, error.w);
      direction.set(error.x, error.y, error.z).multiplyScalar(sine > 1e-6 ? angle / sine : 0);
      joint.spin
        .multiplyScalar(1 / (1 + 2 * damping * stiffness * h))
        .addScaledVector(direction, (stiffness * stiffness * h) / (1 + 2 * damping * stiffness * h));
      joint.spin.clampLength(0, topSpin);
      const speed = joint.spin.length();
      if (speed > 1e-6) joint.q.premultiply(turn.setFromAxisAngle(direction.copy(joint.spin).divideScalar(speed), speed * h)).normalize();
    }
    node.quaternion.copy(joint.q);
  }
}
const shoulderTwist = 0.6,
  shoulderBack = -0.45;

/** On its back or side the body lets its arms fall to the floor. Needs current world matrices. */
export function heavyRepose(rig: CharacterRig, floor: number): void {
  const { hip, head, torso } = rig;
  if (!hip || !head) return;
  const upright = direction.setFromMatrixPosition(head.matrixWorld).sub(restDirection.setFromMatrixPosition(hip.matrixWorld)).normalize().y,
    lying = Math.max(0, Math.min(1, (0.7 - upright) / 0.35));
  if (upright > 0.9) return;
  // The clip rests on whatever limb is lowest, often an arm that moves below: settle the trunk itself.
  let gap = Infinity;
  for (const [node, radius] of [
    [rig.armL, 0.44],
    [rig.armR, 0.44],
    [head, 0.2],
    [hip, 0.37],
    [rig.shinL, 0.2],
    [rig.shinR, 0.2],
    [rig.footL, 0.19],
    [rig.footR, 0.19],
  ] as const)
    if (node) gap = Math.min(gap, node.matrixWorld.elements[13] - floor - radius);
  // Only where a limb that moves below carried the body, never where the trunk already rests.
  let support = Infinity;
  for (const [node, radius] of [
    [rig.foreArmL, 0.2],
    [rig.foreArmR, 0.2],
    [rig.handL, 0.45],
    [rig.handR, 0.45],
  ] as const)
    if (node) support = Math.min(support, node.matrixWorld.elements[13] - floor - radius);
  gap *= Math.max(0, Math.min(1, 1.5 - support / 0.2)) * Math.min(1, (0.9 - upright) / 0.2);
  if (gap > 0) {
    hip.position.y -= gap / direction.setFromMatrixScale(hip.parent!.matrixWorld).y;
    hip.updateWorldMatrix(false, true);
  }
  for (const [node, tip] of [
    [rig.armL, rig.foreArmL],
    [rig.armR, rig.foreArmR],
    [rig.foreArmL, rig.handL],
    [rig.foreArmR, rig.handR],
  ] as const) {
    if (!lying || !node?.parent || !tip) continue;
    const from = restDirection.setFromMatrixPosition(node.matrixWorld),
      height = from.y - floor;
    direction.setFromMatrixPosition(tip.matrixWorld).sub(from);
    // The fist reaches well past the wrist joint.
    const length = direction.length(),
      reach = tip === rig.handL || tip === rig.handR ? length + 0.35 : length;
    direction.divideScalar(length);
    // Rest the far end a limb's radius above the ground, without folding the arm through the chest.
    const y = Math.max(-0.55, Math.min(0.9, (0.24 - height) / reach)),
      target = wrist.copy(direction);
    if (direction.y > y) target.y += (y - target.y) * lying;
    else target.y = y;
    // An arm pointing straight up falls to the front of the body.
    if (torso) {
      const front = torso.matrixWorld.elements,
        lift = Math.max(0, direction.y) * lying;
      const span = Math.hypot(front[0], front[1], front[2]) || 1;
      target.x += (front[0] / span) * lift;
      target.z += (front[2] / span) * lift;
    }
    const k = Math.sqrt(Math.max(0, 1 - target.y * target.y)) / (Math.hypot(target.x, target.z) || 1);
    target.x *= k;
    target.z *= k;
    inverse.copy(node.parent.matrixWorld).invert();
    node.quaternion.premultiply(turn.setFromUnitVectors(direction.transformDirection(inverse), target.transformDirection(inverse)));
    node.updateWorldMatrix(false, true);
  }
}

/** A sprung arm lags its clip: lift a falling body by whatever its limbs still push into the floor. */
export function heavyFloor(rig: CharacterRig, floor: number): void {
  const { hip, head } = rig;
  if (!hip?.parent || !head) return;
  const lean = direction.setFromMatrixPosition(head.matrixWorld).sub(restDirection.setFromMatrixPosition(hip.matrixWorld)).normalize().y;
  if (lean > 0.93) return;
  let sunk = 0;
  for (const [node, tip, along, radius] of [
    [rig.armL, rig.foreArmL, 0, 0.36],
    [rig.armR, rig.foreArmR, 0, 0.36],
    [rig.foreArmL, rig.handL, 0, 0.16],
    [rig.foreArmR, rig.handR, 0, 0.16],
    [rig.foreArmL, rig.handL, 1.45, 0.2],
    [rig.foreArmR, rig.handR, 1.45, 0.2],
    [head, head, 0, 0.24],
    [rig.shinL, rig.shinL, 0, 0.27],
    [rig.shinR, rig.shinR, 0, 0.27],
  ] as const) {
    if (!node || !tip) continue;
    const y = node.matrixWorld.elements[13];
    sunk = Math.max(sunk, floor + radius - (y + (tip.matrixWorld.elements[13] - y) * along));
  }
  for (const foot of [rig.footL, rig.footR]) {
    if (!foot) continue;
    const m = foot.matrixWorld.elements,
      ahead = m[1] / Math.hypot(m[0], m[1], m[2]),
      up = m[5] / Math.hypot(m[4], m[5], m[6]),
      across = Math.abs(m[9]) / Math.hypot(m[8], m[9], m[10]);
    // Toe and heel of the boot, at its lower side edge.
    for (const reach of [0.34, -0.14]) sunk = Math.max(sunk, floor - (m[13] + ahead * reach - up * 0.14 - across * 0.17));
  }
  if (sunk) {
    hip.position.y += (sunk * Math.min(1, (0.93 - lean) / 0.05)) / direction.setFromMatrixScale(hip.parent.matrixWorld).y;
    hip.updateWorldMatrix(false, true);
  }
}
