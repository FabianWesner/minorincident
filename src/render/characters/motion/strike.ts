import { meleeChains, strikePlanes } from '../../../data/meleeCombos';
import { boxing } from './unarmed';
import { Euler, Quaternion, type Object3D } from 'three';
import { ease, pulse, type Movement, type Pose } from './pose';

const euler = new Euler(),
  q = new Quaternion(),
  world = new Quaternion();
const hands = ['hip', 'torso', 'spine', 'chest', 'clavicleR', 'armR', 'foreArmR'];

/** Pose the whole glove. Undo the accumulated shoulder rotation so the long
 * silhouette on its socket actually sweeps through the aim at contact. */
function glove(p: Pose, yaw: number, pitch: number, roll = 0) {
  world.identity();
  for (const id of hands) {
    const j = p[id];
    if (j) world.multiply(q.setFromEuler(euler.set(j[0], j[1], j[2], 'YXZ')));
  }
  world.invert().multiply(q.setFromEuler(euler.set(roll, yaw, pitch, 'YXZ')));
  euler.setFromQuaternion(world, 'YXZ');
  p.handR = [euler.x, euler.y, euler.z];
}

/** Distinct anticipation, contact, drag and return. A strike is sampled from
 * the fixed simulation deadlines. There are no combat events in this file. */
function arc(t: number, id: string, side: number, high: boolean): Pose {
  const coil = pulse(-0.15, 0.077, 0.2, t);
  const reach = ease(0.062, 0.2, t) * ease(0.76, 0.27, t);
  const trail = pulse(0.2, 0.441, 0.93, t);
  const recover = pulse(0.48, 0.75, 1, t);
  const axe = id === 'fire-axe' || id === 'shovel',
    tip = id === 'knife';
  const heavy = axe || id === 'nail-bat' || high;
  // Delay the free hand and the return of the shoulders after contact.
  // Both accents are zero at the engine's contact key.
  const lag = pulse(0.2, heavy ? 0.53 : 0.4, 0.88, t);
  const check = pulse(0.2, 0.28, 0.48, t);
  const sink = (heavy ? 0.038 : 0.017) * check;
  const arc = high ? 0.32 : tip ? 0.26 : id === 'katana' ? 1.16 : 0.92;
  const twist = side * arc * (-0.87 * coil + 1.02 * trail) + 0.23 * reach;
  const dip = (heavy ? 0.075 : 0.042) * coil + 0.047 * reach + 0.02 * trail;
  const angle = high ? 1.36 * coil - 0.52 * trail : 0.317 * coil - 0.195 * trail;
  const p: Pose = {
    hip: [0.046 * twist, 0.259 * twist, -0.04, -0.048 * coil + 0.04 * reach, -0.035 - dip - sink, -0.048 * twist],
    torso: [-0.134 * twist, 0.74 * twist, -0.087 - 0.164 * reach - 0.27 * trail + 0.08 * coil],
    spine: [0.069 * side * lag, -0.108 * side * recover, -0.14 * check + 0.072 * lag],
    chest: [-0.025 * side * reach, 0.089 * twist + side * 0.123 * lag, -0.07 * trail],
    clavicleL: [0.066 * lag, -0.114 * side * lag, 0.113 * check],
    head: [0.085 * twist, -0.65 * twist, 0.061 + 0.091 * reach + 0.152 * trail],
    legL: [0.08, 0.04, 0.45 + 0.25 * reach + 0.12 * coil],
    legR: [-0.035, -0.171, -0.113 + 0.232 * coil],
    shinL: [0, 0, -0.416 - 0.49 * reach - 0.18 * coil],
    shinR: [0, 0, -0.27 - 0.347 * coil],
    footL: [0, 0.111, 0.031 + 0.239 * reach],
    footR: [0, -0.099, 0.248 + 0.153 * coil],
    armL: [0.03, -0.21 + 0.53 * twist, 0.361 - 0.447 * reach + 0.33 * coil + 0.27 * trail],
    foreArmL: [-0.57, -0.09, 0.879 + 0.32 * reach - 0.382 * lag],
    handL: [-0.14 - 0.19 * lag, 0.13, 0.06 - 0.277 * check + 0.165 * recover],
    clavicleR: [-0.102 * reach, 0.071 * twist, 0.023],
    armR: [
      -0.127 - 0.22 * reach,
      -0.628 * side * coil + 0.36 * side * trail + 0.18 * reach,
      0.13 + (0.555 + angle * 0.72) * coil + 1.28 * reach + 0.362 * trail,
    ],
    foreArmR: [0.16, 0.19, 0.56 + 0.52 * coil - 0.472 * reach - 0.24 * trail + 0.42 * recover + 0.205 * lag],
  };
  const vertical = id === 'crowbar' ? 1 : id === 'shovel' ? -1 : 0;
  const carry = 0.664 * (1 - ease(0, 0.14, t) + ease(0.614, 1, t));
  const plane = (id === 'machete' ? 0.37 : 0.04) * side;
  glove(
    p,
    side * arc * (-1.72 * coil + 1.59 * trail) + 0.048 * reach,
    carry +
      angle -
      (heavy ? 0.207 : 0.064) * check +
      0.09 * lag +
      plane * (coil - trail) +
      (heavy ? -0.07 : 0.05) * reach -
      (vertical * Math.PI) / 2,
    high ? 0 : -side * 0.552 * reach,
  );
  return p;
}

/** The axe head extends below the shaft. Roll its edge into the cut, load
 * the trailing shoulder, and lower the pelvis before the low pass. */
function axe(t: number, beat: string): Pose {
  const { sweep, height } = strikePlanes[beat];
  const low = height < 0.81,
    split = sweep === 0,
    side = sweep > 0 ? -1 : 1;
  const p = arc(t, 'fire-axe', side, split);
  const coil = pulse(-0.15, 0.077, 0.2, t);
  const reach = ease(0.06, 0.2, t) * ease(0.67, 0.27, t);
  const through = pulse(0.2, 0.43, 0.94, t);
  const weight = ease(0, 0.13, t) * ease(0.91, 0.52, t);
  const twist = side * (through - coil);
  if (low) {
    p.hip[4]! -= 0.12 * weight;
    p.legL[2] += 0.31 * weight;
    p.legR[2] += 0.38 * weight;
    p.shinL[2] -= 0.46 * weight;
    p.shinR[2] -= 0.55 * weight;
    p.torso[2] -= 0.34 * weight;
    p.head[2] += 0.26 * weight;
  }
  p.hip[1] += split ? 0 : twist * 0.26;
  p.torso[1] += split ? 0 : twist * 0.35;
  p.armR[2] += (split ? 0.57 : low ? -0.12 : 0.31) * reach;
  if (split) {
    p.torso[2] += 0.32 * coil - 0.31 * through;
    p.armR[2] += 0.48 * coil - 0.5 * through;
  }
  const pitch = split ? 1.64 * coil + 0.43 * reach - 0.94 * through : low ? -0.44 * weight : 0.39 * coil + (height - 1.28) * reach;
  glove(p, split ? 0.15 * twist : 1.67 * twist, pitch + 0.55 * (1 - weight), split ? 0 : side * 1.45 * weight);
  return p;
}

function toss(t: number): Pose {
  const wind = pulse(-0.18, 0.08, 0.2, t),
    reach = pulse(0.063, 0.2, 0.642, t),
    over = pulse(0.206, 0.47, 1, t);
  const p = boxing(t, 'cross');
  p.armR = [-0.432, -0.242, 0.1 + 2.071 * wind + 1.81 * reach + 0.506 * over];
  p.foreArmR = [0.096, 0, 0.337 + 0.758 * wind - 0.26 * reach];
  p.torso = [-0.152 * over, 0.337 * reach - 0.514 * wind, -0.091 - 0.354 * over];
  return p;
}

/** On the two-second pickup the courier checks the weight with a short
 * practice swing. No attack, damage or hit windows belong to this action. */
export function rack(t: number): Pose {
  const reach = pulse(0, 0.22, 0.491, t);
  const raise = pulse(0.201, 0.406, 0.645, t);
  const back = pulse(0.393, 0.563, 0.678, t);
  const test = pulse(0.56, 0.678, 0.914, t);
  const follow = pulse(0.678, 0.813, 1, t);
  const twist = 0.29 * reach - 0.591 * back + 0.661 * follow;
  const p: Pose = {
    hip: [0.031, 0.27 * twist, -0.035, 0.043 * reach, -0.041 - 0.052 * (back + test), 0.032 * back],
    torso: [-0.074 * twist, 0.72 * twist, -0.043 - 0.304 * reach + 0.156 * raise - 0.18 * test],
    head: [0.08 * reach, -0.62 * twist - 0.22 * raise, 0.203 * reach - 0.276 * raise + 0.114 * test],
    legL: [0.177, -0.086, 0.243 + 0.175 * reach + 0.28 * test],
    legR: [-0.144, -0.159, 0.102 - 0.119 * reach],
    shinL: [0, 0, -0.485 - 0.42 * test],
    shinR: [0, 0, -0.369 - 0.118 * back],
    footL: [0, 0, 0.154 + 0.157 * test],
    footR: [0, 0, 0.284],
    armL: [0.139 + 0.37 * reach, -0.255, -0.137 - 0.491 * reach + 0.782 * raise + 0.53 * back],
    foreArmL: [-0.437, -0.11, 0.427 + 0.598 * raise + 0.42 * test],
    armR: [
      -0.14 - 0.151 * back,
      0.196 * reach - 0.44 * back + 0.34 * follow,
      0.094 + 1.63 * reach + 0.342 * raise + 0.426 * back + 1.12 * test,
    ],
    foreArmR: [0.074, 0.122, 0.522 - 0.336 * reach + 0.769 * raise + 0.466 * back - 0.352 * test],
  };
  glove(p, -0.337 * reach - 0.773 * back + 1.296 * follow, 0.785 + 0.462 * raise - 0.746 * test - 0.31 * follow);
  return p;
}

export const strikes: Record<string, Movement> = {
  swing: t => arc(t, 'swing', 1, false),
  kick: t => boxing(t, 'front-kick'),
  'spin-kick': t => boxing(t, 'spin-kick'),
  throw: t => toss(t),
};
for (const beat of meleeChains['weapon.fire-axe']) strikes['axe-' + beat] = t => axe(t, beat);
for (const name of ['jab', 'cross', 'front-kick', 'roundhouse-kick', 'uppercut', 'knee', 'spinning-backfist'])
  strikes['unarmed-' + name] = t => boxing(t, name);
for (const action of ['weapon.bat', 'weapon.crowbar', 'weapon.machete']) {
  const id = action.slice(7);
  for (let i = 1; i <= 3; i++) strikes[id + '-' + i] = t => arc(t, id, i === 2 ? -1 : 1, i === 3);
}
for (const id of ['knife', 'nail-bat', 'shovel', 'police-baton', 'fire-axe', 'katana'])
  strikes['swing-' + id] = t => arc(t, id, 1, id === 'fire-axe' || id === 'shovel');

/** A running strike replaces the swinging arm across the contact, instead
 * of adding its angles to a run arm that may already be pointing forward. */
export function upperBody(root: Object3D, sample: Movement, t: number, weight = ease(-0.025, 0.15, t) * ease(1, 0.52, t)) {
  const pose = sample(t);
  for (const name in pose) {
    if (!/^(torso|spine|chest|clavicle|arm|foreArm|hand|neck|head)/.test(name)) continue;
    const [x, y, z] = pose[name];
    root.getObjectByName(name)?.quaternion.slerp(q.setFromEuler(euler.set(x, y, z, 'YXZ')), weight);
  }
}
