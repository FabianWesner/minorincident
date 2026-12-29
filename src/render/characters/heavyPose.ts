import { Quaternion, Vector3, type Object3D } from 'three';
import type { CrowdLayers } from './crowdLayers';
import { carrying, falls, heavyFall, heavyKey, landing } from './heavyGait';
import { shortLegs } from './heavyJoints';
import { ease, pulse } from './motion/pose';
import type { CharacterRig } from './rig';

const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const turn = new Quaternion();
const rotate = (node: Object3D, axis: Vector3, angle: number) => node.quaternion.premultiply(turn.setFromAxisAngle(axis, angle));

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

const mixedKeys: number[] = [];
/** Monotone cubic through keys that begin with their time: no stop at each key, no overshoot into the floor. Reuses one array. */
function cubicKeys(keys: readonly (readonly number[])[], at: number): number[] {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] <= at) i++;
  const a = keys[i],
    b = keys[i + 1],
    span = b[0] - a[0],
    u = Math.max(0, Math.min(1, (at - a[0]) / span));
  const slope = (k: number, c: number) => {
    if (!k || k === keys.length - 1) return 0;
    const before = (keys[k][c] - keys[k - 1][c]) / (keys[k][0] - keys[k - 1][0]),
      after = (keys[k + 1][c] - keys[k][c]) / (keys[k + 1][0] - keys[k][0]);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  for (let c = 1; c < a.length; c++)
    mixedKeys[c] =
      a[c] * (1 + 2 * u) * (1 - u) ** 2 +
      b[c] * u * u * (3 - 2 * u) +
      span * (slope(i, c) * u * (1 - u) ** 2 - slope(i + 1, c) * u * u * (1 - u));
  return mixedKeys;
}
/** Legs of the leap over the way covered: they trail from the push, the knees come up over the top, the shoes reach down ahead of
 * him to land. Left then right thigh and knee, then the pitch of the whole body (+ leans back). */
const flightLegs: readonly (readonly number[])[] = [
  [0, -0.35, -0.6, 0.35, 0.55, -0.12],
  [0.22, -0.25, -0.75, 0.75, 0.85, 0.14],
  [0.52, 1.05, 0.5, 1.35, 1.25, 0.02],
  [0.8, 0.8, 0.45, 0.5, 0.45, -0.06],
  [1, 0.25, 0.1, 0.35, 0.3, -0.1],
];
/** What the Alpha adds to the resting stance: a deeper bow, the forearms lower. */
const slouch = { lean: 0.4, arms: 0.3, elbows: -0.5 };
/** What a broad body does on top of its stance. `sway`: standing, each fist rises and drops in turn; `look`: head, then trunk, then
 * the shoulders turn from side to side; `guard`: the fists sink from before the face; `drop`: moving, the forearms hang lower;
 * `beat`: a stronger arm swing; `heave`: once a cycle he draws himself up on a deep breath, jerks his head and sags again. */
interface Habit {
  sway?: number;
  look?: number;
  guard?: number;
  drop?: number;
  beat?: number;
  lean?: number;
  heave?: number;
}
const alphaHabits: Record<string, Habit> = {
  idle: { sway: 0.3, look: 0.06 },
  'infected-idle': { sway: 0.42, look: 0.12 },
  'infected-search': { sway: 0.2, look: 0.5, guard: 0.45 },
  walk: { drop: 0.45, beat: 1.7 },
  shamble: { drop: 0.1, beat: 1.8, lean: 0.12 },
  run: { beat: 1.35, lean: -0.08 },
  'infected-run': { drop: 0.1, beat: 1.4 },
  'infected-lurch': { beat: 1.5, lean: 0.1 },
  'infected-frail': { beat: 1.6 },
};
const megaHabits: Record<string, Habit> = {
  idle: { sway: 0.24, look: 0.08, guard: 0.35, heave: 0.6 },
  'infected-idle': { sway: 0.34, look: 0.18, guard: 0.4, heave: 1 },
  'infected-search': { sway: 0.16, look: 0.6, guard: 0.95, heave: 0.9 },
};
/** A glance goes over quickly and rests on each side. */
const glance = (cycle: number) => {
  const s = Math.sin(cycle);
  return s * (1.5 - 0.5 * s * s);
};

/** Carry the shoulders wide over the squat, the weight on the standing leg and the fists on a slow pendulum.
 * Left lands at phase 0, right half a cycle later; +x is forward and the left side is -z. */
export function heavyPose(
  rig: CharacterRig,
  rest: (node: Object3D) => Quaternion,
  home: Vector3,
  layers: CrowdLayers,
  phase: number,
  unit: number,
): void {
  const { hip, torso } = rig;
  if (!hip || !torso) return;
  if (heavyFall(layers.heavyClip)) {
    fallPose(rig, rest, layers.heavyClip!, phase);
    return;
  }
  const stride = layers.heavyStride ?? 0;
  // The clips' own hunch belongs to slimmer bodies: this one starts from the pose it was modelled in.
  const own = layers.heavyMove || carrying.test(layers.heavyClip ?? '') ? (stride ? 0.7 : 0.9) : 0.3;
  for (const node of [hip, torso]) node.quaternion.slerp(rest(node), own);
  // A clip change blends from the last drawn pose, which already holds the weight shift: measure it from the bind pose,
  // or every stage of an attack adds it again.
  if (!stride) {
    hip.position.x = home.x;
    hip.position.z = home.z;
  }
  if (layers.heavyMove) movePose(rig, rest, layers, unit);
  else carriedPose(rig, rest, layers, phase, unit);
}

/** Falling into the infection or rising from it: the whole body by its own keys. */
function fallPose(rig: CharacterRig, rest: (node: Object3D) => Quaternion, clip: string, phase: number): void {
  const { hip, torso, head } = rig;
  const [, pitch, thigh, bend, bow, swung, out, bent] = cubicKeys(falls[clip], phase),
    // The Alpha's shorter legs already stand bent in his bind pose: no squat on top of it at the standing end.
    upright = clip === 'infection-rise' ? (phase - 0.62) / 0.38 : 1 - phase / 0.42,
    slack = Math.max(0, Math.min(1, upright)) * (shortLegs(rig) ? 1 : 0),
    leg = thigh - 0.6 * slack,
    knee = bend - slack,
    lean = bow + slouch.lean * slack,
    arms = swung + slouch.arms * slack,
    elbows = bent + slouch.elbows * slack,
    set = (node: Object3D | undefined, axis: Vector3, angle: number) => {
      if (node) node.quaternion.copy(rest(node)).premultiply(turn.setFromAxisAngle(axis, angle));
    };
  // One knee and one hand lead; both meet at either end of the clip.
  const lead = Math.sin(Math.PI * Math.min(1, phase * (clip === 'infection-rise' ? 1.1 : 1))) ** 2;
  set(hip, Z, -pitch);
  hip.quaternion.premultiply(turn.setFromAxisAngle(X, 0.14 * lead));
  set(torso, Z, -lean);
  rotate(torso, X, -0.1 * lead);
  set(head, Z, 0.5 * lean + 0.3 * Math.min(1, pitch));
  for (const [legNode, shin, foot, arm, forearm, side] of [
    [rig.legL, rig.shinL, rig.footL, rig.armL, rig.foreArmL, 1],
    [rig.legR, rig.shinR, rig.footR, rig.armR, rig.foreArmR, -1],
  ] as const) {
    set(legNode, Z, leg + 0.12 * side * lead);
    if (legNode) rotate(legNode, X, side * 0.14);
    set(shin, Z, -knee);
    // Flat shoe while standing, toes stretched back once the shin lies.
    set(foot, Z, Math.max(-0.75, Math.min(0.9, pitch - leg + knee)) - 1.5 * Math.max(0, Math.min(1, (pitch - leg + knee - 0.9) / 0.6)));
    set(arm, X, side * out);
    if (arm) rotate(arm, Z, arms + 0.15 * side * lead);
    set(forearm, Z, elbows);
  }
}

/** A signature move or a blow, from and back to the resting stance. */
function movePose(rig: CharacterRig, rest: (node: Object3D) => Quaternion, layers: CrowdLayers, unit: number): void {
  const { hip, torso, head } = rig;
  const at = layers.heavyAt ?? 0,
    key = heavyKey(layers.heavyMove!, at);
  // From and back to his own resting stance.
  const rested = shortLegs(rig) ? Math.max(0, 1 - at / 0.3, (at - 1.6) / 0.4) : 0;
  key.lean += slouch.lean * rested;
  for (const i of [0, 1]) {
    key.arms[i] += slouch.arms * rested;
    key.elbows[i] += slouch.elbows * rested;
  }
  // The pelvis counters the trunk: back under a bow, across onto the leg the blow is loaded on.
  if (!layers.heavyAir) {
    hip.position.x -= (0.13 * key.lean) / unit;
    hip.position.z -= (0.09 * key.twist) / unit;
  }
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
  if (layers.heavyAir) flightPose(rig, Math.max(0, Math.min(1, (at - 1) / landing)), layers.heavyAir);
}

/** Standing, walking and running under the weight. */
function carriedPose(rig: CharacterRig, rest: (node: Object3D) => Quaternion, layers: CrowdLayers, phase: number, unit: number): void {
  const { hip, torso, head } = rig,
    stride = layers.heavyStride ?? 0,
    run = layers.heavyRun ?? 0;
  const carry = (stride && carriage[layers.heavyClip ?? '']) || plain,
    cycle = phase * Math.PI * 2,
    support = Math.cos(cycle - 0.9) * stride,
    step = Math.cos(cycle) * stride,
    // A limp throws the body over the left leg only.
    limp = carry.limp * (0.5 + 0.5 * Math.cos(cycle - 0.6)) * stride,
    breath = stride ? 0 : Math.sin(cycle);
  // Standing, the weight wanders from one leg to the other over the planted shoes.
  hip.position.z -= (0.07 * support + (stride ? 0 : 0.055 * Math.sin(cycle + 0.6))) / unit;
  if (!stride) rotate(hip, X, 0.035 * Math.sin(cycle + 0.6));
  rotate(hip, Y, -0.065 * step);
  rotate(torso, X, -0.1 * support - 0.2 * limp);
  rotate(torso, Y, 0.195 * step * carry.swing);
  rotate(torso, Z, -(0.03 + 0.16 * run + carry.lean + 0.12 * limp + 0.02 * breath + 0.03 * Math.cos(cycle * 2) * stride));
  // The Alpha looks out from between his shoulders, fists before the chest.
  const low = shortLegs(rig) ? 1 - 0.5 * stride : 0;
  const arms = (shortLegs(rig) ? alphaHabits : megaHabits)[layers.heavyClip ?? ''] ?? {},
    look = (arms.look ?? 0) * glance(cycle - 0.2),
    // He leans his weight over the leg on the side he looks to.
    shift = (arms.look ?? 0) * Math.sin(cycle - 0.35);
  hip.position.z -= (0.14 * shift) / unit;
  if (arms.heave) {
    // Sags low first, then up; the head snaps round at the top and the fists clench up late.
    const at = (phase + 0.62) % 1,
      up = (ease(0, 0.3, at) - ease(0.42, 0.62, at)) * arms.heave,
      sag = pulse(0.5, 0.7, 0.92, at) * arms.heave,
      snort = pulse(0.24, 0.33, 0.46, at) * arms.heave;
    rotate(torso, Z, 0.24 * up - 0.13 * sag);
    rotate(torso, X, 0.09 * snort);
    if (head) {
      rotate(head, Z, 0.1 * up - 0.24 * snort);
      rotate(head, X, 0.2 * snort);
    }
  }
  if (arms.look) rotate(hip, X, 0.09 * shift);
  rotate(torso, Z, -slouch.lean * low - (arms.lean ?? 0) * stride);
  rotate(torso, Y, 0.45 * look);
  rotate(torso, Z, -0.2 * (arms.guard ?? 0) * (1 - stride));
  if (head) {
    rotate(head, Z, slouch.lean * 0.45 * low);
    rotate(head, X, 0.07 * support + 0.1 * limp);
    rotate(head, Y, -0.13 * step);
    rotate(head, Z, 0.6 * carry.lean + 0.5 * (arms.lean ?? 0) * stride);
    // The head leads the trunk to the side it searches.
    rotate(head, Y, (arms.look ?? 0) * glance(cycle + 0.55));
    rotate(head, Z, 0.16 * (arms.look ?? 0) * Math.sin(2 * cycle + 0.4));
  }
  for (const [arm, forearm, side] of [
    [rig.armL, rig.foreArmL, 1],
    [rig.armR, rig.foreArmR, -1],
  ] as const) {
    // Each fist swings against its own leg and trails the shoulder. The limping body lets its right arm hang.
    const swing = -side * Math.cos(cycle - 0.35) * stride * 0.38 * carry.swing * (arms.beat ?? 1),
      late = -side * Math.cos(cycle - 0.95) * stride * 0.38 * carry.swing * (arms.beat ?? 1),
      hang = side < 0 ? carry.limp * 0.5 : 0;
    // Standing, one fist sinks while the other comes up; the elbow follows late.
    const heave = side * Math.sin(cycle + 0.6) * (arms.sway ?? 0),
      follow = side * Math.sin(cycle) * (arms.sway ?? 0);
    if (arm) {
      arm.quaternion.slerp(rest(arm), 1);
      rotate(arm, X, side * (0.3 * (1 - 0.6 * stride) + 0.02 * breath + 0.3 * carry.back));
      // The shoulders come round after the trunk, one ahead and one drawn back.
      rotate(arm, Z, swing - carry.back + slouch.arms * low + 0.5 * heave - 0.25 * (arms.guard ?? 0) + side * 0.3 * (arms.look ?? 0) * Math.sin(cycle - 0.8));
    }
    if (forearm) {
      forearm.quaternion.slerp(rest(forearm), 1);
      rotate(forearm, Z, Math.max(0.05, 1.7 + slouch.elbows * low - (arms.guard ?? 0) - 0.95 * stride + (carry.fists - hang) * stride + late * 0.6 + 0.03 * breath + follow - (arms.drop ?? 0) * stride));
    }
  }
}

/** Trunk, thighs and shins of the leap at `flight` (0..1). */
function flightPose(rig: CharacterRig, flight: number, weight: number): void {
  const [, thighL, thighR, kneeL, kneeR, pitch] = cubicKeys(flightLegs, flight);
  // Short legs already stand bent in the bind pose.
  const reach = shortLegs(rig) ? 0.75 : 1;
  rotate(rig.hip, Z, pitch * weight);
  for (const [leg, shin, foot, thigh, knee] of [
    [rig.legL, rig.shinL, rig.footL, thighL, kneeL],
    [rig.legR, rig.shinR, rig.footR, thighR, kneeR],
  ] as const) {
    if (leg) rotate(leg, Z, thigh * reach * weight);
    if (shin) rotate(shin, Z, -knee * reach * weight);
    // Toes trail behind the push and level out for the landing.
    if (foot) rotate(foot, Z, (0.5 * (knee - thigh) * flight - 0.35 * (1 - flight)) * weight);
  }
}
