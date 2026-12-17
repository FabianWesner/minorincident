import { civicAllies } from '../../../data/allyRoster';
import { authoredClips } from '../clips';
import { ease, pulse, tau, type Movement, type Pose } from './pose';
import { residents } from './residents';

// The firefighter is an ally while the infected use the same cast and
// skeleton. Keep his downward arc on its own row beyond the shared atlas.
export const counterContact = civicAllies.firefighter.windupS / authoredClips.get('swing')!.duration;
function counter(t: number): Pose {
  const peak = counterContact;
  const coil = pulse(0, peak * 0.6, peak, t);
  const reach = ease(peak * 0.586, peak, t) * ease(1.09, peak + 0.018, t);
  const drive = pulse(peak, peak + 0.097, 1.109, t);
  const p = residents.idle(0);
  p.hip = [0, -0.294 * coil + 0.296 * reach, 0, -0.044 * coil + 0.144 * reach, -0.021 - 0.065 * coil - 0.057 * reach];
  p.torso = [0.212 * coil - 0.103 * reach, -0.68 * coil + 0.293 * reach + 0.416 * drive, -0.106 + 0.173 * coil - 0.357 * reach];
  p.head = [-0.173 * coil, 0.569 * coil - 0.26 * reach, -0.052 + 0.354 * reach];
  p.armR = [-0.121 - 0.628 * coil, -0.275 * coil, 0.149 + 1.726 * coil + 1.89 * reach + 0.37 * drive];
  p.foreArmR = [0.116, 0, 0.31 + 1.109 * coil + 0.012 * reach - 0.166 * drive];
  p.handR = [-0.143, 0.25 * reach, -0.23 * reach - 0.451 * drive];
  p.armL = [0.031 + 0.31 * coil, -0.06, 0.369 + 0.554 * coil - 0.443 * reach];
  p.foreArmL = [-0.534, 0, 0.801 + 0.327 * coil];
  p.legL[2] += 0.176 * coil + 0.507 * reach;
  p.shinL[2] -= 0.362 * coil + 0.474 * reach;
  p.legR[2] += 0.321 * coil - 0.138 * reach;
  p.shinR[2] -= 0.511 * coil + 0.168 * reach;
  return p;
}

function recoil(t: number) {
  const p = residents.idle(0);
  const kick = pulse(0, 0.169, 0.79, t);
  p.torso = [0.061, 0.198, -0.214 + 0.219 * kick];
  p.head = [-0.161, -0.202, 0.169 - 0.093 * kick];
  p.armR = [-0.239, 0.183, 0.907 - 0.217 * kick];
  p.foreArmR = [0.273, 0, 0.937 + 0.409 * kick];
  p.armL = [0.136, -0.268, 1.243 - 0.153 * kick];
  p.foreArmL = [-0.228, 0, 0.561 + 0.354 * kick];
  return p;
}

function brace(t: number, pry = false) {
  const strain = ease(0.038, 0.476, t) * ease(1, 0.529, t);
  const p = residents.idle(0);
  p.hip = [0, -0.136, 0, 0.046 * strain, -0.113 + 0.082 * strain];
  p.torso = [0.17 * strain, -0.262 + 0.439 * strain, -0.492 + (pry ? 0.563 : 0.203) * strain];
  p.head = [0, 0.12, 0.277 - 0.274 * strain];
  p.armR = [-0.095, 0.131, 1.335 + (pry ? -0.736 : 0.509) * strain];
  p.armL = [0.157, -0.138, 1.151 + (pry ? -0.584 : 0.504) * strain];
  p.foreArmR = [0.174, 0, 0.763 + (pry ? 0.495 : -0.583) * strain];
  p.foreArmL = [-0.174, 0, 0.874 + (pry ? 0.534 : -0.658) * strain];
  p.handR = [0, 0, 0.518];
  p.handL = [0, 0, 0.633];
  p.legL[2] += 0.845 - 0.277 * strain;
  p.shinL[2] -= 1.025 - 0.415 * strain;
  p.legR[2] -= 0.261;
  p.shinR[2] -= 0.263;
  return p;
}
function distress(t: number, hold = false) {
  const p = residents.idle(t);
  const plea = Math.sin(t * tau);
  p.torso[2] -= 0.163 + 0.138 * plea;
  p.head[2] += hold ? -0.261 : 0.393 - 0.124 * plea;
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    p['arm' + s] = [k * (hold ? -0.362 : -0.042), k * 0.063, 1.073 + (hold ? 0.383 * k : 0.227 * plea)];
    p['foreArm' + s] = [0.316 * k, 0.85 * k, hold ? 0.767 : 1.077 - 0.396 * plea];
    p['hand' + s] = [-0.231 * k, 0.677 * k, -0.21 + 0.19 * plea];
  }
  return p;
}
function warn(t: number, bang = false) {
  const p = brace(t);
  const hit = pulse(0.153, 0.467, 0.839, t);
  p.torso[2] += 0.294;
  p.head[1] = Math.sin(t * tau) * 0.27;
  if (bang) {
    p.armR[2] += 0.658 - 0.489 * hit;
    p.foreArmR[2] = 0.914 - 0.552 * hit;
    p.handR[2] = -0.31;
  } else {
    p.armR[0] = -0.473;
    p.armL[0] = 0.721;
    p.handL[2] = 0.879;
  }
  return p;
}

// Set both boots before the heave. Opposite thigh angles stagger the
// stance, and the ankle counter-rotation keeps each sole parallel to the
// pavement. The torso and arms still play the full strain cycle.
function planted(p: Pose): Pose {
  const spread = 0.1, stagger = 0.23, bend = 0.18;
  p.hip = [0, -0.136, 0];
  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? 1 : -1;
    p['leg' + side] = [sign * spread, 0, bend + sign * stagger];
    p['shin' + side] = [0, 0, -2 * bend];
    p['foot' + side] = [-sign * spread, 0, bend - sign * stagger];
  }
  return p;
}

export const rescue: Record<string, Movement> = {
  'npc-bang': t => warn(t, true),
  'npc-plead': t => distress(t),
  'npc-press': t => brace(t),
  'npc-hug': t => distress(t, true),
  'ff-pry': t => planted(brace(t, true)),
  'npc-stand-back': t => planted(warn(t)),
  shoot: t => recoil(t),
  'ally-swing': t => counter(t),
};
