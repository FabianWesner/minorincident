import { rack } from './strike';
import { ease, pulse, type Movement, type Pose } from './pose';

/** The hips give first, followed by a much shorter lag through the spine
 * and head. Keep the struck shoulder out of the face from overhead. */
export function flinch(t: number, side: number): Pose {
  const blow = pulse(-0.031, 0.16, 0.64, t),
    whip = pulse(0.068, 0.292, 0.712, t),
    recoil = pulse(0.327, 0.64, 1, t);
  const twist = side * (0.35 * blow - 0.145 * recoil);
  return {
    hip: [0.21 * twist, 0.37 * twist, 0.105 * blow, -0.106 * blow, -0.035 - 0.084 * recoil - 0.019 * blow, -0.142 * twist],
    torso: [0.43 * twist, 0.86 * twist, -0.124 + 0.323 * blow - 0.381 * recoil],
    chest: [0.091 * side * whip, -0.085 * side * recoil, 0.085 * whip],
    handL: [-0.29 * whip, 0, 0.138 * recoil - 0.36 * whip],
    handR: [0.28 * whip, 0, -0.24 * recoil],
    head: [0.226 * twist, 0.397 * twist, 0.24 * whip - 0.141 * recoil],
    armL: [0.116 + 0.591 * whip, -0.219, 0.11 - 0.707 * blow + 0.408 * recoil],
    foreArmL: [-0.238, 0.05, 0.754 + 0.573 * whip],
    armR: [-0.177 - 0.389 * blow, 0.269, 0.23 + 0.355 * whip],
    foreArmR: [0.295, -0.109, 0.472 + 0.659 * recoil],
    legL: [0.097, 0, 0.186 + 0.442 * recoil + 0.236 * blow],
    shinL: [0, 0, -0.349 - 0.515 * recoil],
    footL: [0, 0, 0.094],
    legR: [-0.05, -0.28, 0.348 + 0.313 * recoil - 0.38 * whip],
    shinR: [0, 0, -0.416 - 0.49 * recoil],
    footR: [0, 0, 0.085],
  };
}

/** Back, flank and folded falls share landing time. Hold the settled pose
 * for the last part of the track so a frozen body never stops mid-bounce. */
export function fall(t: number, side = 0, fold = 0): Pose {
  const bounce = pulse(0.687, 0.75, 0.889, t);
  const release = pulse(0.735, 0.823, 0.972, t);
  const strike = pulse(-0.18, 0.164, 0.501, t),
    tuck = pulse(0.09, 0.42, 0.725, t);
  const drop = ease(0.135, 0.633, t),
    lie = ease(0.38, 0.686, t),
    land = pulse(0.63, 0.691, 0.805, t);
  const drag = ease(0.435, 0.85, t),
    slack = ease(0.45, 0.931, t);
  const pitch = 1.48 * drop + 0.145 * strike - 0.075 * land;
  const rock = side * 1.41 * lie;
  const chest = -0.193 - 0.69 * tuck + 0.167 * lie - 0.08 * land;
  return {
    hip: [
      rock,
      side * 0.127 * drop + 0.105 * strike,
      pitch * (1 - 0.79 * side - 0.94 * fold) - 1.21 * fold * drop,
      -0.147 * drop,
      -0.035 - 0.373 * drop - 0.065 * tuck + 0.042 * land,
      0.119 * side * lie,
    ],
    torso: [-0.165 * strike, -0.243 * strike, chest - 0.309 * fold * lie],
    head: [0.226 * drag, 0.303 * slack, 0.294 * strike - 0.17 * tuck - 0.171 * lie + 0.079 * land],
    armL: [0.252 + 0.581 * drag, 0.213 * drop, -0.132 + 0.767 * strike + 0.491 * tuck - 0.297 * lie],
    armR: [-0.16 - 0.983 * drag, -0.14 + 0.294 * drop, 0.047 - 0.55 * strike + 0.792 * tuck - 0.117 * lie],
    foreArmL: [-0.194, -0.216, 0.426 + 0.517 * tuck + 0.29 * drop + 0.247 * bounce],
    foreArmR: [0.12, 0.071, 0.636 + 0.605 * strike - 0.371 * drag + 0.18 * release],
    handR: [0.46 * slack, 0, -0.231 * slack - 0.27 * release],
    handL: [-0.456 * slack, 0, -0.375 * slack + 0.232 * bounce],
    legL: [0.14 * lie, 0.193 * drop, 0.29 + 0.63 * tuck + 0.083 * land - 0.462 * drag + 0.35 * fold * drop],
    legR: [-0.241 * lie, -0.246 * drop, 0.035 + 0.749 * tuck + 0.448 * drop - 0.654 * drag],
    shinL: [0, 0, -0.392 - 0.748 * tuck + 0.267 * drag - 0.373 * fold * drop],
    shinR: [0, 0, -0.32 - 0.935 * tuck + 0.115 * drag - 0.35 * fold * drop],
    footL: [0, 0.13 * drag, 0.125 + 0.132 * tuck - 0.332 * drag],
    footR: [0, -0.236, 0.221 - 0.39 * drag],
  };
}

export function rise(t: number, prone = false, ground = fall): Pose {
  const push = pulse(0.02, 0.419, 0.804, t),
    swing = pulse(0.213, 0.551, 0.914, t),
    plant = pulse(0.401, 0.716, 0.965, t);
  const p = ground(1 - ease(0.021, 0.927, t), 0, prone ? 1 : 0);
  p.hip[1] += 0.266 * push;
  p.torso[2] -= 0.49 * push + 0.314 * plant;
  p.head[2] -= 0.301 * push;
  p.legL[2] += 0.52 * swing;
  p.shinL[2] -= 0.72 * swing;
  p.armR[2] -= 0.897 * push;
  p.foreArmR[2] += 0.34 * plant;
  p.armL[2] += 0.92 * swing;
  return p;
}

function parcel(t: number, receive = false): Pose {
  const reach = receive ? 1 - t : t;
  const open = ease(0.059, 0.418, reach) * ease(0.982, 0.571, reach);
  const lower = ease(0.611, 1, reach);
  const p: Pose = {
    hip: [0, -0.04, -0.045, (receive ? 0.073 : 0.209) * open, -0.02 - 0.034 * open],
    torso: [0.048 * open, 0.082 * open, -0.081 - 0.254 * open],
    head: [0, -0.074 * open, -0.18 + 0.16 * open],
    legL: [0.061, 0, 0.21 + 0.38 * open],
    legR: [-0.05, 0, 0.06 + 0.244 * open],
    shinL: [0, 0, -0.364 - 0.268 * open],
    shinR: [0, 0, -0.305 - 0.265 * open],
  };
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    p['arm' + s] = [0.092 * k, 0.26 * k, 0.389 + (receive ? 0.959 : 1.514) * open - 0.702 * lower];
    p['foreArm' + s] = [0.28 * k, 0.217 * k, 0.861 - 0.511 * open - 0.643 * lower];
    p['hand' + s] = [0.154 * k, 0, -0.171 * open];
  }
  return p;
}
/** Lead with the reaching elbow. The left knee draws in as the right
 * palm takes weight. The ground solver supplies the actual surface height. */
export function crawl(t: number): Pose {
  const sway = Math.sin(t * Math.PI * 2);
  const reach = Math.cos(t * Math.PI * 2);
  const p = fall(1, 0, 1);
  p.hip = [0.09 * sway, 0.045 * reach, -1.383, 0.045 * reach, -0.626 - 0.028 * sway * sway];
  p.torso = [0.141 * sway, 0.14 * reach, -0.048 + 0.06 * sway * sway];
  p.head = [-0.056, 0.212 * sway, 0.92 + 0.096 * reach];
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    const forward = k * reach;
    const lift = Math.max(0, -sway * k);
    p['arm' + s] = [-0.38 * k, -0.17 * k, 1.103 + 0.427 * forward + 0.272 * lift];
    p['foreArm' + s] = [0.269 * k, 0.071 * k, 1.048 - 0.42 * forward];
    p['hand' + s] = [0, 0, -0.86 + 0.287 * lift];
    p['leg' + s] = [-0.398 * k, 0, 0.464 - 0.437 * forward];
    p['shin' + s] = [0, 0, -0.782 + 0.654 * forward];
    p['foot' + s] = [0, -0.15 * k, -0.25];
  }
  return p;
}

// A loud report at arm's length. The first step catches the backward
// motion. Cover the eyes, then look back under the forearm before rising.
function shield(t: number): Pose {
  const jump = pulse(-0.02, 0.076, 0.217, t);
  const guard = ease(0.026, 0.137, t) * ease(0.862, 0.454, t);
  const crouch = ease(0.04, 0.198, t) * ease(0.951, 0.403, t);
  const look = pulse(0.28, 0.613, 0.948, t);
  const cover = ease(0.026, 0.121, t) * ease(0.837, 0.614, t);
  const catchStep = pulse(0.023, 0.137, 0.257, t);
  const settle = pulse(0.17, 0.261, 0.417, t);
  return {
    hip: [0.072 * guard, -0.194 * guard, 0, -0.112 * guard, -0.023 - 0.094 * crouch - 0.042 * settle, 0.044 * look],
    torso: [0.256 * guard, -0.513 * guard + 0.227 * look, -0.07 + 0.335 * jump - 0.561 * crouch + 0.141 * look],
    head: [0.196 * guard, -0.573 * jump + 0.684 * look, -0.196 * guard + 0.549 * look + 0.23 * jump],
    armL: [0.173 + 0.947 * jump + 0.727 * crouch, -0.162, -0.27 - 0.56 * guard + 0.665 * look],
    foreArmL: [-0.111, 0.113, 0.32 + 0.427 * guard],
    handL: [-0.366 * guard, 0, -0.37 * guard],
    armR: [-0.074 + 0.164 * cover - 0.38 * look, -0.072 * cover, -0.243 + 1.736 * cover + 0.356 * look],
    foreArmR: [0.26 * cover, 0, 0.29 + 1.411 * cover - 1.029 * look],
    handR: [0.313 * guard, 0.097, -0.28 * cover],
    legL: [0.076 + 0.185 * guard, 0.072, 0.132 + 0.817 * crouch],
    shinL: [0, 0, -0.283 - 0.751 * crouch],
    footL: [0, 0, 0.158],
    legR: [-0.113 - 0.142 * crouch, -0.136, 0.126 - 0.316 * guard + 0.247 * catchStep],
    shinR: [0, 0, -0.242 - 0.456 * crouch - 0.36 * catchStep],
    footR: [0, 0, 0.135 + 0.52 * guard],
  };
}

// First foot onto the running board, take the roof rail with the near
// hand, then turn the hips into the seat. The car view supplies the lift.
function board(t: number): Pose {
  const door = pulse(0, 0.239, 0.514, t);
  const step = pulse(0.152, 0.398, 0.681, t);
  const crouch = ease(0.29, 0.604, t);
  const hand = pulse(0.119, 0.387, 0.766, t);
  const turn = ease(0.426, 0.798, t);
  return {
    hip: [-0.072 * door, -0.83 * turn, 0, 0.052 * step, -0.035 - 0.145 * crouch, 0.075 * turn],
    torso: [0.18 * step, -0.344 * door - 0.22 * turn, -0.068 - 0.473 * crouch - 0.134 * door],
    head: [0.172 * step, 0.373 * door - 0.614 * step, -0.147 * step + 0.265 * crouch],
    armL: [0.211, -0.212, -0.137 + 2.214 * hand + 0.412 * turn],
    foreArmL: [-0.25, 0, 0.519 + 0.544 * turn],
    armR: [-0.174 - 0.461 * door, 0.073, 0.173 + 1.231 * door + 0.542 * crouch],
    foreArmR: [0.25, 0, 0.686 - 0.51 * door + 0.187 * crouch],
    legL: [0.097, 0, 0.28 + 1.278 * step + 0.88 * turn],
    shinL: [0, 0, -0.441 - 1.11 * step - 0.835 * turn],
    legR: [-0.116, -0.142, 0.026 + 1.346 * turn],
    shinR: [0, 0, -0.235 - 0.414 * step - 1.117 * turn],
    footL: [0, 0, 0.178],
    footR: [0, 0, 0.182 + 0.284 * step],
  };
}

export const reactions: Record<string, Movement> = {
  shield,
  'rack-grab': rack,
  'enter-car': board,
  hurt: t => flinch(t, 1),
  die: t => {
    const p = fall(t, 0.056);
    const rest = ease(0.437, 0.87, t);
    p.head[1] += 0.619 * rest;
    p.armR[0] -= 0.14 * rest;
    p.foreArmL[2] -= 0.46 * rest;
    p.foreArmR[2] -= 0.16 * rest;
    p.legR[0] -= 0.22 * rest;
    return p;
  },
  knockdown: t => fall(t),
  'get-up': t => rise(t),
  'get-up-prone': t => rise(t, true),
  crawl,
  carry: () => parcel(0),
  'hand-over': t => parcel(t),
  receive: t => parcel(t, true),
  equip: t => parcel(1 - t, true),
  interact: t => parcel(t),
};
