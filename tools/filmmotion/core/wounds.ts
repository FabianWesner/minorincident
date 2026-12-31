// What stays after a shot or a lost limb: a hand that presses the place, a trunk that shelters it, an arm that hangs, a limp.
// The jolt itself is flinch.ts; this grows while that one fades and lasts until `Figure.heal`.
import { ease, qbasis, qrot, type Vec } from './math';
import { A, P, type Pose, type Solved } from './pose';
import { B, type Skeleton } from './skeleton';

export type Wound = {
  /** The body that carries it, and where, in that body's frame seen from its joint. */
  body: number; at: number[];
  /** 0 to 1. */
  deep: number; age: number;
  /** What is gone does not hang there: the stump is held instead. */
  stump: boolean;
};
const v = [0, 0, 0];
/** Holds on for three seconds, lets go, and feels for the place again every now and then. */
const press = (t: number) => {
  if (t < 2.6) return 1;
  const u = (t - 3.4) % 7;
  return Math.max(1 - ease(2.6, 3.4, t), t > 3.4 ? 0.9 * ease(4.6, 5.2, u) * (1 - ease(6.2, 7, u)) : 0);
};
/** Which hand can get to a wound: never the hurt arm's own. -1: none. */
export function freeHand(b: number, busy: ArrayLike<number>, alive: ArrayLike<number>) {
  const i = b >= 4 && b < 7 ? 1 : b >= 7 && b < 10 ? 0 : b >= 13 ? 1 : b >= 10 ? 0 : busy[0] <= busy[1] ? 0 : 1;
  if (alive[B.hand[i]]) return i;
  return b < 4 && alive[B.hand[1 - i]] ? 1 - i : -1;
}
/** Leads hand `i` to a place on body `b`, by `w`. */
export function clutch(p: Pose, s: Skeleton, i: number, b: number, at: number[], w: number, drawn: ArrayLike<number>, places: Solved['at']) {
  qrot(v, (drawn as Float64Array).subarray(b * 4, b * 4 + 4) as unknown as Vec, at);
  // Shot in the shoulder one holds the upper arm: higher up the hand would lie on the cheek.
  const arm = b === B.arm[0] || b === B.arm[1];
  if (arm) qrot(v, (drawn as Float64Array).subarray(8, 12) as unknown as Vec, [(b === B.arm[0] ? -0.02 : 0.02) * s.height, -0.95 * s.upper, 0.03 * s.height]);
  // The wrist rests a palm's length away from the wound.
  const o = P.arm[i], sg = i ? -1 : 1, sh = places[B.arm[i]], X = [places[b][0] + v[0], places[b][1] + v[1], places[b][2] + v[2]], d = [sh[0] - X[0], sh[1] - X[1], sh[2] - X[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, off = (arm ? 0.1 : 0.075) * (s.height / 1.42), front = qrot([0, 0, 0], (drawn as Float64Array).subarray(8, 12) as unknown as Vec, [0, 0, 1]);
  // Too far down for the arm: the hand goes as far as it gets.
  // Across the chest, never up to the chin: short arms rather stay low.
  const most = (s.upper + s.fore) * 0.97, k = l > most ? 1 - most / l : 0;
  for (let c = 0; c < 3; c++) { X[c] += d[c] * k; d[c] = (d[c] / l) * (arm ? 0.7 : 0.45) + (front[c] as number) * 0.75; }
  for (let c = 0; c < 3; c++) p[o + A.hand + c] = p[o + A.reach] > 0 ? p[o + A.hand + c] * (1 - w) + (X[c] + d[c] * off) * w : X[c] + d[c] * off;
  p[o + A.reach] = Math.max(p[o + A.reach], w);
  const yaw = p[P.yaw];
  p[o + A.elbowTo] = Math.cos(yaw) * 0.7 * sg - Math.sin(yaw) * 0.3; p[o + A.elbowTo + 1] = -0.7; p[o + A.elbowTo + 2] = -Math.sin(yaw) * 0.7 * sg - Math.cos(yaw) * 0.3;
  p[P.curl + i] = 0.25;
}
const u = [0, 0, 0];
/** A hand on its way across the front goes round belly and chest: a place inside them it would never reach. */
function around(p: Pose, s: Skeleton, i: number, drawn: ArrayLike<number>, places: Solved['at']) {
  const o = P.arm[i] + A.hand, yaw = p[P.yaw], sn = Math.sin(yaw), cs = Math.cos(yaw), hand = s.radius[B.hand[i]] * 0.7;
  for (const b of [B.belly, B.chest]) {
    const c = qrot([0, 0, 0], (drawn as Float64Array).subarray(b * 4, b * 4 + 4) as unknown as Vec, s.com[b]), r = s.radius[b] + hand;
    const x = p[o] - places[b][0] - c[0], y = p[o + 1] - places[b][1] - c[1], z = p[o + 2] - places[b][2] - c[2], ahead = x * sn + z * cs, rest = r * r - x * x - y * y - z * z;
    // Forward until it is out: (ahead + t)^2 makes up for what is missing.
    if (rest <= 0) continue;
    const t = Math.sqrt(ahead * ahead + rest) - ahead;
    p[o] += sn * t; p[o + 2] += cs * t;
  }
}
/** Holds what is left of an arm from below and inside, so that the wound itself stays in sight. */
function cradle(p: Pose, s: Skeleton, i: number, b: number, w: number, drawn: ArrayLike<number>, places: Solved['at']) {
  const o = P.arm[i], sg = i ? -1 : 1, sh = places[B.arm[i]], thick = s.radius[b] * 0.9;
  qrot(v, (drawn as Float64Array).subarray(b * 4, b * 4 + 4) as unknown as Vec, [0, -0.72 * s.upper, 0]);
  qrot(u, (drawn as Float64Array).subarray(8, 12) as unknown as Vec, [sg * (thick + 0.05 * s.height / 1.42), -thick * 0.9, 0.01 * s.height]);
  const X = [0, 1, 2].map(c => places[b][c] + v[c] + u[c]), d = X.map((x, c) => x - sh[c]), l = Math.hypot(d[0], d[1], d[2]) || 1, most = (s.upper + s.fore) * 0.98, k = Math.min(1, most / l);
  for (let c = 0; c < 3; c++) p[o + A.hand + c] = (p[o + A.reach] > 0 ? p[o + A.hand + c] * (1 - w) : (sh[c] + d[c] * k) * (1 - w)) + (sh[c] + d[c] * k) * w;
  around(p, s, i, drawn, places);
  p[o + A.reach] = Math.max(p[o + A.reach], w);
  const yaw = p[P.yaw];
  p[o + A.elbowTo] = Math.cos(yaw) * 0.6 * sg - Math.sin(yaw) * 0.2; p[o + A.elbowTo + 1] = -0.8; p[o + A.elbowTo + 2] = -Math.sin(yaw) * 0.6 * sg - Math.cos(yaw) * 0.2;
  p[P.curl + i] = 0.35;
}
/** Lays hand `i` on the head: palm on temple and brow, fingers up along the skull. */
function nurse(p: Pose, s: Skeleton, i: number, w: number, drawn: ArrayLike<number>, places: Solved['at']) {
  const o = P.arm[i], sg = i ? -1 : 1, q = (drawn as Float64Array).subarray(12, 16) as unknown as Vec, r = s.radius[B.head], palm = s.radius[B.hand[i]];
  const c = qrot([0, 0, 0], q, s.com[B.head]), out = qrot([0, 0, 0], q, [sg * 0.8, 0.3, 0.52]), up = qrot([0, 0, 0], q, [0, 0.85, -0.5]);
  const along = up[0] * out[0] + up[1] * out[1] + up[2] * out[2], d = up.map((n, k) => n - out[k] * along), l = Math.hypot(d[0], d[1], d[2]);
  const x = out.map(n => (i ? -n : n)), y = d.map(n => -n / l), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  p.set(qbasis([0, 0, 0, 1], x, y, z), o + A.turn);
  for (let k = 0; k < 3; k++) {
    const to = places[B.head][k] + c[k] + out[k] * (r + palm * 0.35) + y[k] * palm * 1.1;
    p[o + A.hand + k] = p[o + A.reach] > 0 ? p[o + A.hand + k] * (1 - w) + to * w : to;
  }
  p[o + A.reach] = Math.max(p[o + A.reach], w); p[o + A.hold] = Math.max(p[o + A.hold], w);
  const yaw = p[P.yaw];
  p[o + A.elbowTo] = Math.cos(yaw) * 0.6 * sg + Math.sin(yaw) * 0.5; p[o + A.elbowTo + 1] = -0.6; p[o + A.elbowTo + 2] = -Math.sin(yaw) * 0.6 * sg + Math.cos(yaw) * 0.5;
  p[P.curl + i] = 0.2;
}
/** Adds the lasting pose. `run` 0 to 1: whoever runs for his life lets go more. */
export function suffer(p: Pose, s: Skeleton, wounds: Wound[], drawn: ArrayLike<number>, places: Solved['at'], busy: ArrayLike<number>, alive: ArrayLike<number>, run: number, leg: number, held: number[]) {
  const taken = [0, 0];
  for (let n = wounds.length - 1; n >= 0; n--) {
    const w = wounds[n], b = w.body, k = w.deep * ease(0.25, 0.9, w.age) * (w.age < 12 ? 1 : 1 - 0.45 * ease(12, 30, w.age)), pulse = 1 + 0.12 * Math.sin(w.age * 5.1 + b);
    if (k < 0.02) continue;
    const side = b >= 4 ? (b >= 7 && b < 10) || b >= 13 ? 1 : -1 : 0;
    if (b === B.head) { p[P.head + 1] += 0.28 * k * pulse; p[P.head + 2] += 0.2 * k; p[P.chest] += 0.12 * k; }
    else if (b < 3) { p[P.belly] += 0.2 * k * pulse; p[P.chest] += 0.18 * k; p[P.head + 1] += 0.08 * k; p[P.hip + 1] -= 0.035 * leg * k; }
    else if (b < 10) {
      const o = P.arm[side > 0 ? 1 : 0], own = k * (1 - busy[side > 0 ? 1 : 0]);
      // A thick hand does not get far across the chest: the stump comes towards it.
      const thick = 3 * Math.max(0, s.radius[B.hand[0]] / (s.upper + s.fore) - 0.25);
      const reach = Math.max(0.6, s.girth / s.upper);
      // Where the shoulders alone span more than an arm, bring the stump
      // in above the belly instead of asking the good hand to cross it.
      const across = ease(0.6, 0.75, s.at[B.arm[0]][0] / (s.upper + s.fore));
      // A stump is held before the chest, clear of it, where the other hand can get to it and its end is seen.
      // The shoulder is drawn in, the arm hangs close with its elbow bent and stops swinging.
      p[P.belly + 1] += 0.09 * side * k; p[P.chest + 1] += 0.12 * side * k; p[P.chest] += 0.14 * k; p[P.chest + 2] += 0.16 * side * k; p[P.head + 1] += 0.1 * k * pulse; p[P.head + 2] += 0.1 * side * k;
      p[o + A.swing] += ((w.stump ? 1.32 + 0.6 * reach + 0.25 * across : 0.12) - p[o + A.swing]) * 0.85 * own; p[o + A.out] += ((w.stump ? 0.16 + 0.3 * reach - thick - 1.15 * across : 0.04) - p[o + A.out]) * 0.85 * own; p[o + A.elbow] += ((w.stump ? 0.3 : 0.75) - p[o + A.elbow]) * 0.7 * own; p[o + A.shrug] += 0.16 * k;
    } else { p[P.belly] += 0.15 * k; p[P.chest] += 0.1 * k; p[P.belly + 1] -= 0.09 * side * k; }
    // One hand for one wound, the newest first; the head is held only for a while.
    const i = freeHand(b, busy, alive);
    if (i < 0 || taken[i] || b === 12 || b === 15) continue;
    const want = (b === B.head ? w.deep * ease(0, 0.7, w.age) : k) * (1 - busy[i]) * (1 - 0.6 * run) * (b === B.head ? 1 - ease(1.6, 2.6, w.age) : w.stump ? (alive[b] ? 1 : 0) : press(w.age));
    taken[i] = 1;
    held[i] += (Math.min(1, want * 1.15) - held[i]) * 0.12;
    if (held[i] > 0.02 && b === B.head) nurse(p, s, i, held[i], drawn, places);
    else if (held[i] > 0.02 && w.stump) cradle(p, s, i, b, held[i], drawn, places);
    else if (held[i] > 0.02) clutch(p, s, i, b, w.at, held[i], drawn, places);
  }
  for (const i of [0, 1]) if (!taken[i]) held[i] = 0;
}
