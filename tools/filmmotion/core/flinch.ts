// What a blow does to the will: the body curls around the wound, a hand goes there, a leg gives way. The push itself is physics
// (Body.hit); this is the short pose an animator would put under it.
import { ease, mix } from './math';
import { A, P, type Pose } from './pose';
import { B, type Skeleton } from './skeleton';
import type { Solved } from './pose';
import { clutch, freeHand } from './wounds';

export type Flinch = {
  body: number;
  /** Does it hurt enough for a hand to go there? */
  wound: boolean; /** A bullet: it goes through one like a crack of a whip. */ shot: boolean;
  /** 0 to 1. */
  size: number; age: number;
  /** Where the blow came from, seen from the figure: + from the front, + from its right. */
  fore: number; right: number;
  /** The wound in the body's own frame. */
  at: number[];
  /** -1 to 1: no two alike. */
  odd: number[];
};
/** Fighting for balance after a push. */
export type Reel = {
  size: number; age: number;
  /** Where the push goes, seen from the figure: + to its front, + to its right. */
  fore: number; right: number;
  /** Turns of the arms per second, which arm is ahead, how far apart they are. */
  pace: number; first: number; apart: number; odd: number;
};
/** Arms row for balance, the trunk throws itself against the push. */
export function reel(p: Pose, r: Reel, busy: number[], leg: number) {
  const t = r.age, long = 0.65 + 0.75 * r.size, k = r.size * ease(0.02, 0.13, t) * (1 - ease(0.45 * long, long, t));
  if (k <= 0.001) return;
  const all = Math.abs(r.fore) + Math.abs(r.right) || 1, back = Math.max(0, -r.fore) / all, front = Math.max(0, r.fore) / all, side = Math.abs(r.right) / all, to = r.right > 0 ? 1 : -1;
  // First the push whips the head and trunk, then they fight against it.
  const whip = 1 - ease(0.08, 0.26, t), fight = 1 - whip;
  const fore = (back - front) * (0.42 * fight - 0.25 * whip), over = -r.right / all * (0.4 * fight - 0.25 * whip);
  p[P.belly] += fore * 0.5 * k; p[P.chest] += fore * 0.5 * k; p[P.belly + 1] += over * 0.5 * k; p[P.chest + 1] += over * 0.5 * k; p[P.chest + 2] += r.odd * 0.35 * k;
  p[P.head + 1] += (front - back) * (-0.35 * whip + 0.1 * fight) * k; p[P.head + 2] += to * side * (0.3 * whip - 0.2 * fight) * k; p[P.head] += r.odd * 0.25 * fight * k;
  p[P.hip + 1] -= 0.06 * leg * k;
  for (const a of [0, 1]) {
    const o = P.arm[a], w = Math.min(1, k * 1.15) * (1 - busy[a]) * (1 - p[o + A.reach]), turn = 2 * Math.PI * r.pace * t + (a === r.first ? 0 : r.apart), sn = Math.sin(turn), cs = Math.cos(turn), low = a === (r.right > 0 ? 1 : 0);
    if (w < 0.01) continue;
    // Falling back they go round like a mill, wide enough to leave the face free; forward they fly back and then reach ahead; sideways one points down the fall, one up.
    const swing = back * (0.8 + 1.05 * sn) + front * mix(-0.95, 0.5 + 0.55 * (a === r.first ? 1 : -0.6) * cs + 0.25 * sn, ease(0.08, 0.32, t)) + side * (0.35 + 0.5 * sn), out = back * (1.15 + 0.25 * cs) + front * (0.7 + 0.2 * sn) + side * (low ? 0.95 + 0.25 * sn : 1.45 + 0.35 * cs), elbow = back * (0.35 + 0.2 * cs) + front * (1.15 - 0.35 * cs) + side * (low ? 0.25 : 0.55 + 0.2 * sn);
    const put = (c: number, x: number) => void (p[o + c] = mix(p[o + c], x, w));
    put(A.swing, swing); put(A.out, out); put(A.elbow, elbow); put(A.twist, -0.1 - 0.3 * front); put(A.wrist, -0.35); put(A.roll, 0);
    p[o + A.shrug] += 0.14 * w; p[P.curl + a] = mix(p[P.curl + a], 0.12, w);
  }
}
/** Adds the flinch to a pose. `seat` is where the trunk was drawn last, to find the wound. */
export function flinch(p: Pose, s: Skeleton, f: Flinch, drawn: ArrayLike<number>, at: Solved['at'], busy: number[], leg: number, alive: ArrayLike<number>) {
  const t = f.age, long = 0.45 + 0.75 * f.size, sharp = f.shot ? 0.035 : 0.07, k = f.size * (f.shot ? 1.35 - 0.35 * ease(0.06, 0.2, t) : 1) * ease(0, sharp * Math.max(1, (leg / 0.5) ** 2), t) * (1 - ease(0.16 + 0.05 * f.odd[0], long * (1 + 0.2 * f.odd[1]), t)), b = f.body;
  if (k <= 0) return;
  const [o1, o2, o3] = f.odd, bend = (fore: number, side: number, turn: number) => {
    fore *= 1 + 0.35 * o1; side += 0.12 * o2; turn += 0.22 * o3;
    p[P.belly] += fore * 0.5 * k; p[P.chest] += fore * 0.5 * k; p[P.belly + 1] += side * 0.5 * k; p[P.chest + 1] += side * 0.5 * k; p[P.belly + 2] += turn * 0.4 * k; p[P.chest + 2] += turn * 0.6 * k;
  };
  const down = (d: number) => void (p[P.hip + 1] -= d * leg * k);
  if (b === B.head) {
    bend(-0.3 * f.fore, -0.25 * f.right, 0.1 * f.right);
    p[P.head + 1] -= 0.5 * f.fore * k; p[P.head + 2] -= 0.4 * f.right * k; p[P.head] += 0.35 * f.right * k;
    down(0.05);
  } else if (b === B.hip || b === B.belly) {
    // Folds over the wound, knees give.
    bend((f.shot ? 0.62 : 0.85) * Math.min(1, 0.55 / leg), 0.12 * f.right, 0);
    p[P.pitch] += 0.3 * k; p[P.head + 1] += 0.25 * k; 
    // The hip goes the way of the blow, wherever the figure looks.
    const away = (f.shot ? 0.3 : 0.2) * f.fore * leg * k;
    p[P.hip] -= Math.sin(p[P.yaw]) * away; p[P.hip + 2] -= Math.cos(p[P.yaw]) * away;
    down(0.13);
  } else if (b === B.chest) {
    bend(-0.22 * f.fore, -0.12 * f.right, 0.35 * f.right);
    p[P.head + 1] += 0.2 * k;
    down(0.04);
  } else if (b >= 4 && b < 10) {
    // The shoulder is thrown back, the trunk turns after it.
    const right = b >= 7 ? 1 : -1, o = P.arm[b >= 7 ? 1 : 0];
    bend(0.18, 0.16 * right, 0.75 * -right * f.fore);
    p[o + A.shrug] += 0.3 * k; p[o + A.swing] -= 0.35 * f.fore * k; p[o + A.elbow] += 0.5 * k; p[P.head] += 0.45 * -right * k; p[P.head + 1] += 0.2 * k;
    down(0.03);
  } else {
    // The leg gives way: down and over to that side, arms out.
    const right = b >= 13 ? 1 : -1;
    bend(0.35, -0.2 * right, 0);
    p[P.roll] += 0.2 * right * k; p[P.pitch] += 0.15 * k;
    down(f.shot ? 0.27 : 0.17);
    for (const a of [0, 1]) (p[P.arm[a] + A.out] += (a === (right > 0 ? 0 : 1) ? 0.7 : 0.25) * k), (p[P.arm[a] + A.elbow] += 0.3 * k);
  }
  // A free hand goes to the wound; wounds.ts keeps it there.
  const hold = !f.wound || f.odd[3] < -0.75 ? 0 : f.size * ease(0.06, 0.28, t) * (1 - ease(0.55 + 0.5 * f.size, 0.95 + 0.8 * f.size, t)), i = freeHand(b, busy, alive);
  if (hold > 0.02 && i >= 0 && b !== B.head && b < 14 && b !== 12) {
    const w = hold * (1 - busy[i]);
    if (w > 0.02) clutch(p, s, i, b, f.at, w, drawn, at);
  }
}
