import { landing } from './infected';
import { flinch, rise } from './impact';
import { stride } from './travel';
import { ease, pulse, tau, type Movement, type Pose } from './pose';

function walking(t: number, strength: number, panic = false) {
  const jogging = strength > 0.75;
  const p = stride(t, jogging ? 1 : 0);
  // Let the shoulders trail the pelvis and keep the swing leg below the hip.
  // Counter-rotate the boot so the existing contact solver retains its sole angle.
  const twist = Math.cos(t * tau - 0.32);
  const look = panic ? pulse(0.06, 0.301, 0.71, t) : 0;
  p.torso[1] = twist * strength * 0.24 + 0.04 * look;
  p.torso[2] = -0.081 * strength - (jogging ? 0.168 : 0) - 0.071 * look;
  p.head = [-0.098 * look, -0.148 * twist * strength + 0.08 * look, 0.063 * strength + 0.116 * look];
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    const reach = k * Math.cos(t * tau + 0.06) * (jogging ? 0.088 : 0.046);
    p['leg' + s][2] += reach;
    p['foot' + s][2] -= reach;
    const lag = k * Math.cos(t * tau - 0.72);
    const lift = Math.max(0, k * twist);
    p['arm' + s] = [0.212 * k - 0.22 * k * look, -k * (0.051 + 0.167 * strength * lift), -0.072 + (0.12 + 0.29 * strength) * k * twist];
    p['foreArm' + s] = [0.12 * k, 0.056 * k, 0.23 + 0.126 * strength + 0.216 * lag + (jogging ? 0.617 + 0.218 * lift : 0)];
    p['hand' + s] = [0.092 * k, 0.069 * k, -0.094 + 0.157 * k * Math.cos(t * tau - 1.05)];
  }
  if (panic) {
    // Look past a raised elbow while fleeing. The other hand still pumps.
    p.torso[2] -= 0.12;
    p.head[2] += 0.14;
    p.armR[0] += 0.25 + 0.14 * twist;
    p.armL[0] -= 0.28;
    p.armR[2] += 0.34;
    p.armL[2] += 0.38 + 0.619 * look;
    p.foreArmL[2] += 0.423 * look;
    p.handL[2] -= 0.41 * look;
  }
  return p;
}

function watch(t: number, waiting = false): Pose {
  const shift = Math.sin(t * tau),
    breath = Math.sin(t * tau * 2);
  const turn = (waiting ? 0.6 : 0.19) * (pulse(0.01, 0.187, 0.496, t) - pulse(0.453, 0.729, 0.96, t));
  return {
    hip: [0.041 * shift, -0.06 * shift, 0, 0, -0.013 + 0.004 * breath, 0.034 * shift],
    torso: [-0.058 * shift, 0.123 * shift + 0.26 * turn, -0.034 + 0.029 * breath],
    head: [0.071 * turn, turn, 0.056 * breath - 0.01],
    armL: [-0.184, 0, 0.044 + 0.092 * shift],
    armR: [0.151, 0, -0.147 - 0.085 * shift],
    foreArmL: [-0.172, 0, 0.146 - 0.063 * breath],
    foreArmR: [0.07, 0, 0.248 + 0.074 * breath],
    legL: [0.012, 0.11, 0.041 + 0.118 * shift],
    shinL: [0, 0, -0.15 - 0.065 * shift],
    footL: [0, 0.081, 0.086],
    legR: [-0.022, -0.104, 0.16 - 0.09 * shift],
    shinR: [0, 0, -0.184 + 0.086 * shift],
    footR: [0, -0.065, 0.044],
  };
}

function alarm(t: number, duck = false): Pose {
  const recoil = duck ? 0.13 : pulse(0.01, 0.225, 0.654, t);
  const shield = duck ? 0.889 + 0.106 * Math.sin(t * tau * 2) : ease(0.127, 0.48, t) * ease(1.158, 0.623, t);
  const flail = duck ? -0.14 : Math.sin(t * 7.1) * shield;
  const p = watch(0);
  p.hip = [0.104 * recoil, -0.228 * shield, 0.116 * recoil, -0.123 * recoil, -0.028 - 0.174 * shield - 0.039 * recoil, -0.036 * shield];
  p.torso = [-0.204 * shield, 0.238 * recoil + 0.143 * shield, 0.243 * recoil - 0.451 * shield];
  p.head = [0.193 * flail, 0.305 * flail, 0.297 * recoil + (duck ? -0.226 : 0.348) * shield];
  p.armR = [-0.284 * recoil - 0.124 * shield, 0.347 * shield, 0.168 + 0.96 * shield + 0.524 * recoil];
  p.armL = [0.786 * recoil + 0.182 * shield, -0.454 * shield, 0.19 + 0.571 * flail + 1.019 * shield];
  p.foreArmR = [0.566 * shield, 0, 0.271 + 1.039 * shield + 0.324 * flail];
  p.foreArmL = [-0.473 * shield, 0, 0.132 + 1.351 * shield];
  p.handL = [-0.171, 0, 0.187 * flail];
  p.handR = [0.21, 0, -0.295 * shield];
  p.legR = [-0.102, -0.174, 0.19 + 0.301 * recoil + 0.658 * shield];
  p.shinR = [0, 0, -0.342 - 0.423 * recoil - 1.071 * shield];
  p.footR = [0, 0, 0.185 + 0.436 * shield];
  p.legL = [0.147, 0.264, 0.17 - 0.115 * recoil + 0.608 * shield];
  p.shinL = [0, 0, -0.285 - 1.13 * shield];
  p.footL = [0, 0, 0.157 + 0.389 * shield];
  return p;
}

function struggle(t: number): Pose {
  const tear = Math.sin(t * tau * 2),
    grip = ease(0, 0.15, t),
    fold = ease(0.67, 0.967, t),
    flail = pulse(0.039, 0.297, 0.673, t),
    push = pulse(0.347, 0.655, 0.975, t);
  return {
    hip: [0.093 * tear, -0.1 * tear, 0.069, 0.058 * push + 0.069 * grip + 0.059 * fold, -0.031 - 0.063 * grip - 0.053 * fold],
    torso: [-0.143 * tear - 0.258 * ease(0.478, 0.862, t), 0.284 * tear, -0.116 * grip - 0.227 * fold - 0.168 * push],
    head: [0.126 * tear, 0.473 * tear, 0.195 + 0.22 * grip - 0.51 * fold],
    armL: [0.048 + 0.84 * flail, -0.238, 0.782 + 0.533 * grip - 0.284 * tear + 0.797 * flail],
    foreArmL: [-0.292, 0, 0.327 + 0.191 * tear + 0.532 * flail],
    armR: [-0.052, 0.234, 0.913 + 0.371 * grip + 0.194 * tear],
    foreArmR: [0.24, 0, 0.41 - 0.197 * tear],
    legL: [0.191, 0.1, 0.572 + 0.16 * tear + 0.227 * flail],
    shinL: [0, 0, -0.728 - 0.14 * tear],
    footL: [0, 0, 0.12],
    legR: [-0.249, -0.127, 0.059 - 0.076 * tear],
    shinR: [0, 0, -0.562 - 0.173 * fold],
    footR: [0, 0, 0.288],
  };
}

function turn(t: number): Pose {
  const buckle = ease(0.178, 0.97, t),
    spasm = pulse(0.068, 0.206, 0.38, t) + 0.747 * pulse(0.379, 0.47, 0.698, t);
  const p = flinch(t, -1);
  p.head = [-0.427 * spasm, 0.419 * buckle, -0.481 * buckle + 0.314 * spasm];
  p.torso = [0.194 * buckle, -0.349 * spasm, -0.074 - 0.458 * buckle + 0.286 * spasm];
  p.armR = [-0.08, 0.736, 0.265 + 0.49 * spasm];
  p.foreArmR = [0.852, 0.195, 1.93 - 0.29 * spasm];
  p.armL = [0.185 * buckle, -0.162, 0.51 * spasm - 0.216 * buckle];
  p.foreArmL = [-0.042, 0, 0.376 - 0.18 * buckle];
  return p;
}
function reanimate(t: number): Pose {
  const p = rise(t, true, u => landing(u, false, true)),
    heave = pulse(0.06, 0.334, 0.643, t),
    reach = ease(0.363, 0.946, t);
  p.torso[2] -= 0.347 * heave + 0.25 * reach;
  p.head[2] += 0.43 * heave - 0.514 * pulse(0.39, 0.637, 0.817, t) + 0.154 * reach;
  p.armL[2] += 0.866 * reach + 0.813 * heave;
  p.armR[2] += 1.203 * reach;
  p.handR[2] -= 0.39 * reach;
  return p;
}

export const residents: Record<string, Movement> = {
  idle: t => watch(t),
  walk: t => walking(t, 0.45),
  run: t => walking(t, 0.89),
  'npc-walk': t => walking(t, 0.46),
  'npc-walk-relaxed': t => walking(t, 0.197),
  'npc-look-around': t => watch(t, true),
  'civ-startle': t => alarm(t),
  'npc-cower': t => alarm(t, true),
  'civ-flee': t => walking(t, 1, true),
  'civ-grabbed': t => struggle(t),
  'infection-stagger': t => turn(t),
  'infection-collapse': t => landing(t, false, true),
  'infection-rise': t => reanimate(t),
};
