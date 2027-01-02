import type { Action, Key } from './actions';
import { ease, qeuler, qslerp } from './math';
import { L, P, type Pose } from './pose';
import type { Intent } from './gait';

function strike(left: boolean, turn: number, kick = false, high = 0.18, windup?: Omit<Key, 'at'>): Action {
  const guard = (side: number) => ({ az: side * 0.6, rad: 0.43, h: 0.16, pole: [side * 1.6, -1.2] as [number, number] });
  const l = guard(1), r = guard(-1), fist = { az: 0, rad: 1, h: high, pole: [left ? 1.5 : -1.5, -1] as [number, number] };
  return {
    grip: 'fist', tip: kick ? 'none' : 'hands', lead: left ? 0 : 1, after: kick ? 0.34 : 0.28,
    fore: kick ? [0, 0] : [0.14, -0.1], wide: 1.1, curl: 1, keys: [
      { at: 0.4, hip: [0, -0.045, 0], yaw: -turn * 0.4, l, r, ...windup },
      { at: 1, hip: [kick ? -0.05 : 0, -0.055, 0.16], yaw: turn, pitch: kick ? -0.14 : 0.14,
        back: [kick ? 0 : 0.1, 0, kick ? -turn * 0.7 : turn], l: left && !kick ? fist : l, r: left || kick ? r : fist },
      { at: 1.38, hip: [0, -0.025, 0.05], yaw: turn * 0.2, l, r },
      { at: 1.7, l, r }, { at: 2 },
    ],
  };
}
export const boxing = {
  jab: strike(true, -0.38), cross: strike(false, 0.4),
  // Dip over the rear leg, elbow beneath the fist, before driving up.
  uppercut: strike(false, 0.26, false, 0.38, {
    hip: [-0.05, -0.12, -0.03], pitch: 0.15, roll: -0.1,
    r: { az: -0.42, rad: 0.52, h: -0.28, pole: [-0.7, -1.6] },
  }),
  // Chamber across the chest so the back of the hand leads outwards.
  backfist: strike(true, -0.64, false, 0.18, {
    yaw: 0.48, back: [0, 0, 0.26],
    l: { az: -0.38, rad: 0.56, h: 0.14, pole: [1.7, 0.2] },
  }),
  frontKick: strike(false, 0.32, true),
  sideKick: strike(false, 0.96, true), knee: strike(false, 0.28, true),
};

/** Bring the knee up first, then open it. The supporting ankle stays with the gait. */
export function kickLeg(p: Pose, i: Intent, name: string, t: number, hit: number, target: number[] | undefined, leg: number) {
  const side = name === 'sideKick', knee = name === 'knee', l = P.leg[1];
  const lift = ease(0, hit * 0.72, t) * (1 - ease(hit + 0.07, hit + 0.25, t));
  const extend = ease(0, hit, t) * (1 - ease(hit, hit + 0.14, t));
  const sn = Math.sin(i.yaw), cs = Math.cos(i.yaw);
  const x = target ? target[0] - i.x : sn * leg, z = target ? target[2] - i.z : cs * leg;
  const h = target ? target[1] : p[1] - (side ? 0.35 : 0);
  const across = (side ? -0.44 : -0.15) * (1 - extend) * leg;
  if (knee) {
    p[l + L.free] = lift;
    p[l + L.lift] = 1.78 * extend;
    p[l + L.knee] = 2.22 * lift;
    p[l + L.air] = lift;
    return;
  }
  const out = side ? 0.09 : 0.15;
  const at = [i.x + cs * across + (x - sn * out) * extend, p[1] - leg * 0.29 + (h - p[1] + leg * 0.29) * extend, i.z - sn * across + (z - cs * out) * extend];
  for (let c = 0; c < 3; c++) p[l + c] += (at[c] - p[l + c]) * lift;
  p[l + L.air] = lift;
  p[l + L.kneeTo] = sn; p[l + L.kneeTo + 1] = lift; p[l + L.kneeTo + 2] = cs;
  const q = p.subarray(l + L.turn, l + L.turn + 4);
  qslerp(q, q, qeuler([0, 0, 0, 1], i.yaw, -0.3 * extend, side ? 0.85 : 0), lift);
}

/** Take up reach with the legs. Advance the nearer foot and let the planted
 * leg set the hip height, so leaning into a strike cannot drag the back heel. */
export function advance(p: Pose, i: Intent, target: number[], leg: number, reach: number, t: number, hit: number, kick: boolean, plant: number[]) {
  const x = target[0] - i.x, z = target[2] - i.z, d = Math.hypot(x, z);
  const step = Math.max(0, Math.min(leg * 0.53, d - reach));
  if ((!step && !plant.length) || hit <= 0) return;
  const u = ease(0, hit, t) * (1 - ease(hit, hit + 0.22, t));
  const l = P.leg[0], dx = x * step / (d || 1), dz = z * step / (d || 1);
  const foot = ease(0, hit * 0.88, t) * (1 - ease(hit + 0.04, hit + 0.23, t));
  // Once the forward foot lands it belongs to the ground. A target
  // changing direction can still take the shoulders with it.
  if (!plant.length && foot >= 0.99) plant.push(p[l] + dx, p[l + 2] + dz);
  p[l] += (plant.length ? plant[0] - p[l] : dx) * foot;
  p[l + 2] += (plant.length ? plant[1] - p[l + 2] : dz) * foot;
  p[l + 1] += 0.08 * Math.sin(Math.PI * foot);
  p[0] += dx * u; p[2] += dz * u;
  if (!kick) {
    const behind = P.leg[1], a = (p[0] - p[behind]) * Math.sin(i.yaw) + (p[2] - p[behind + 2]) * Math.cos(i.yaw);
    p[1] -= Math.max(0, leg - Math.sqrt(Math.max(0.25 * leg * leg, leg * leg - a * a)) - 0.055) * u;
  }
}

export type EntryStep = { id: number; start: number; tick: number; dx: number; dz: number; lean: number };

/** A distant opponent steps into the exchange. Keep the rear ankle where the
 * walk put it. On impact the step gives way to the game's knockback. */
export function enter(p: Pose, i: Intent, leg: number, entry: EntryStep, now: number) {
  const { start, tick, dx, dz, lean } = entry;
  const u = ease(start - 1, tick, now) * (1 - ease(tick, tick + 12, now));
  const d = Math.hypot(dx, dz) || 1;
  const side = (dx * Math.cos(i.yaw) - dz * Math.sin(i.yaw)) / d;
  const front = (dx * Math.sin(i.yaw) + dz * Math.cos(i.yaw)) / d;
  p[P.hip] += dx * u; p[P.hip + 2] += dz * u;
  p[P.hip + 1] -= (Math.hypot(dx, dz) ** 2 / leg) * 0.55 * u;
  p[P.belly] += front * lean * u; p[P.belly + 1] -= side * lean * u;
  const l = P.leg[side >= 0 ? 0 : 1];
  p[l] += 1.25 * dx * u; p[l + 2] += 1.25 * dz * u;
  p[l + 1] += 0.07 * Math.sin(u * Math.PI);
  return u;
}
