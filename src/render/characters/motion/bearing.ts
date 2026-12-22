import { campaignCostumes, carriageByCostume } from '../costumes';
import { ease, pulse, tau, type Pose } from './pose';

// Local adjustments preserve the shared support phase and NPC ground speed.
// Shoulders and the leading hand are the readable differences at game scale.
const carriage: Record<string, [lean: number, swing: number, guard: number, glance: number]> = {
  polo: [0.024, 1.08, 0.04, 0.13],
  hoodie: [0.106, 0.84, 0.27, 0.15],
  dress: [0.012, 0.74, 0.18, 0.22],
  jogger: [0.063, 1.12, 0.52, 0.33],
  elder: [0.156, 0.56, 0.27, 0.13],
  clerk: [0.025, 0.91, 0.26, 0.23],
  lab: [0.041, 0.72, 0.33, 0.16],
  guard: [-0.011, 0.87, 0.146, 0.11],
  fire: [0.035, 1.21, 0.17, 0.14],
};

export function personalize(p: Pose, id: string, clip: string, t: number) {
  const [cut, longHair] = campaignCostumes[id] ?? ['polo', false];
  const [lean, swing, guard, glance] = carriage[cut];
  if (/^(npc-walk|walk|run|civ-flee|idle|npc-look)/.test(clip)) {
    const hurry = clip === 'civ-flee';
    const brace = hurry ? pulse(-0.15, 0.24, 0.63, t) + pulse(0.63, 1.24, 1.63, t) : 0;
    p.torso[2] -= lean;
    p.head[2] += 0.79 * lean;
    p.head[1] += glance * Math.sin(t * tau + 0.45);
    // The flee clip already raises the left hand. Keep the counter-swing on the right.
    p.armL[2] *= swing;
    p.armR[2] = p.armR[2] * swing - 0.34 * brace;
    p.foreArmL[2] += guard * 0.94;
    p.foreArmR[2] += guard * 0.59;
    if (cut === 'elder') {
      p.torso[0] += 0.09;
      p.armR[2] = 0.34 + 0.16 * Math.cos(t * tau);
      p.foreArmR[2] = 0.354;
      p.legR[2] *= 0.74;
      p.shinR[2] *= 0.82;
    }
  } else if (/^(infected-|shamble)/.test(clip)) {
    p.torso[2] -= lean * 0.68;
    p.armL[2] += 0.8 * guard - 0.174;
    p.armR[2] += 0.254 * (swing - 1);
    p.foreArmL[2] += guard * 0.36;
    p.head[0] += glance - 0.173;
  }
  if (!/^(die|death-|knockdown|flung|get-up|infection-collapse|infection-rise)/.test(clip)) return;
  const down = clip === 'infection-rise' || clip === 'get-up' ? 1 - ease(0.021, 0.927, t) : t;
  const rest = ease(0.397, 0.817, down);
  if (clip === 'death-side' || clip === 'flung') {
    p.legR[0] -= 0.311 * rest;
    p.torso[0] += (cut === 'guard' ? 0.201 : 0.134) * rest;
    p.torso[1] -= 0.264 * rest;
    p.armR[1] += 0.182 * rest;
    const curl = cut === 'guard' ? 0.51 : 0.295;
    p.hip[0] += (0.03 - curl) * rest;
    p.legR[0] += (curl + 0.184) * rest;
    p.legL[0] += (curl + 0.124) * rest;
    p.torso[0] += curl * 0.069 * rest;
    p.head[0] += (cut === 'guard' ? 0.738 : 0.274) * rest;
    return;
  }
  const cap = cut === 'clerk' || cut === 'guard' || cut === 'fire';
  if (clip === 'death-crumple' || clip === 'infection-collapse' || clip === 'infection-rise') {
    p.hip[2] += (cap ? 0.241 : 0.126) * rest;
    p.legL[2] += 0.114 * rest;
    p.legR[2] += 0.079 * rest;
    p.torso[2] += 0.053 * rest;
    return;
  }
  const bun = cut === 'hoodie' || longHair;
  if (!bun) p.hip[2] += 0.069 * rest;
  if (bun) {
    p.torso[2] -= 0.286 * rest;
    p.head[2] -= 0.15 * rest;
    p.armR[2] -= 0.237 * rest;
    p.legL[2] -= 0.136 * rest;
  }
}

// The field cast can be lined up shoulder to shoulder. Give each role a
// different resting silhouette without moving grounded feet or action keys.
export function fieldBearing(p: Pose, id: string, clip: string, t: number) {
  const waiting = clip === 'idle' || clip === 'npc-look-around';
  const hurry = clip === 'civ-flee';
  if (!waiting && !hurry && clip !== 'npc-walk' && clip !== 'npc-walk-relaxed' && clip !== 'run') return;
  const phase = tau * t;
  const swing = Math.cos(phase - 0.63);
  const rest = waiting ? 1 : 0.32;
  // A lowered upper arm points down -Y. Spread the elbows out about X
  // before curling the wrists in towards the belt line.
  for (const [side, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    const upper = p['arm' + side],
      fore = p['foreArm' + side];
    upper[0] -= k * (0.175 + rest * (0.092 + 0.038 * Math.sin(phase - 0.25 * k)));
    upper[2] -= rest * (0.16 + 0.061 * k * swing);
    fore[2] += rest * (0.32 + k * (0.108 + 0.075 * Math.cos(phase - 0.89)));
    fore[1] += 0.102 * k;
    const wrist = (p['hand' + side] ??= [0, 0, 0]);
    wrist[2] -= rest * (0.119 + 0.091 * k * Math.cos(phase - 1.11));
  }
  const bearing = carriageByCostume[id];
  if (bearing === 'ready') {
    p.torso[1] -= 0.157 * rest;
    p.head[1] += 0.31 * Math.sin(phase - 0.62);
    p.armL[2] += 0.172 * rest;
    p.foreArmL[2] += 0.641 * rest;
    p.foreArmL[1] -= 0.385 * rest;
    p.handL[2] -= 0.146 * rest;
    if (id === 'npc.national-guard' && (clip === 'run' || hurry)) {
      // Under kit he runs bent forward with both elbows folded.
      p.torso[2] -= 0.15;
      for (const [side, k] of [
        ['L', -1],
        ['R', 1],
      ] as const) {
        const pump = Math.cos(phase - 0.3) * k;
        p['arm' + side][2] = hurry && side === 'L' ? p.armL[2] * 0.75 : -0.12 + 0.62 * pump;
        p['foreArm' + side][2] = 1.35 + 0.22 * pump;
        p['foreArm' + side][1] = 0.3 * k;
        p['hand' + side] = [0, 0, 0.1];
      }
    }
  } else if (bearing === 'young') {
    p.head[1] += 0.394 * (pulse(0.103, 0.27, 0.52, t) - pulse(0.51, 0.665, 0.947, t));
    p.head[2] += 0.186 + 0.049 * Math.sin(phase * 2);
    p.armR[2] += 0.165 * swing;
    p.foreArmL[2] += 0.32 * rest;
    p.foreArmR[2] += 0.49 * rest;
  } else if (bearing === 'protectL' || bearing === 'protectR') {
    const left = bearing === 'protectL';
    const arm = left ? p.armL : p.armR,
      fore = left ? p.foreArmL : p.foreArmR;
    const k = left ? -1 : 1;
    p.torso[0] -= 0.095 * k;
    p.torso[2] -= 0.086;
    arm[2] = 0.25 * arm[2] + 0.141;
    fore[1] = 0.63 * k;
    fore[2] = 0.24 * fore[2] + 1.025 + 0.095 * Math.sin(phase - 0.3);
    p.head[0] -= 0.14 * k;
  }
}
