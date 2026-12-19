import type { LongGunHold } from '../GunAim';
import { ease, pulse, type Movement, type Pose } from './pose';

/** Animation accents only. The visual kick starts after the game's shot
 * event and returns to the aim line before the carry transition. */
type Accent = [raise: number, retreat: number, settleTicks: number, brace: number];
const accents: Record<string, Accent> = {
  'weapon.pistol': [0.162, 0.094, 10, 0.23],
  'weapon.handgun': [0.168, 0.1, 11, 0.27],
  'weapon.shotgun': [0.207, 0.128, 17, 0.91],
  'weapon.nail-gun': [0.066, 0.046, 8, 0.35],
  'weapon.smg': [0.063, 0.059, 6, 0.47],
  'weapon.hunting-rifle': [0.159, 0.087, 16, 0.762],
  'weapon.assault-rifle': [0.084, 0.055, 8, 0.661],
  'weapon.flamethrower': [0.037, 0.041, 12, 0.87],
  'weapon.machine-gun': [0.061, 0.063, 7, 0.924],
  'weapon.army-mg': [0.058, 0.061, 7, 0.967],
  'weapon.rocket-launcher': [0.125, 0.074, 18, 1],
};

const raiseTicks = 6;
const releaseStart = 12;
const releaseTicks = 24;

/** Ease the whole grip back to the carry pose after the committed shot. */
export function raiseWeight(age: number, aiming: boolean, ready: number, pending: { started: number; activeAt: number } | undefined, tick: number) {
  const release = Math.max(0, Math.min(1, (age - releaseStart) / releaseTicks));
  const held = aiming || age < releaseStart + releaseTicks ? 1 - release * release * (3 - 2 * release) : 0;
  const progress = pending
    ? Math.min(1, (raiseTicks - (pending.activeAt - pending.started) + tick - pending.started) / raiseTicks)
    : ready / raiseTicks;
  return Math.max(held, progress * progress * (3 - 2 * progress));
}

export function aimMotion(id: string, age: number, raised: number, low: number) {
  const [angle, retreat, length, weight] = accents[id] ?? accents['weapon.pistol'];
  const t = age / length;
  const kick = pulse(0, 0.212, 0.804, t);
  const settle = pulse(0.44, 0.767, 1, t);
  const elevation = (1 - raised) * (low + 0.031 * weight) + angle * (kick - 0.106 * settle);
  const reach = 0.995 - retreat * kick - 0.012 * weight * (1 - raised);
  return { elevation, reach };
}

const cycles: Record<string, (age: number) => number> = {
  'weapon.shotgun': age => pulse(14, 23, 29, age),
  'weapon.hunting-rifle': age => pulse(9, 17, 26, age) * 0.65,
};

/** Slide and reload are offsets from the fitted support grip, in barrel coordinates. */
export function handling(id: string, age: number, reloadLeft: number, reloadTicks: number, hold?: LongGunHold, crowd = false) {
  const slide = cycles[id]?.(age) ?? 0;
  const phase = reloadTicks > 0 ? 1 - reloadLeft / reloadTicks : 1;
  const reload = ease(0.06, 0.28, phase) * ease(1, 0.78, phase);
  const fetch = pulse(0.18, 0.42, 0.69, phase);
  const seat = pulse(0.54, 0.69, 0.79, phase);
  const pumpTravel = (hold?.pumpStroke ?? 0) * slide;
  let grip = hold;
  if (hold && (slide || reload)) {
    const support: LongGunHold['support'] = [...hold.support];
    // Limit a moving fore-end to the available travel before the receiver.
    support[crowd ? 2 : 0] -= hold.pumpStroke ? pumpTravel + (0.15 * reload) / hold.scale : (0.105 * slide + 0.15 * reload) / hold.scale;
    support[1] -= (0.18 * fetch + 0.05 * reload - 0.045 * seat) / hold.scale;
    grip = { ...hold, support };
  }
  return { grip, pumpTravel, pitch: -0.07 * slide + 0.42 * reload, tuck: 0.17 * reload + 0.045 * slide };
}

function shoot(t: number, id: string): Pose {
  const brace = accents[id][3];
  const raise = ease(0, 0.159, t),
    jolt = pulse(0.2, 0.326, 0.823, t),
    returnToAim = pulse(0.453, 0.752, 1, t);
  const catchUp = pulse(0.241, 0.408 + 0.045 * brace, 0.748, t);
  const lift = pulse(0.2, 0.282, 0.502, t) * (0.45 + brace * 0.55);
  const lean = brace * (0.07 * raise + 0.152 * returnToAim - 0.138 * jolt);
  return {
    hip: [0.037 * brace, -0.084 * brace, 0.076 * jolt, -0.058 * jolt * brace, -0.03 - 0.053 * brace - 0.021 * returnToAim, 0.039 * brace],
    torso: [-0.038 * brace, 0.115 * (1 - brace), -0.112 - lean + 0.089 * jolt],
    clavicleR: [-0.182 * lift, -0.105 * lift, 0.046 * catchUp],
    clavicleL: [0.087 * brace * catchUp, -0.066 * lift, 0.066 * lift],
    chest: [0.043 * lift, -0.081 * (1 - brace) * jolt, 0.072 * catchUp - 0.037 * returnToAim],
    neck: [0, 0, -0.049 * catchUp],
    head: [0.073 * brace, -0.067 * (1 - brace), 0.083 + 0.083 * returnToAim + 0.061 * jolt],
    armR: [-0.26, 0.372, 0.523 + 0.663 * raise],
    foreArmR: [0.175, 0.017, 0.19 - 0.071 * raise],
    armL: [0.21, -0.26, 0.381 + 0.381 * raise],
    foreArmL: [-0.459, -0.22, 0.54 + 0.169 * brace],
    legL: [0.062, 0, 0.384 + 0.16 * brace],
    shinL: [0, 0, -0.411 - 0.279 * brace - 0.104 * jolt],
    footL: [0, 0, 0.041],
    legR: [-0.076, -0.206, -0.078 + 0.184 * jolt],
    shinR: [0, 0, -0.315 - 0.143 * brace],
    footR: [0, -0.127, 0.312],
  };
}
export const shots: Record<string, Movement> = { shoot: t => shoot(t, 'weapon.pistol') };
for (const id of Object.keys(accents)) shots['shoot-' + id.slice(7)] = t => shoot(t, id);
