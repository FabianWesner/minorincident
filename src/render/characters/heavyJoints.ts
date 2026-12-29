import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { CharacterRig } from './rig';

const turn = new Quaternion(),
  wrist = new Vector3();
const legLength = ({ shinL, footL }: CharacterRig) => (shinL?.position.length() ?? 1) + (footL?.position.length() ?? 1);
/** The Alpha's build: his legs stand bent in the bind pose already. */
export const shortLegs = (rig: CharacterRig) => legLength(rig) < 0.85;

/** Per-figure joint springs: the massive body takes a few frames to follow a clip and settles with a small overshoot. */
export interface HeavyJoints {
  time: number;
  /** Falls or rises by its own keys: always resting on its lowest point, ankles where it stood. */
  fall?: boolean;
  /** Plays a rise whose palms, seat and shoes bear on the road joint by joint (supportedRise.ts): the springs only follow it, and the arms still
   * lie where the fall left them by this share. */
  laid?: number;
  /** Where the pelvis was drawn last, in its parent's plane; unset while no heavy pose owns it. */
  pelvis?: { x: number; z: number };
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

/** Keep each shoulder inside the range its vest and sleeve can follow. */
export function heavyShoulders(rig: CharacterRig, rest: (node: Object3D) => Quaternion): void {
  if (rig.torso) {
    const base = rest(rig.torso),
      bend = rig.torso.quaternion.angleTo(base);
    if (bend > torsoBend) rig.torso.quaternion.slerp(base, 1 - torsoBend / bend);
  }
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

/** Ease every joint toward the clip, and with `posed` the pelvis over the planted shoes. */
export function heavyJoints(rig: CharacterRig, state: HeavyJoints, time: number, posed: boolean): void {
  const dt = Math.min(0.1, time - state.time);
  state.time = time;
  if (posed && rig.hip) {
    const at = rig.hip.position,
      last = (state.pelvis ??= { x: at.x, z: at.z }),
      k = 1 - Math.exp(-dt / 0.06);
    at.x = last.x += (at.x - last.x) * k;
    at.z = last.z += (at.z - last.z) * k;
  } else state.pelvis = undefined;
  for (const name of springJoints) {
    const node = rig[name];
    if (!node) continue;
    const joint = state.joints.get(name);
    if (!joint) {
      state.joints.set(name, { q: node.quaternion.clone(), spin: new Vector3() });
      continue;
    }
    if (state.laid !== undefined) {
      joint.q.copy(node.quaternion);
      joint.spin.set(0, 0, 0);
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
  shoulderBack = -0.45,
  torsoBend = 0.95;

/** Limb size against the Mega's, which the radii below were measured on. Needs current world matrices. */
function limbSize(rig: CharacterRig): number {
  return shortLegs(rig) ? (legLength(rig) * direction.setFromMatrixScale(rig.hip!.matrixWorld).y) / 0.786 : 1;
}

/** Bent over a shoe that stands flat, the body is not lying on anything. */
function flatShoe(foot: Object3D | undefined): boolean {
  return !!foot && foot.matrixWorld.elements[5] > 0.94 * Math.hypot(foot.matrixWorld.elements[4], foot.matrixWorld.elements[5], foot.matrixWorld.elements[6]);
}

/** On its back or side the body lets its arms fall to the floor. Needs current world matrices. */
export function heavyRepose(rig: CharacterRig, floor: number, state: HeavyJoints): void {
  const { hip, head, torso } = rig;
  if (!hip || !head) return;
  const upright = direction.setFromMatrixPosition(head.matrixWorld).sub(restDirection.setFromMatrixPosition(hip.matrixWorld)).normalize().y,
    lying = Math.max(0, Math.min(1, (0.7 - upright) / 0.35)) * (state.laid ?? 1);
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
  if (state.fall || state.laid !== undefined || flatShoe(rig.footL) || flatShoe(rig.footR)) gap = 0;
  gap *= Math.max(0, Math.min(1, 1.5 - support / 0.2)) * Math.min(1, (0.9 - upright) / 0.2);
  if (gap > 0) {
    hip.position.y -= gap / direction.setFromMatrixScale(hip.parent!.matrixWorld).y;
    hip.updateWorldMatrix(false, true);
  }
  const size = state.fall ? limbSize(rig) : 1;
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
      reach = tip === rig.handL || tip === rig.handR ? length + 0.35 * size : length;
    direction.divideScalar(length);
    // Rest the far end a limb's radius above the ground, without folding the arm through the chest.
    const y = Math.max(-0.55, Math.min(0.9, (0.24 * size - height) / reach)),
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

/** Where the ankles stand along the figure's own x axis. */
const ankles = 0;

/** A sprung arm lags its clip: lift a falling body by whatever its limbs still push into the floor. */
export function heavyFloor(rig: CharacterRig, floor: number, fall = false): void {
  const { hip, head } = rig;
  if (!hip?.parent || !head) return;
  const lean = direction.setFromMatrixPosition(head.matrixWorld).sub(restDirection.setFromMatrixPosition(hip.matrixWorld)).normalize().y;
  if (lean > 0.93 && !fall) return;
  const size = limbSize(rig);
  let sunk = fall ? -Infinity : 0;
  for (const [node, tip, along, radius] of [
    [rig.armL, rig.foreArmL, 0, 0.37],
    [rig.armR, rig.foreArmR, 0, 0.37],
    [rig.foreArmL, rig.handL, 0, 0.16],
    [rig.foreArmR, rig.handR, 0, 0.16],
    [rig.foreArmL, rig.handL, 1.45, fall ? 0.3 : 0.2],
    [rig.foreArmR, rig.handR, 1.45, fall ? 0.3 : 0.2],
    [head, head, 0, 0.24],
    [hip, hip, 0, 0.4],
    [rig.shinL, rig.shinL, 0, fall ? 0.13 : 0.27],
    [rig.shinR, rig.shinR, 0, fall ? 0.13 : 0.27],
  ] as const) {
    if (!node || !tip) continue;
    const y = node.matrixWorld.elements[13];
    sunk = Math.max(sunk, floor + radius * size - (y + (tip.matrixWorld.elements[13] - y) * along));
  }
  for (const foot of [rig.footL, rig.footR]) {
    if (!foot) continue;
    const m = foot.matrixWorld.elements,
      ahead = m[1] / Math.hypot(m[0], m[1], m[2]),
      up = m[5] / Math.hypot(m[4], m[5], m[6]),
      across = Math.abs(m[9]) / Math.hypot(m[8], m[9], m[10]);
    // Toe and heel of the boot, at its lower side edge.
    for (const reach of [fall ? 0.3 : 0.4, -0.16])
      sunk = Math.max(sunk, floor - (m[13] + (ahead * reach - up * (fall ? 0.25 : 0.14) - across * 0.2) * size));
  }
  if (fall && rig.footL && rig.footR) {
    // Pinned between the ankles' standing place and the hip.
    inverse.copy(hip.parent.matrixWorld).invert();
    const left = direction.setFromMatrixPosition(rig.footL.matrixWorld).applyMatrix4(inverse).x,
      right = direction.setFromMatrixPosition(rig.footR.matrixWorld).applyMatrix4(inverse).x;
    hip.position.x -= (left + right) / 2 - ankles;
  }
  if (sunk) {
    hip.position.y += (sunk * (fall ? 1 : Math.min(1, (0.93 - lean) / 0.05))) / direction.setFromMatrixScale(hip.parent.matrixWorld).y;
    hip.updateWorldMatrix(false, true);
  }
}
