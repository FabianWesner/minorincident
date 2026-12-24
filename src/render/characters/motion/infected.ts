import { Euler, Quaternion } from 'three';
import type { CharacterRig } from '../rig';
import { crawl, fall, flinch, rise } from './impact';
import { stride } from './travel';
import { ease, pulse, tau, type Movement, type Pose } from './pose';

function lurk(t: number, search = false): Pose {
  const sway = Math.cos(t * tau),
    breath = Math.sin(t * tau * 2);
  const twitch = pulse(0.069, 0.129, 0.256, t) - pulse(0.413, 0.51, 0.691, t);
  const glance = search ? 0.59 * Math.sin(t * tau) : 0.248 * twitch;
  return {
    hip: [0.068 * sway, -0.081 * sway, 0, 0, -0.049 - 0.023 * breath, 0.037 * sway],
    torso: [0.046 + 0.079 * sway, 0.111 * sway + 0.39 * glance, -0.356 - 0.082 * breath],
    head: [-0.1 + 0.15 * twitch, glance, 0.46 + 0.09 * twitch - 0.049 * breath],
    armL: [0.211, -0.214, 0.379 + 0.14 * breath],
    foreArmL: [-0.11, 0.07, 0.29 + 0.154 * twitch],
    handL: [0.11, 0, -0.531],
    armR: [-0.047, 0.162, 1.12 - 0.258 * sway + 0.236 * twitch],
    foreArmR: [0.089, 0.079, 0.341],
    handR: [-0.228, 0.08, -0.42 + 0.163 * breath],
    legL: [0.102, 0.078, 0.369],
    shinL: [0, 0, -0.693],
    footL: [0, 0.224, 0.266],
    legR: [-0.114, -0.065, 0.187],
    shinR: [0, 0, -0.413],
    footR: [0, -0.28, 0.205],
  };
}

/** A heel drag, a pitching stagger and a deliberate sprint. Keep the sick
 * shoulder lower on one side and let the wrist arrive after the elbow. */
function pursuit(t: number, speed: number): Pose {
  const beat = t * tau,
    drag = 1 - speed;
  const sway = Math.sin(beat - 0.437),
    pump = Math.cos(beat);
  const p = stride(t, speed);
  p.hip[0] += 0.097 * drag * sway;
  p.hip[4] = -0.046 - 0.019 * drag + 0.036 * speed * speed - 0.027 * Math.sin(2 * beat) - 0.019 * drag * sway;
  // One damaged side dangles through the stride. The high shoulder
  // catches up in a short jerk, then the wrist trails behind it.
  const hitch = pulse(0.136, 0.292, 0.574, t);
  const lag = Math.sin(beat - 1.17);
  p.torso = [
    0.196 * drag + 0.118 * sway + 0.059,
    0.186 * pump + 0.199 * speed * pump,
    -0.405 - 0.127 * speed + 0.169 * drag * sway - 0.094 * hitch,
  ];
  p.head = [-0.31 * drag - 0.107 + 0.093 * pump, -0.168 * pump + 0.16 * hitch, 0.36 + 0.11 * speed + 0.241 * pulse(0.23, 0.41, 0.534, t)];
  p.armL = [0.238 - 0.059 * speed, -0.274, -0.068 + 0.536 * speed - (0.303 + 0.637 * speed) * pump];
  p.armR = [-0.313 * drag - 0.104, 0.217, 1.379 - 0.357 * speed + (0.204 + 0.497 * speed) * pump + 0.216 * hitch];
  p.foreArmL = [-0.211, -0.04, 0.231 + 0.581 * speed - 0.188 * lag];
  p.foreArmR = [0.243, 0.109, 0.297 + 0.458 * speed + 0.221 * sway - 0.183 * hitch];
  p.handL = [0.217, 0, -0.487 + 0.31 * lag];
  p.handR = [-0.27, 0.226, -0.32 - 0.411 * drag - 0.306 * lag];
  p.legR[2] *= 0.48 + 0.52 * speed;
  p.shinR[2] *= 0.602 + 0.398 * speed;
  return p;
}

/** Game windup reaches the contact frame at half of this visual track.
 * InfectedMoves supplies the recovery tail, including an interrupted dash. */
export function lunge(t: number): Pose {
  const coil = pulse(-0.076, 0.292, 0.492, t);
  const reach = ease(0.283, 0.5, t) * ease(0.902, 0.595, t);
  const snap = pulse(0.486, 0.602, 0.854, t),
    drag = pulse(0.566, 0.759, 1, t);
  const p = lurk(0);
  p.torso = [
    0.135 * coil - 0.127 * drag,
    -0.461 * coil + 0.201 * reach + 0.317 * drag,
    -0.264 + 0.177 * coil - 0.337 * reach - 0.117 * drag,
  ];
  p.head = [0.17 * coil, 0.32 * coil - 0.113 * reach, 0.137 + 0.23 * reach - 0.321 * snap];
  p.hip = [0, -0.157 * coil, 0.026, 0.089 * reach - 0.041 * coil, -0.045 - 0.048 * coil - 0.022 * reach];
  p.armL = [0.106 + 0.538 * coil, -0.196, 0.69 + 0.93 * reach + 0.286 * coil - 0.29 * drag];
  p.armR = [-0.192 - 0.527 * coil, 0.163, 0.53 - 0.334 * coil + 1.328 * reach + 0.261 * drag];
  p.foreArmL = [-0.185, 0, 0.619 - 0.283 * reach + 0.224 * snap];
  p.foreArmR = [0.061, 0, 0.46 - 0.241 * reach + 0.147 * snap];
  p.handR = [-0.19, 0, -0.179 - 0.55 * snap - 0.389 * coil + 0.183 * drag];
  p.handL = [0.139, 0, -0.091 - 0.448 * snap - 0.294 * coil - 0.187 * drag];
  p.legL[2] += 0.35 * reach;
  p.shinL[2] -= 0.228 * reach;
  return p;
}
const rotation = new Quaternion(),
  angles = new Euler();
export function lungeLayer(rig: CharacterRig, t: number) {
  const pose = lunge(t);
  const w = ease(-0.031, 0.176, t) * ease(1, 0.714, t);
  for (const name of ['torso', 'head', 'armL', 'armR', 'foreArmL', 'foreArmR'] as const) {
    const [x, y, z] = pose[name];
    rig[name].quaternion.slerp(rotation.setFromEuler(angles.set(x, y, z, 'YXZ')), w);
  }
}

/** Grab, strain, close, and tear away on the last beat of the existing rescue window. */
export function bite(t: number): Pose {
  const p = seize(t),
    // The jaws hold; then the trunk comes back over the shoes, so whatever follows starts from a standing body.
    back = 0.8 * ease(0.86, 1, t);
  if (!back) return p;
  const start = seize(0.1);
  for (const part of Object.keys(p)) p[part] = p[part].map((v, i) => (v ?? 0) + ((start[part][i] ?? 0) - (v ?? 0)) * back) as unknown as Pose[string];
  return p;
}
function seize(t: number): Pose {
  const catchUp = ease(0, 0.176, t),
    strain = Math.sin(t * tau * 2) * pulse(0.09, 0.382, 0.84, t);
  const pull = pulse(0.18, 0.567, 0.956, t),
    snap = ease(0.62, 0.86, t),
    close = ease(0.45, 0.8, t);
  const p = lunge(0.502);
  // Brace first. Keep both elbows above the wrists as the victim
  // pulls away, then throw the near shoulder across the final bite.
  // Slip outside the victim's shoulder, clear of the helmet, before
  // turning in. Counter-rotate both elbows to keep the sleeves in reach.
  const slip = ease(0.478, 0.862, t);
  // The pelvis sinks between bent knees: thrown forward over straight legs, the whole body tips like a plank.
  p.hip = [-0.051 * pull, 0.057 * strain, 0, 0.09 * catchUp + 0.04 * snap, -0.077 - 0.041 * pull - 0.06 * close, -0.072 * slip];
  p.torso = [0.117 * strain - 0.2 * slip, -0.097 * pull + 0.192 * slip - 0.18 * snap, -0.667 + 0.116 * pull - 0.173 * snap];
  p.head = [-0.176 * strain - 0.277 * snap, 0.149 * pull - 0.525 * slip + 0.092 * snap, 0.513 + 0.209 * pull + 0.231 * slip];
  p.armL = [0.33 - 0.261 * catchUp, -0.094 - 0.49 * slip, 1.901 - 0.32 * pull + 0.227 * snap];
  p.armR = [-0.29 + 0.267 * catchUp, 0.094 - 0.49 * slip, 1.985 - 0.212 * pull + 0.217 * snap];
  p.foreArmL = [-0.21 - 0.16 * catchUp - 0.32 * slip, 0, 0.42 + 0.297 * pull];
  p.foreArmR = [0.197 + 0.116 * catchUp - 0.32 * slip, 0, 0.307 + 0.389 * pull];
  p.handR = [-0.283, 0, -0.366 - 0.289 * strain - 0.279 * snap];
  p.handL = [0.36, 0, -0.45 + 0.327 * pull - 0.172 * strain];
  // The grip stays below the face: it bites over its own hands.
  for (const s of ['L', 'R']) {
    p['arm' + s][2] -= 0.3 + 0.2 * close;
    p['foreArm' + s][2] += 0.3 * close;
  }
  return p;
}

// Fold the lower arm ahead of the chest instead of spreading its hand
// perpendicular to the ground. Roll the far knee past the near one.
export function landing(t: number, flank = false, front = false): Pose {
  const p = fall(t, flank ? 1 : 0, front ? 1 : 0);
  const reach = ease(0.28, 0.65, t),
    settle = ease(0.442, 0.765, t);
  if (flank) {
    p.hip[0] += 0.161 * settle;
    p.armR = [0.361 * reach, 0.129 * reach, 1.289 * reach];
    p.foreArmR = [0.331 * reach, 0.26 * reach, 0.527 * reach];
    p.armL = [-0.496 * reach, -0.387 * reach, 0.797 * reach];
    p.foreArmL = [-0.486 * reach, -0.636 * reach, 1.103 * reach];
    p.legR = [0.079 * settle, 0, 0.285 * reach];
    p.shinR = [0, 0, -0.644 * reach];
    p.legL = [-0.476 * settle, 0, 0.993 * reach];
    p.shinL = [0, 0, -1.167 * reach];
  } else if (front) {
    p.hip[2] -= 0.203 * settle;
    p.legL[2] -= 0.214 * settle;
    p.legR[2] -= 0.061 * settle;
    p.foreArmR[2] += 0.14 * settle;
  } else {
    p.hip[2] += 0.05 * settle;
    p.legL[2] += 0.289 * settle;
    p.legR[2] += 0.372 * settle;
    p.shinR[2] -= 0.315 * settle;
    p.armR[2] -= 0.194 * settle;
    p.armL[2] -= 0.178 * settle;
    p.head[2] += 0.104 * settle;
  }
  return p;
}

export const turned: Record<string, Movement> = {
  'infected-idle': t => lurk(t),
  'infected-search': t => lurk(t, true),
  shamble: t => pursuit(t, 0.14),
  'infected-run': t => pursuit(t, 0.808),
  'infected-frail': t => pursuit(t, 0.02),
  'infected-lurch': t => pursuit(t, 0.47),
  'infected-sprint': t => pursuit(t, 1),
  windup: t => lunge(0.5 * t),
  swing: t => bite(t),
  hurt: t => flinch(t, 1),
  'stagger-left': t => flinch(t, -1),
  'stagger-right': t => flinch(t, 1),
  knockdown: t => landing(t),
  'get-up': t => rise(t, false, u => landing(u)),
  flung: t => landing(t, true),
  die: t => landing(t),
  'death-back': t => landing(t),
  'death-side': t => landing(t, true),
  'death-crumple': t => landing(t, false, true),
  crawl,
};

/** A turned resident sways on the spot and jerks aside now and then, within a tenth of a second instead of one frame. */
export function restlessYaw(seconds: number) {
  return Math.sin(seconds * 1.7) * 0.14 + 0.18 * ease(0.5, 0.97, Math.sin(seconds * 7.3));
}
