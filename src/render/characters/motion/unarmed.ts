import { ease, pulse, tau, type Pose } from './pose';

// The flurry only has two to four display intervals before the contact
// key. Show compression immediately. Reserve more of recovery for the
// moving silhouette and plant the foot again before the next beat.
export function boxing(t: number, id: string): Pose {
  if (id.includes('kick') || id === 'knee') return kick(t, id);
  const left = id === 'jab',
    up = id === 'uppercut',
    turn = id === 'spinning-backfist';
  const wind = pulse(-0.104, 0.06, 0.2, t);
  const hit = ease(0.048, 0.2, t) * ease(left ? 0.59 : 0.731, 0.258, t);
  const follow = pulse(0.2, 0.39, 0.83, t);
  const settle = pulse(0.46, 0.711, 1, t);
  const swing = up ? 0.593 : left ? 0.35 : 0.489;
  const twist = (left ? -1 : 1) * (swing * hit - (up ? 0.748 : 0.466) * wind + 0.23 * follow);
  const lift = up ? hit + 0.51 * follow : 0;
  const load = up ? wind : 0;
  const p: Pose = {
    hip: [
      0.072 * load,
      0.361 * twist,
      0.018 * hit,
      0.033 * hit - 0.032 * wind,
      -0.041 - 0.044 * wind - 0.067 * load + 0.022 * hit - 0.029 * settle,
      0.049 * load - 0.06 * lift,
    ],
    torso: [0.123 * twist + 0.273 * load - 0.218 * lift, 0.725 * twist, -0.116 - 0.192 * hit + 0.295 * lift - 0.226 * load],
    chest: [0, 0.177 * twist, -0.044 + 0.082 * lift],
    head: [-0.043 - 0.15 * load + 0.062 * lift, -0.97 * twist, 0.102 + 0.135 * hit - 0.222 * lift],
    legL: [0.062, 0.132, 0.313 + 0.18 * wind + 0.198 * hit + 0.197 * load],
    shinL: [0, 0, -0.421 - 0.312 * wind - 0.217 * hit - 0.245 * load],
    footL: [0, 0.013, 0.128 + 0.151 * load],
    legR: [-0.116, -0.054, -0.079 + 0.274 * wind + 0.196 * load],
    shinR: [0, 0, -0.36 - 0.28 * wind - 0.421 * load],
    footR: [0, -0.113, 0.362 + 0.22 * load],
  };
  for (const s of ['L', 'R']) {
    const k = s === 'R' ? 1 : -1;
    const active = left ? k < 0 : k > 0;
    const extension = active ? hit : 0;
    p['arm' + s] = [
      -k * (0.15 + 0.031 * hit + 0.156 * wind),
      -0.065 * k - 0.101 * k * extension,
      0.372 + 1.228 * extension - (active ? 0.493 * wind : 0.285 * hit),
    ];
    p['foreArm' + s] = [0.524 * k - 0.316 * k * extension, 0.047 * k, 1.352 - 1.228 * extension + 0.207 * settle];
    p['hand' + s] = [k * 0.16, 0.07 * k, -0.058];
  }
  if (up) {
    // Drop the shoulder into a low coil, then lift the bent arm
    // above the eye line. The bracing hand stays beside the cheek.
    p.clavicleR = [-0.155 * hit, -0.09 * hit, -0.233 * wind + 0.044 * lift];
    p.armR = [-0.128 - 0.461 * wind, -0.153 - 0.391 * lift, 0.361 - 0.698 * wind + 0.995 * hit + 0.17 * follow];
    p.foreArmR = [0.097 + 0.1 * hit, 0.005, 1.358 - 0.532 * wind - 0.399 * hit - 0.055 * follow];
    p.armL = [0.119 + 0.317 * wind, 0.269 + 0.366 * hit, 0.342 + 0.212 * wind - 0.186 * hit];
    p.foreArmL = [-0.473, 0, 1.29 + 0.372 * hit];
  }
  if (turn) {
    const spin = pivot(t),
      open = ease(0.044, 0.194, t) * ease(0.719, 0.304, t);
    p.hip = [0.053 * open, spin, -0.074 * open, 0.051 * hit, -0.055 - 0.046 * wind, 0.057 * hit];
    p.torso = [0.086 * open, 0.27 * wind - 0.238 * hit + 0.091 * follow, -0.144 * hit - 0.265 * follow];
    p.head = [-0.042, -0.618 * hit + 0.661 * follow, 0.093 * hit];
    p.armR = [-0.217 - 1.31 * open, -0.054 + 0.153 * hit, 0.348 - 0.537 * open - 0.217 * wind];
    p.foreArmR = [0.317 - 0.367 * hit, 0.1, 1.217 + 0.472 * wind - 1.115 * open];
    p.armL = [0.16 + 0.218 * open, 0.278, 0.382 + 0.324 * wind - 0.38 * hit];
    p.foreArmL = [-0.595, -0.15, 1.346 + 0.24 * hit];
    p.legR = [-0.026, -0.08, -0.033 + 0.298 * open + 0.486 * follow];
    p.shinR = [0, -0.043, -0.365 - 0.97 * open - 0.367 * follow];
    p.footR = [-0.012, -0.13, 0.318 + 0.461 * open];
    ballTurn(p, t);
  }
  return p;
}

// A wide first quarter turn, then momentum carries the hips around
// the planted foot. Continue forward through 2π to avoid unwinding.
function pivot(t: number) {
  return 1.216 * ease(-0.028, 0.239, t) + (tau - 1.216) * ease(0.195, 0.831, t);
}

function kick(t: number, id: string): Pose {
  const turn = id === 'spin-kick',
    arc = turn || id === 'roundhouse-kick',
    knee = id === 'knee';
  const wind = pulse(-0.124, 0.064, 0.2, t);
  const lift = ease(0.026, 0.156, t) * ease(0.836, 0.41, t);
  const reach = ease(0.087, 0.2, t) * ease(0.596, 0.259, t);
  const chamber = lift * (1 - reach);
  const follow = pulse(0.215, 0.423, 0.764, t);
  const land = pulse(0.55, 0.81, 1, t);
  const yaw = turn ? pivot(t) : arc ? -0.33 * wind + 0.475 * reach + 0.574 * follow : 0.185 * lift - 0.295 * wind;
  const lean = arc ? 0.315 * lift + 0.155 * reach : 0.122 * lift;
  const p: Pose = {
    hip: [-0.135 * lift, yaw, 0.082 * reach, 0.054 * reach, -0.047 - 0.051 * wind + 0.019 * lift - 0.046 * land, -0.081 * lift],
    torso: [-lean, 0.31 * wind - 0.121 * reach - 0.507 * follow, -0.117 + (knee ? -0.116 : 0.263) * reach - 0.173 * land],
    chest: [-0.045 * reach, 0.173 * reach, -0.032],
    head: [0.46 * lean, 0.219 * wind - (arc ? 0.548 : 0.316) * reach + 0.374 * follow, 0.088 - 0.077 * reach],
    legL: [0.073 - 0.026 * lift, 0.115 + (arc ? 0.276 : 0.091) * lift, 0.303 + 0.192 * wind - 0.166 * lift + 0.228 * land],
    shinL: [0, 0, -0.422 - 0.347 * wind + 0.205 * lift - 0.397 * land],
    footL: [0, 0.038, 0.122 + 0.148 * land],
    legR: [-0.105 - (arc ? 0.464 : 0.05) * lift, -0.141 * lift, 0.038 + 0.253 * wind + 1.406 * chamber + (knee ? 2.039 : 1.739) * reach],
    shinR: [0, 0, -0.352 - 1.286 * chamber + (knee ? -2.135 : 0.286) * reach - 0.169 * land],
    footR: [0, 0, 0.277 - 0.457 * reach + 0.221 * chamber],
    armL: [0.171 + 0.323 * lift, 0.248, 0.39 + 0.219 * wind - 0.328 * reach],
    foreArmL: [-0.574, 0, 1.243 + 0.206 * lift],
    armR: [-0.136 - 0.407 * lift, 0, 0.355 + 0.305 * wind - 0.868 * reach],
    foreArmR: [0.371, 0, 1.128 - 0.743 * reach],
  };
  if (arc) {
    const around = turn ? Math.min(1.277, pivot(t)) : yaw;
    p.legR[1] = -around * lift - (turn ? 0.087 : 0.397) * reach - 0.664 * wind + 0.932 * follow;
    p.legR[2] -= 0.132 * reach;
    p.footR = [-0.114, -0.123 * lift, -0.32 * reach + 0.22 * chamber];
    p.armL = [0.23 + 0.711 * reach, 0.163, 0.374 + 0.227 * wind - 0.429 * lift];
    p.foreArmL = [-0.417, 0.223, 1.412 - 0.79 * reach];
    p.armR = [-0.17 - 0.551 * lift + 0.783 * reach, 0.063, 0.396 + 0.713 * wind - 1.537 * reach + 0.377 * follow];
    p.foreArmR = [0.253, 0.237, 1.118 - 0.831 * reach];
  }
  if (turn) ballTurn(p, t);
  if (knee) {
    p.armL = [0.196, 0.268, 0.404 + 0.915 * wind + 0.564 * lift];
    p.armR = [-0.19, -0.301, 0.301 + 0.847 * wind + 0.506 * lift];
    p.foreArmL = [-0.593, 0.054, 1.059 - 0.356 * reach];
    p.foreArmR = [0.54, 0.067, 1.124 - 0.574 * reach];
    p.footR[2] = 0.26 * reach;
  }
  return p;
}

// Bring the supporting ankle under the pelvis as the body turns.
// Let the heel rise onto the forefoot in the middle of the spin.
function ballTurn(p: Pose, t: number) {
  const w = ease(0.005, 0.158, t) * ease(0.978, 0.717, t);
  const a = p.hip;
  a[0] *= 1 - w;
  a[3] = (a[3] ?? 0) * (1 - w) + 0.078 * w;
  a[5] = (a[5] ?? 0) * (1 - w) - 0.149 * w;
  p.legL[0] += (-0.273 - p.legL[0]) * w;
  p.legL[1] *= 1 - w;
  p.legL[2] += (0.047 - a[2] - p.legL[2]) * w;
  p.shinL[2] += (-0.27 - p.shinL[2]) * w;
  p.footL[2] += (-0.114 - p.footL[2]) * w;
}
