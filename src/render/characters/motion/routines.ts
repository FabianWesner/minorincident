import { ease, pulse, tau, type Movement, type Pose } from './pose';
import { residents } from './residents';

function stand(t: number) {
  return residents.idle(t);
}

/** Rest first on the heels, transfer to the seat with the hands out,
 * and push on the thighs before getting back to the feet. */
function bench(t: number, sit: number, standing = false) {
  const lower = ease(0.06, 0.919, sit);
  const fold = pulse(0, standing ? 0.71 : 0.46, 1, sit);
  const rock = pulse(0.62, 0.836, 1, sit);
  const breath = Math.sin(t * tau);
  const p = stand(0);
  // The chest leads and the pelvis tips after it, until the weight is over the shoes. The thighs keep their own angle.
  const tip = (standing ? 0.52 : 0.3) * fold;
  p.hip = [0, -0.023 * lower, -tip, -0.036 * lower, -0.454 * lower - 0.024 * rock];
  p.torso = [0.031 * breath, -0.081 * lower, -0.023 - 0.59 * fold + 0.07 * lower + 0.026 * breath];
  p.head = [0, 0.312 * breath, (0.146 + (standing ? 0.4 : 0.2)) * fold - 0.157 * lower - 0.093 * Math.sin(t * tau * 2)];
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    p['leg' + s] = [-0.119 * k, -0.098 * k, 0.081 + (1.504 + 0.04 * k) * lower + tip];
    p['shin' + s] = [0, 0, -0.146 - 0.553 * fold - (1.318 - 0.12 * k) * lower];
    p['foot' + s] = [0, -0.05 * k, 0.049 + 0.485 * fold - (0.157 + 0.129 * k) * lower];
    p['arm' + s] = [-0.077 * k - 0.286 * k * fold, 0, 0.016 + 0.447 * lower + (standing ? 0.684 : 1.114) * fold];
    p['foreArm' + s] = [0.248 * k, 0, 0.243 + 0.562 * lower + 0.097 * k * breath];
    p['hand' + s] = [0.07 * k, 0, -0.39 * lower];
  }
  return p;
}

function shoulder(p: Pose, lift: number, forward: number, inward: number) {
  p.armR = [inward, 0.105, forward];
  p.foreArmR = [0, 0.029, lift];
  p.handR = [0, 0, 0];
}

/** Length of a leg in the clips' own metres. */
const leg = 0.43;
/** Lower and shift the pelvis over feet that stay where they are: `bend` radians at each hip, `right` metres. */
export function sink(p: Pose, bend: number, right = 0) {
  const [roll = 0, yaw = 0, pitch = 0, x = 0, y = 0, z = 0] = p.hip ?? [];
  p.hip = [roll, yaw, pitch, x, y - leg * (1 - Math.cos(bend)), z + right];
  for (const s of ['L', 'R']) {
    const lean = right / leg;
    const [a, b, c] = p['leg' + s] ?? [0, 0, 0],
      [d, e, f] = p['shin' + s] ?? [0, 0, 0],
      [g, h, i] = p['foot' + s] ?? [0, 0, 0];
    p['leg' + s] = [a + lean, b, c + bend];
    p['shin' + s] = [d, e, f - 2 * bend];
    p['foot' + s] = [g - lean, h, i + bend];
  }
}

function carry(t: number, cane = false) {
  const p = residents['npc-walk'](t);
  const push = Math.cos(t * tau);
  p.torso[1] *= 0.53;
  p.torso[0] += 0.076 + 0.026 * push;
  if (cane) {
    // The right leg is the weak one: while it bears he sinks into that knee and hangs on the cane, then hurries off it.
    const plant = ease(0.084, 0.2, t) * ease(0.731, 0.51, t),
      load = Math.max(0, Math.sin(t * tau - 0.35)) ** 0.7;
    shoulder(p, 0.62 - 0.138 * push - 0.12 * load, 0.4 + 0.241 * push + 0.066 * plant, -0.16 - 0.1 * load);
    p.torso[0] += 0.2 * load - 0.05;
    p.torso[2] -= 0.33 + 0.14 * load;
    p.head[0] -= 0.14 * load;
    p.head[2] += 0.3 + 0.09 * load;
    // The free arm trails behind, half as wide.
    p.armL[2] = 0.22 + 0.19 * Math.cos(t * tau - 1.25);
    p.foreArmL[2] = 0.5 + 0.12 * Math.cos(t * tau - 1.7);
    p.legL[2] *= 0.8;
    p.legR[2] *= 0.66;
    sink(p, 0.2 + 0.42 * load, 0.045 * load);
  } else {
    shoulder(p, 1.001 + 0.071 * push, 0.389 - 0.128 * push, 0.024);
    p.armL[2] *= 0.828;
    p.head[1] -= 0.11 * push;
  }
  return p;
}

// A carrier grips under the two short edges. Keep this independent of
// the right-handed routine for shopping, phones and drinks.
function tray(p: Pose, angle: number, elbow: number, inward: number) {
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    p['arm' + s] = [inward * k, 0.337 * k, angle];
    p['foreArm' + s] = [0.26 * k, 0.079 * k, elbow];
    p['hand' + s] = [0.136 * k, 0, -0.162];
  }
}

function deliver(t: number) {
  const p = carry(t);
  p.torso[0] *= 0.23;
  p.torso[1] *= 0.33;
  tray(p, 0.411, 0.927, 0.187);
  return p;
}

// A change of owner starts a new story record. Continue the gesture at
// that frame instead of returning to the start pose with the new prop.
export function exchangeOffset(name: string, holding: boolean) {
  if (name === 'npc-give' && !holding) return 26;
  if (name === 'npc-sign' && holding) return 27;
  return 0;
}

function exchange(t: number, receive: boolean) {
  const u = receive ? 1 - t : t;
  const extend = ease(0.048, 0.428, u) * ease(0.905, 0.584, u);
  const letGo = ease(0.558, 0.933, u);
  const check = receive ? pulse(0.006, 0.133, 0.317, t) : 0;
  const p = stand(0);
  p.hip = [0, 0.023 * extend, 0, (receive ? 0.125 : 0.053) * extend, -0.018 - (receive ? 0.115 : 0.033) * extend, 0.004 * extend];
  p.torso = [0.017 * extend, 0.019 * extend, -0.098 - (receive ? 0.47 : 0.143) * extend - 0.169 * check];
  p.head = [0.067 * check, -0.06 * extend, 0.099 + (receive ? 0.248 : 0) * extend - 0.436 * check - 0.194 * letGo];
  // Keep the handle level as the knees bend on a raised kerb.
  const reach = 0.411 + (receive ? 0.919 : 0.591) * extend - 0.301 * letGo;
  tray(p, reach, 0.927 - 0.489 * extend - 0.636 * letGo, 0.187 - 0.17 * (receive ? extend : letGo));
  p.armL[2] += 0.57 * check;
  p.foreArmL[2] += check * (0.888 + 0.18 * Math.sin(t * tau * 11));
  p.handL[1] = 0.229 * check;
  p.legR[2] += 0.351 * extend;
  p.shinR[2] -= 0.436 * extend;
  p.legL[2] -= 0.14 * extend;
  p.shinL[2] -= 0.239 * extend;
  return p;
}

function wave(t: number, beckon = false) {
  const p = stand(t);
  const raised = beckon ? 1 : ease(0, 0.25, t) * ease(1, 0.77, t);
  const sweep = Math.sin(t * tau * 2);
  const draw = beckon ? 0.5 - 0.5 * Math.cos(t * tau * 2) : 0;
  p.torso[1] += 0.31 * raised - 0.293 * draw;
  p.torso[2] -= 0.113 * raised + 0.146 * draw;
  p.head[1] -= 0.216 * raised + 0.112 * sweep;
  p.head[2] += 0.227 * raised;
  p.armR = [-0.136 - raised * (0.929 + 0.217 * sweep), 0.167, 0.211 + raised * 1.23 + draw * 0.749];
  p.foreArmR = [0.123 + raised * (0.42 + 0.414 * sweep), 0.269, 0.204 + 1.302 * raised - draw * 0.271];
  p.handR = [-0.404 * sweep, 0, -0.23 - draw * 0.378];
  if (beckon) {
    // Reach wide of the helmet, then cup the hand toward
    // the chest. Keep the two elbows clear of the brim in silhouette.
    p.hip = [-0.078 * sweep, 0.11 * draw, 0, 0.059 * draw, -0.042 * draw, -0.049 * sweep];
    p.armR = [0.643 - 0.375 * draw, -0.812 + 0.347 * draw, 2.385 - 1.324 * draw];
    p.foreArmR = [0.249 * sweep, 0.233 * draw, 0.213 + 1.308 * draw];
    p.handR = [-0.66 * sweep, 0, -0.087 + 0.465 * draw];
    p.armL = [0.753, -0.251, 1.012 - 0.888 * draw];
    p.foreArmL = [-0.169, 0, 0.982 + 0.815 * draw];
    p.legL[2] += 0.295;
    p.shinL[2] -= 0.357;
  }
  return p;
}

function garden(t: number) {
  const p = stand(t);
  const tilt = Math.sin(t * tau);
  p.torso = [0.128, 0.213 * tilt, -0.286 - 0.062 * tilt];
  p.head = [0.04, 0.213 + tilt * 0.29, -0.338];
  p.armL = [0.35, -0.561, -0.392];
  p.foreArmL = [-0.68, 0, 1.641];
  shoulder(p, 0.78 + 0.145 * tilt, 0.729 - 0.042 * tilt, -0.094 - 0.122 * tilt);
  return p;
}
function converse(t: number) {
  const p = stand(t);
  const gesture = pulse(0.06, 0.256, 0.544, t);
  const reply = pulse(0.358, 0.646, 0.977, t);
  const nod = Math.sin(t * tau * 5);
  p.torso[2] -= 0.084 * reply;
  p.head[2] += 0.16 * gesture - (0.18 + nod * 0.124) * reply;
  p.armR = [-0.127 - 0.358 * gesture, 0.089, 0.31 * gesture + 0.21 * reply];
  p.foreArmR = [0.092, 0.115, 0.269 + 1.352 * gesture + 0.922 * reply];
  p.handR = [0.638 * gesture, 0, 0.277 * gesture];
  p.armL = [0.11 + 0.287 * reply, -0.106, 0.553 * reply];
  p.foreArmL[2] += (1.332 + 0.127 * nod) * reply;
  return p;
}
function glance(t: number) {
  const p = stand(t);
  const start = pulse(0, 0.116, 0.401, t),
    turn = start - pulse(0.42, 0.649, 0.919, t);
  p.head = [-0.162 * turn, 0.947 * turn, -0.138 + 0.24 * start];
  p.torso[1] += 0.357 * turn;
  p.armR[2] += 0.441 * start;
  p.foreArmR[2] += 0.734 * start;
  return p;
}

/**
 * The seated hold with the thighs pitched down by `thigh` radians about the hip and the knees opened by the same angle, so the
 * shins stay vertical: the hip rises (or, negative, sinks) while the feet keep their ground contact. The civilian pose atlas
 * solves the angle per body for each seat height (civilianPoses.ts `sitRows`).
 */
export function seatedAt(t: number, thigh: number) {
  const p = bench(t, 1);
  for (const s of ['L', 'R']) {
    p['leg' + s][2] -= thigh;
    p['shin' + s][2] += thigh;
  }
  return p;
}

export const routines: Record<string, Movement> = {
  'npc-sit': t => bench(t, 1),
  'npc-sit-down': t => bench(0, t),
  'npc-stand-up': t => bench(0, 1 - t, true),
  'npc-gesture': t => converse(t),
  'npc-water': t => garden(t),
  'npc-carry': t => carry(t),
  'npc-cane': t => carry(t, true),
  'npc-give': t => exchange(t, false),
  'npc-wave': t => wave(t),
  'npc-glance': t => glance(t),
  'npc-sign': t => exchange(t, true),
  'npc-wave-in': t => wave(t, true),
  'parcel-walk': t => deliver(t),
};
