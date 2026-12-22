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
/** The smaller broad Alpha has shorter legs than the Mega: fewer, longer running steps keep him heavy. */
const alphaPace = (speed: number) => 1 - 0.28 * runs(speed);
export const alphaCadence = (speed: number) => heavyCadence(speed) * alphaPace(speed);
/** After heavyGait: slow his run and drop the pelvis onto each contact. */
export function alphaStride(style: GaitStyle, speed: number, phase: number, standing: number): void {
  const run = runs(speed);
  if (!run) return;
  style.stepRate = alphaCadence(speed);
  style.pelvisHeight! -= 0.035 * run * standing * (0.5 + 0.5 * Math.cos((phase - 0.09) * Math.PI * 4));
}

/** How each locomotion clip carries the body: extra forward lean, fists up (+) or trailing (-), limp and arm swing. */
const carriage: Record<string, { lean: number; fists: number; back: number; limp: number; swing: number }> = {
  run: { lean: -0.1, fists: 0.75, back: 0, limp: 0, swing: 1.25 },
  'infected-run': { lean: 0.08, fists: 0, back: 0, limp: 0, swing: 1.5 },
  'infected-sprint': { lean: 0.3, fists: -0.45, back: 0.5, limp: 0, swing: 0.7 },
  'infected-frail': { lean: 0.02, fists: -0.55, back: 0, limp: 1, swing: 0.6 },
  'infected-lurch': { lean: 0.14, fists: 0.25, back: 0, limp: 0.55, swing: 1 },
  shamble: { lean: 0.06, fists: -0.7, back: 0, limp: 0.6, swing: 0.5 },
};
const plain = { lean: 0, fists: 0, back: 0, limp: 0, swing: 1 };

/** Refit the shared zombie clips to a broad, heavy body: a deep squat, long low
 * steps and flat shoe plants, with the pelvis sinking onto each landing foot. */
export function heavyGait(
  layers: CrowdLayers,
  style: GaitStyle,
  speed: number,
  moving: boolean,
  phase: number,
  standing: number,
  clip = '',
): void {
  const run = runs(speed),
    rate = heavyCadence(speed);
  layers.heavyGait = 1;
  layers.heavyClip = clip;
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
  heavySquat(style, moving ? 0.96 - 0.07 * landing : squat - 0.014 * landing, moving ? 0.3 : 1, standing);
  style.footRoll = 0;
}
/** Pelvis height of the resting squat, metres above the floor at standing scale 1. */
const squat = 0.86;
/** Low pelvis over feet set wide, knees pushed out over the toes. */
function heavySquat(style: GaitStyle, height: number, wide: number, standing: number): void {
  style.pelvisHeight = height * standing;
  style.widen = 0.1 * wide * standing;
  style.kneeOut = 0.28 * wide;
}

/** One key of a heavy pose, relative to the bind pose. Angles in radians: arms swing forward and up (+), out to the side
 * (+); elbows bend up (+); lean is forward (+); twist brings the right shoulder forward (+). */
interface HeavyKey {
  at: number;
  lean?: number;
  twist?: number;
  nod?: number;
  arms?: readonly [number, number];
  out?: readonly [number, number];
  elbows?: readonly [number, number];
  hip?: number;
}
const stance: Required<HeavyKey> = {
  at: 0,
  lean: 0.03,
  twist: 0,
  nod: 0,
  arms: [0, 0],
  out: [0.3, 0.3],
  elbows: [1.7, 1.7],
  hip: squat,
};
/** Left and right arm. Keys below 1 are the telegraph; 1..2 is the strike and its recovery (0.8 s). */
const heavyMoves: Record<string, readonly HeavyKey[]> = {
  // The ordinary blow: a right hook from the hip.
  strike: [
    { at: 0.75, lean: 0.02, twist: -0.6, hip: 0.7, arms: [0.55, -0.35], out: [0.15, 0.6], elbows: [1.9, 1.7] },
    { at: 1, lean: 0.05, twist: -0.7, hip: 0.69, arms: [0.6, -0.35], out: [0.1, 0.65], elbows: [1.9, 1.8] },
    { at: 1.24, lean: 0.36, twist: 0.65, hip: 0.7, arms: [-0.2, 1.3], out: [0.5, 0], elbows: [1.5, 0.3] },
    { at: 1.5, lean: 0.36, twist: 0.8, hip: 0.68, arms: [-0.25, 1.05], out: [0.5, -0.25], elbows: [1.5, 0.7] },
  ],
  // Both fists high over the head, then driven into the ground between the feet.
  'alpha.ground-slam': [
    { at: 0.25, lean: 0.25, hip: 0.66, arms: [-0.3, -0.3], elbows: [0.8, 0.8] },
    { at: 0.8, lean: -0.32, nod: 0.25, hip: 0.95, arms: [2.15, 2.15], out: [0.15, 0.15], elbows: [0.75, 0.75] },
    { at: 1, lean: -0.36, nod: 0.3, hip: 0.97, arms: [2.2, 2.2], out: [0.1, 0.1], elbows: [0.9, 0.9] },
    { at: 1.13, lean: 0.75, nod: -0.35, hip: 0.56, arms: [0.55, 0.55], out: [0.02, 0.02], elbows: [0.05, 0.05] },
    { at: 1.42, lean: 0.7, nod: -0.3, hip: 0.58, arms: [0.5, 0.5], out: [0.05, 0.05], elbows: [0.1, 0.1] },
  ],
  // Digs a load out of the ground on the right, hurls it one-handed across the body.
  'alpha.grab-throw': [
    { at: 0.4, lean: 0.62, twist: 0.3, nod: -0.2, hip: 0.58, arms: [0.1, 0.6], elbows: [0.9, 0.1] },
    { at: 1, lean: -0.22, twist: -0.6, nod: 0.1, hip: 0.82, arms: [1.0, 1.75], out: [0.1, 0.55], elbows: [0.5, 1.2] },
    { at: 1.14, lean: 0.35, twist: 0.6, hip: 0.72, arms: [-0.2, 1.2], out: [0.5, 0.0], elbows: [1.1, 0.1] },
    { at: 1.4, lean: 0.4, twist: 0.65, hip: 0.7, arms: [-0.1, 0.7], out: [0.5, -0.1], elbows: [1.2, 0.4] },
  ],
  // Arms open wide, then close around the victim and squeeze.
  'alpha.grab-human': [
    { at: 0.7, lean: 0.1, hip: 0.74, arms: [0.9, 0.9], out: [0.95, 0.95], elbows: [0.3, 0.3] },
    { at: 1, lean: 0.16, hip: 0.72, arms: [1.0, 1.0], out: [1.0, 1.0], elbows: [0.3, 0.3] },
    { at: 1.14, lean: 0.42, hip: 0.68, arms: [1.0, 1.0], out: [-0.1, -0.1], elbows: [1.0, 1.0] },
    { at: 1.5, lean: 0.12, nod: 0.2, hip: 0.8, arms: [0.75, 0.75], out: [-0.12, -0.12], elbows: [1.6, 1.6] },
  ],
  // A body held over the head in both hands, thrown straight ahead.
  'alpha.living-missile': [
    { at: 0.35, lean: 0.55, nod: -0.2, hip: 0.6, arms: [0.45, 0.45], out: [0.1, 0.1], elbows: [0.2, 0.2] },
    { at: 0.8, lean: -0.2, hip: 0.86, arms: [2.1, 2.1], out: [0.35, 0.35], elbows: [0.5, 0.5] },
    { at: 1, lean: -0.42, nod: 0.3, hip: 0.76, arms: [2.2, 2.2], out: [0.35, 0.35], elbows: [1.0, 1.0] },
    { at: 1.14, lean: 0.4, hip: 0.84, arms: [1.35, 1.35], out: [0.15, 0.15], elbows: [0.05, 0.05] },
    { at: 1.4, lean: 0.45, hip: 0.76, arms: [0.8, 0.8], out: [0.25, 0.25], elbows: [0.3, 0.3] },
  ],
  // Left, right, left: a volley of straight throws from the shoulder.
  'alpha.barrage': [
    { at: 0.5, lean: 0.0, twist: 0.4, hip: 0.78, arms: [0.3, 1.0], out: [0.6, 0.2], elbows: [2.0, 0.9] },
    { at: 1, lean: -0.08, twist: 0.65, hip: 0.76, arms: [0.5, 1.1], out: [0.7, 0.1], elbows: [2.1, 0.8] },
    { at: 1.12, lean: 0.2, twist: -0.5, hip: 0.74, arms: [1.4, 0.4], out: [0.0, 0.7], elbows: [0.1, 2.1] },
    { at: 1.36, lean: 0.2, twist: 0.5, hip: 0.74, arms: [0.4, 1.4], out: [0.7, 0.0], elbows: [2.1, 0.1] },
    { at: 1.6, lean: 0.2, twist: -0.5, hip: 0.74, arms: [1.4, 0.4], out: [0.0, 0.6], elbows: [0.1, 1.9] },
  ],
  // Chest out, arms thrown open, head back.
  'alpha.roar': [
    { at: 0.35, lean: 0.4, nod: -0.35, hip: 0.64, arms: [0.3, 0.3], out: [0.0, 0.0], elbows: [1.3, 1.3] },
    { at: 0.8, lean: -0.35, nod: 0.35, hip: 0.86, arms: [0.35, 0.35], out: [0.95, 0.95], elbows: [1.1, 1.1] },
    { at: 1.35, lean: -0.3, nod: 0.4, hip: 0.82, arms: [0.3, 0.3], out: [1.05, 1.05], elbows: [1.2, 1.2] },
  ],
  // Paws low like a bull, then rams with the right shoulder.
  'alpha.charge': [
    { at: 0.3, lean: 0.5, nod: -0.1, hip: 0.64, arms: [0.5, -0.3], out: [0.3, 0.3], elbows: [0.2, 0.7] },
    { at: 0.65, lean: 0.58, twist: 0.25, nod: -0.1, hip: 0.6, arms: [-0.35, 0.5], out: [0.3, 0.3], elbows: [0.7, 0.2] },
    { at: 1, lean: 0.6, twist: 0.45, hip: 0.68, arms: [-0.35, 0.5], out: [0.35, 0.1], elbows: [0.9, 1.9] },
    { at: 1.2, lean: 0.55, twist: 0.6, hip: 0.72, arms: [-0.4, 0.75], out: [0.4, 0.15], elbows: [0.8, 1.9] },
    { at: 1.5, lean: 0.1, twist: -0.25, hip: 0.8, arms: [0.3, 0.5], out: [0.6, 0.6], elbows: [1.0, 1.0] },
  ],
  // Coils into a deep crouch, leaps with both fists up and lands on them.
  'alpha.pounce': [
    { at: 0.8, lean: 0.5, nod: 0.1, hip: 0.54, arms: [-0.4, -0.4], out: [0.4, 0.4], elbows: [0.5, 0.5] },
    { at: 1, lean: 0.1, nod: 0.1, hip: 0.86, arms: [1.6, 1.6], out: [0.4, 0.4], elbows: [0.9, 0.9] },
    { at: 1.16, lean: 0.6, hip: 0.55, arms: [0.75, 0.75], out: [0.2, 0.2], elbows: [0.1, 0.1] },
    { at: 1.4, lean: 0.5, hip: 0.6, arms: [0.55, 0.55], out: [0.3, 0.3], elbows: [0.3, 0.3] },
  ],
  // Left forearm up as the shield, driven forward with the whole side.
  'alpha.shield-bash': [
    { at: 0.8, lean: 0.12, twist: 0.6, hip: 0.68, arms: [0.55, -0.2], out: [0.05, 0.5], elbows: [2.0, 1.2] },
    { at: 1, lean: 0.12, twist: 0.7, hip: 0.66, arms: [0.5, -0.25], out: [0.05, 0.5], elbows: [2.1, 1.2] },
    { at: 1.12, lean: 0.38, twist: -0.6, hip: 0.76, arms: [1.25, -0.3], out: [0.0, 0.5], elbows: [1.2, 0.9] },
    { at: 1.4, lean: 0.34, twist: -0.55, hip: 0.74, arms: [1.1, -0.2], out: [0.05, 0.5], elbows: [1.4, 1.0] },
  ],
};
const mixed = { lean: 0, twist: 0, nod: 0, hip: 0, arms: [0, 0], out: [0, 0], elbows: [0, 0] };
/** The pose at `at` (0..1 telegraph, 1..2 strike and recovery), from and back to the resting stance. */
function heavyKey(move: string, at: number): typeof mixed {
  const keys = heavyMoves[move] ?? [];
  let a: HeavyKey = stance,
    b: HeavyKey = { at: 2 };
  for (const key of keys) {
    if (key.at <= at) a = key;
    else {
      b = key;
      break;
    }
  }
  const u = Math.max(0, Math.min(1, (at - a.at) / Math.max(1e-6, b.at - a.at))),
    // Blows accelerate into their key; everything else eases.
    k = a.at === 1 ? u * u : u * u * (3 - 2 * u);
  for (const name of ['lean', 'twist', 'nod', 'hip'] as const) {
    const from = a[name] ?? stance[name];
    mixed[name] = from + ((b[name] ?? stance[name]) - from) * k;
  }
  for (const name of ['arms', 'out', 'elbows'] as const)
    for (const side of [0, 1]) {
      const from = (a[name] ?? stance[name])[side];
      mixed[name][side] = from + ((b[name] ?? stance[name])[side] - from) * k;
    }
  return mixed;
}
/** Clock of the ordinary blow for its two clips; undefined for every other clip. */
export const heavyStrike = (clip: string, phase: number): number | undefined =>
  clip === 'windup' ? phase : clip === 'swing' ? 1 + phase : undefined;
/** Clips that carry the body or just stand: their hunch is replaced, while reactions keep most of their own motion. */
const carrying = /^(idle|infected-|walk|run|shamble)/;
/** Whether the heavy body has its own version of a signature move. */
export const heavyMove = (move: string): boolean => move in heavyMoves;
/** Own the body during a signature move. `at`: 0..1 over the telegraph, then 1..2 over 0.8 s. */
export function heavySpecial(layers: CrowdLayers, style: GaitStyle, move: string, at: number, moving: boolean, standing: number): void {
  layers.heavyMove = move;
  layers.heavyAt = Math.min(2, at);
  layers.attack = undefined;
  layers.lean = layers.lunge = layers.throwPose = layers.lurch = 0;
  style.footRoll = 0;
  heavySquat(style, moving ? 0.9 : heavyKey(move, layers.heavyAt).hip, moving ? 0.3 : 1, standing);
}
/** Height of the pounce over its travel (0..1); the shoes leave the ground with it. */
export const heavyLeap = (move: string, flight: number): number =>
  move === 'alpha.pounce' && flight > 0 && flight < 1 ? 2.6 * flight * (1 - flight) : 0;
/** Clock of heavySpecial for a move that started, strikes and is seen at these ticks (the strike waits for travel). */
export const heavyClock = (start: number, active: number, travelling: boolean, end: number, tick: number): number =>
  tick < active ? Math.max(0, (tick - start) / Math.max(1, active - start)) : travelling ? 1 : 1 + Math.max(0, tick - end) / 48;

/** Carry the shoulders wide over the squat, the weight on the standing leg and the fists on a slow pendulum.
 * Left lands at phase 0, right half a cycle later; +x is forward and the left side is -z. */
export function heavyPose(rig: CharacterRig, rest: (node: Object3D) => Quaternion, layers: CrowdLayers, phase: number, unit: number): void {
  const weight = 1,
    stride = layers.heavyStride ?? 0,
    run = layers.heavyRun ?? 0;
  const { hip, torso, head } = rig;
  if (!hip || !torso) return;
  const rotate = (node: Object3D, axis: Vector3, angle: number) => node.quaternion.premultiply(turn.setFromAxisAngle(axis, angle * weight));
  // The clips' own hunch belongs to slimmer bodies: this one starts from the pose it was modelled in.
  const own = layers.heavyMove || carrying.test(layers.heavyClip ?? '') ? (stride ? 0.7 : 0.9) : 0.3;
  for (const node of [hip, torso]) node.quaternion.slerp(rest(node), own);
  if (layers.heavyMove) {
    const key = heavyKey(layers.heavyMove, layers.heavyAt ?? 0);
    rotate(hip, Y, key.twist * 0.25);
    rotate(torso, Y, key.twist * 0.75);
    rotate(torso, Z, -key.lean);
    if (head) {
      head.quaternion.slerp(rest(head), 0.8);
      rotate(head, Y, -key.twist * 0.7);
      rotate(head, Z, key.nod + key.lean * 0.45);
    }
    for (const [i, arm, forearm, side] of [
      [0, rig.armL, rig.foreArmL, 1],
      [1, rig.armR, rig.foreArmR, -1],
    ] as const) {
      if (arm) {
        arm.quaternion.copy(rest(arm));
        rotate(arm, X, side * key.out[i]);
        rotate(arm, Z, key.arms[i]);
      }
      if (forearm) {
        forearm.quaternion.copy(rest(forearm));
        rotate(forearm, Z, key.elbows[i]);
      }
    }
    if (layers.heavyAir)
      // Knees tucked, the right one trailing.
      for (const [leg, shin, tuck] of [
        [rig.legL, rig.shinL, 1.1],
        [rig.legR, rig.shinR, 0.5],
      ] as const) {
        if (leg) rotate(leg, Z, tuck * layers.heavyAir);
        if (shin) rotate(shin, Z, -1.2 * layers.heavyAir);
      }
    return;
  }
  const carry = (stride && carriage[layers.heavyClip ?? '']) || plain,
    cycle = phase * Math.PI * 2,
    support = Math.cos(cycle - 0.9) * stride,
    step = Math.cos(cycle) * stride,
    // A limp throws the body over the left leg only.
    limp = carry.limp * (0.5 + 0.5 * Math.cos(cycle - 0.6)) * stride,
    breath = stride ? 0 : Math.sin(cycle);
  hip.position.z -= (0.07 * support * weight) / unit;
  rotate(hip, Y, -0.065 * step);
  rotate(torso, X, -0.1 * support - 0.2 * limp);
  rotate(torso, Y, 0.195 * step * carry.swing);
  rotate(torso, Z, -(0.03 + 0.16 * run + carry.lean + 0.12 * limp + 0.02 * breath + 0.03 * Math.cos(cycle * 2) * stride));
  if (head) {
    rotate(head, X, 0.07 * support + 0.1 * limp);
    rotate(head, Y, -0.13 * step);
    rotate(head, Z, 0.6 * carry.lean);
  }
  for (const [arm, forearm, side] of [
    [rig.armL, rig.foreArmL, 1],
    [rig.armR, rig.foreArmR, -1],
  ] as const) {
    // Each fist swings against its own leg and trails the shoulder. The limping body lets its right arm hang.
    const swing = -side * Math.cos(cycle - 0.35) * stride * 0.38 * carry.swing,
      late = -side * Math.cos(cycle - 0.95) * stride * 0.38 * carry.swing,
      hang = side < 0 ? carry.limp * 0.5 : 0;
    if (arm) {
      arm.quaternion.slerp(rest(arm), weight);
      rotate(arm, X, side * (0.3 * (1 - 0.6 * stride) + 0.02 * breath + 0.3 * carry.back));
      rotate(arm, Z, swing - carry.back);
    }
    if (forearm) {
      forearm.quaternion.slerp(rest(forearm), weight);
      rotate(forearm, Z, Math.max(0.05, 1.7 - 0.95 * stride + (carry.fists - hang) * stride + late * 0.6 + 0.03 * breath));
    }
  }
}

/** Per-figure joint springs: the massive body takes a few frames to follow a clip and settles with a small overshoot. */
export interface HeavyJoints {
  time: number;
  /** How far a fallen body has rolled onto its front (0..1). */
  flat: number;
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
  shoulderBack = -0.45,
  torsoBend = 0.95;

/** Nobody this broad balances on one shoulder: on its side the trunk rolls onto its front and the legs stretch out. */
function rollFlat(rig: CharacterRig, rest: (node: Object3D) => Quaternion, lying: number, state: HeavyJoints, time: number): number {
  const { hip, head, torso, armL, armR } = rig;
  if (!hip?.parent || !head || !torso || !armL || !armR) return 0;
  const across = wrist.setFromMatrixPosition(armR.matrixWorld).sub(restDirection.setFromMatrixPosition(armL.matrixWorld)).normalize(),
    wanted = Math.max(0, Math.min(1, (Math.abs(across.y) - 0.3) / 0.35)) * lying,
    // The roll itself takes a third of a second, whatever the clip does.
    pace = Math.min(0.1, Math.max(0, time - state.time)) / 0.3;
  if (!state.joints.size) state.flat = wanted;
  state.flat += Math.max(-pace, Math.min(pace, wanted - state.flat));
  const share = state.flat * state.flat * (3 - 2 * state.flat);
  if (!share) return 0;
  const axis = direction.setFromMatrixPosition(head.matrixWorld).sub(restDirection.setFromMatrixPosition(hip.matrixWorld)).normalize();
  // Turn about the spine until the chest (torso +x) faces the floor.
  const m = torso.matrixWorld.elements,
    front = restDirection.set(m[0], m[1], m[2]);
  front.addScaledVector(axis, -front.dot(axis)).normalize();
  const down = wrist.set(0, -1, 0);
  down.addScaledVector(axis, -down.dot(axis)).normalize();
  const angle = Math.atan2(axis.dot(front.clone().cross(down)), front.dot(down));
  inverse.copy(hip.parent.matrixWorld).invert();
  hip.quaternion.premultiply(turn.setFromAxisAngle(axis.transformDirection(inverse), angle * share));
  for (const node of [rig.legL, rig.legR, rig.shinL, rig.shinR, rig.footL, rig.footR]) if (node) node.quaternion.slerp(rest(node), share);
  hip.updateWorldMatrix(false, true);
  // Then the raised end of the spine comes down: `slump` below level puts the stooped chest itself on the floor.
  const slump = -0.45;
  axis.setFromMatrixPosition(head.matrixWorld).sub(restDirection.setFromMatrixPosition(hip.matrixWorld)).normalize();
  const level = wrist.set(axis.x, 0, axis.z).normalize().multiplyScalar(Math.cos(slump));
  level.y = Math.sin(slump);
  inverse.copy(hip.parent.matrixWorld).invert();
  turn.setFromUnitVectors(axis.transformDirection(inverse), level.transformDirection(inverse));
  hip.quaternion.premultiply(swing.identity().slerp(turn, share));
  // The legs stay level behind it.
  for (const leg of [rig.legL, rig.legR]) if (leg) leg.quaternion.premultiply(turn.setFromAxisAngle(Z, -0.4 * slump * share));
  hip.updateWorldMatrix(false, true);
  return share;
}

/** On its back or side the body lets its arms fall to the floor. Needs current world matrices. */
export function heavyRepose(
  rig: CharacterRig,
  rest: (node: Object3D) => Quaternion,
  floor: number,
  state: HeavyJoints,
  time: number,
): void {
  const { hip, head, torso } = rig;
  if (!hip || !head) return;
  const upright = direction.setFromMatrixPosition(head.matrixWorld).sub(restDirection.setFromMatrixPosition(hip.matrixWorld)).normalize().y,
    lying = Math.max(0, Math.min(1, (0.7 - upright) / 0.35));
  if (upright > 0.9 && !state.flat) return;
  const flat = rollFlat(rig, rest, lying, state, time);
  // The clip rests on whatever limb is lowest, often an arm that moves below: settle the trunk itself.
  let gap = Infinity;
  for (const [node, radius] of [
    [rig.armL, 0.44 - 0.14 * flat],
    [rig.armR, 0.44 - 0.14 * flat],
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
  gap *= Math.max(flat, Math.min(1, 1.5 - support / 0.2)) * Math.max(flat, Math.min(1, (0.9 - upright) / 0.2));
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
    [rig.armL, rig.foreArmL, 0, 0.37],
    [rig.armR, rig.foreArmR, 0, 0.37],
    [rig.foreArmL, rig.handL, 0, 0.16],
    [rig.foreArmR, rig.handR, 0, 0.16],
    [rig.foreArmL, rig.handL, 1.45, 0.2],
    [rig.foreArmR, rig.handR, 1.45, 0.2],
    [head, head, 0, 0.24],
    [hip, hip, 0, 0.4],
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
    for (const reach of [0.4, -0.16]) sunk = Math.max(sunk, floor - (m[13] + ahead * reach - up * 0.14 - across * 0.2));
  }
  if (sunk) {
    hip.position.y += (sunk * Math.min(1, (0.93 - lean) / 0.05)) / direction.setFromMatrixScale(hip.parent.matrixWorld).y;
    hip.updateWorldMatrix(false, true);
  }
}
