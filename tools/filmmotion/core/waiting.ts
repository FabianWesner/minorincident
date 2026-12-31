// What people do while nothing happens: one thing for a few seconds, then they stand again as they are used to. No clip and no figure by name: every hand goes to a
// place on or beside the own body, measured on it. Who does what, and when, is decided in the street (crowd/street/waits.ts); the arms are led in repose.ts.
import { clamp, ease, mix, wrap } from './math';
import type { Intent } from './gait';
import { B, type Skeleton } from './skeleton';
import { deep } from './surface';

/** Each with the seconds it takes. Straps, helmet and survey are for whoever wears a harness and a helmet. */
export const waits = { watch: 3.6, look: 4.6, rub: 4.2, stretch: 3.8, unbend: 3.6, brow: 2.8, glove: 3.8, crouch: 5.2, point: 3.4, follow: 3.2, beckon: 2.6, strap: 3.4, helmet: 3, survey: 5.4,
  // Of those who sit; the last two are a child's.
  wrap: 4.2, warm: 4, hark: 3.8, bury: 5, comfort: 4.4, heed: 4, swing: 5, nestle: 5.6 } as const;
export type Wait = keyof typeof waits;
export const waiting = (does: string): does is Wait => does in waits;

type Vec = number[];
/** What repose.ts lends for it. */
export type Hands = {
  readonly s: Skeleton; readonly long: number; readonly broad: number;
  readonly goals: { w: number; at: Vec; tips: Vec; palm: Vec; pole: Vec; sure: number; curl: number; quick?: boolean; firm?: boolean; shrug: number }[];
  /** Nod, turn and tilt of the head; bend, lean and turn of the trunk. */
  readonly wish: Float64Array;
  /** How far the hips go down, share of the leg. */
  sink: number;
  put(i: number, x: number, y: number, z: number, tips: Vec, palm: Vec, curl?: number, sure?: number, w?: number, pole?: Vec): void;
  onThigh(i: number, t: number, far: number): void;
  /** It sits: a hand that is not asked for stays where it lies, and goes back there afterwards. */
  readonly sat: boolean;
  /** Where the neighbour's shoulder is, seen from the own chest. */
  readonly beside?: ArrayLike<number>;
  /** How much the feet swing that do not reach the ground. */
  kick: number;
  /** A place seen from the head's joint, as the chest sees it now: always in the same list. */
  seen(p: Vec): ArrayLike<number>;
};
const none = { at: [0, 0, 0], turn: [0, 0, 0, 1] };
const crowns = new WeakMap<Skeleton, Map<string, Vec>>();
/** Where a hand lies on the own head, hat and hair included: straight out from its middle, seen from its joint. For the left; the right one is mirrored. */
function onHead(s: Skeleton, name: string, way: Vec, hand: number) {
  let all = crowns.get(s);
  if (!all) crowns.set(s, (all = new Map()));
  let at = all.get(name);
  if (!at) {
    const f = { s, at: new Float64Array(48), turn: Float64Array.from({ length: 64 }, (_, k) => none.turn[k % 4]) }, r = s.radius[B.head], l = Math.hypot(...way), place = (d: number) => way.map((v, k) => s.com[B.head][k] + (v / l) * d);
    let d = 2.4 * r;
    while (d > 0.6 * r && deep(f, B.head, place(d)) < -0.012) d -= 0.006;
    all.set(name, (at = place(d + hand)));
  }
  return at;
}
/** `t`: seconds since it began; `side`: the hand it prefers; `one`: the only hand it has free. */
export function wait(h: Hands, does: Wait, t: number, side: number, seed: number, i: Intent, one?: number) {
  const { s, long, broad, goals, wish: w } = h, mid = -broad / long, front = s.belly[2] / long, first = one ?? side, both = one === undefined ? [0, 1] : [one], on = (a: number, b: number) => ease(a, a + 0.35, t) * (1 - ease(b - 0.35, b, t)), left = first ? -1 : 1, overhead = long > 1.9 * s.radius[B.head];
  const laid = 1.3 * s.radius[B.hand[0]], lie = (name: string, way: Vec) => onHead(s, name, way, laid);
  const head = (a: number, p: Vec, tips: Vec, palm: Vec, pole = [1, -0.1, 0.35]) => {
    const sg = a ? -1 : 1, at = Array.from(h.seen([sg * p[0], p[1], p[2]])), g = goals[a];
    // The hand turns with the head.
    const turned = (d: Vec) => { const to = h.seen([sg * (p[0] + d[0]), p[1] + d[1], p[2] + d[2]]); return [sg * (to[0] - at[0]), to[1] - at[1], to[2] - at[2]]; };
    tips = turned(tips);
    h.put(a, 0, 0, 0, tips, turned(palm), 0.18, 0.66, 1, pole);
    // From the fingers back to the wrist, and never farther than the arm is long.
    const back = 0.55 * s.radius[B.hand[a]], x = [(a ? -1 : 1) * at[0] - tips[0] * back - broad, at[1] - tips[1] * back - s.offset[B.arm[0]][1], at[2] - tips[2] * back], far = Math.min(1, (0.93 * long) / Math.hypot(...x));
    g.at[0] = broad + x[0] * far; g.at[1] = s.offset[B.arm[0]][1] + x[1] * far; g.at[2] = x[2] * far; g.firm = true;
  };
  if (does === 'watch') {
    // The forearm comes up before the belly, the other hand pushes the sleeve back; then a look into the distance and a shake of the head.
    const wrist = one === 0 || one === undefined ? 0 : 1, sg = wrist ? -1 : 1, k = 1 - ease(2.1, 2.5, t);
    h.put(wrist, mid + 0.16, -0.3 - 0.12 * (1 - k), front + 0.36, [-1, 0.08, 0.25], [0, -1, 0.15], 0.45);
    if (one === undefined && t > 0.7 && t < 1.7) { h.put(1 - wrist, mid + 0.06, -0.23, front + 0.4 + 0.05 * Math.sin(t * 9), [-0.75, -0.35, 0.5], [-0.2, -1, 0], 0.6); }
    w[0] += 0.42 * k - 0.1 * (1 - k); w[1] += sg * 0.22 * k + (1 - k) * (-sg * 0.35 + 0.16 * Math.sin((t - 2.4) * 9)); w[3] += 0.08 * k;
  } else if (does === 'look') {
    // One hand over the eyes, slowly from one side to the other.
    const far = Math.sin(clamp((t - 0.7) / 3.2, 0, 1) * 2 * Math.PI);
    if (overhead) head(first, lie('shade', [0.62, 0.62, 0.9]), [-0.95, 0.2, 0.4], [0.1, -1, 0.25]);
    w[1] += left * (far > 0 ? 0.65 : 0.42) * far; w[5] += left * 0.36 * far; w[0] -= 0.06; w[3] += 0.05; h.sink = 0.012;
  } else if (does === 'rub') {
    // Hands up and down the other arm, the shoulders drawn up.
    const k = Math.sin(t * 7), b = front + 0.13;
    for (const a of both) { h.put(a, mid * 2 + 0.07, -0.36 + (a === first ? 0.07 : -0.07) * k - (a === first ? 0 : 0.1), b + (a === first ? 0.05 : 0), [-0.85, 0.3, -0.45], [-0.4, 0, -0.9], 0.35, 0.8, 1, [0.6, -1, 0.35]); goals[a].shrug = 0.2; if (t > 0.5) goals[a].quick = true; }
    w[3] += 0.12; w[0] += 0.1; w[4] += 0.05 * Math.sin(t * 2.4 + seed); w[5] += 0.04 * Math.sin(t * 1.7);
  } else if (does === 'stretch') {
    // Both fists up and out, the back hollow, over to one side and to the other.
    const k = on(0.35, 3.3), lean = Math.sin((t - 0.6) * 2.1) * k;
    for (const a of both) { const sg = a ? -1 : 1; h.put(a, 0.12 + 0.46 * k, mix(-0.3, 0.76 + 0.1 * sg * lean, k), mix(0.35, 0.02, k), [mix(-0.5, 0.25, k), 1, 0], [-0.2, 0, 1], 0.72, 0.6, 1, [1, -0.1, mix(-0.5, 0.1, k)]); goals[a].shrug = 0.3 * k; }
    w[3] -= 0.24 * k; w[0] -= 0.22 * k; w[4] += 0.16 * lean; w[2] += 0.12 * lean;
  } else if (does === 'unbend') {
    // Hands in the small of the back, the belly out, and a turn each way.
    const k = on(0.5, 3.2);
    const turn = ease(0.45, 0.95, t), round = (0.45 + 4 * s.girth) * (1 - ease(0.15, 0.6, t));
    for (const a of both) h.put(a, round + 0.05, -0.56, -0.34 * ease(0.15, 0.55, t), [mix(0.25, -1, turn), mix(-1, -0.25, turn), -0.1 - 0.1 * turn], [-0.2, 0, 1], 0.3, 0.7, 1, [1, 0, -0.8]);
    w[3] -= 0.32 * k; w[0] -= 0.12 * k; w[5] += 0.2 * Math.sin((t - 0.6) * 2.4) * k;
  } else if (does === 'brow') {
    // The back of the hand once across, then it is shaken out.
    const k = ease(0.55, 1.35, t);
    if (t < 1.6) {
      // Along the forehead as round as it is.
      const n = Math.min(3, Math.floor(k * 4)), way = (m: number) => lie('brow' + m, [0.72 - 0.3 * m, 0.55, 1]), a = way(n), b = way(n + 1), u = k * 4 - n;
      head(first, a.map((v, m) => mix(v, b[m], u)), [-0.9, 0.3, 0.4], [0.1, 0.35, 1]); w[1] += left * 0.2 * (0.5 - k); w[0] += 0.12; }
    else {
      const shake = 0.06 * Math.sin(t * 16) * (1 - ease(2.1, 2.5, t));
      if (h.sat) h.put(first, 0.16, -0.26, Math.max(0.28, front + 0.24) + shake, [0.15, -0.35, 0.9], [-0.35, -0.85, -0.35], 0.12);
      else h.put(first, 0.24, -0.62, 0.28 + shake, [0.2, -0.9, 0.5], [-0.4, 0.2, -1], 0.12);
      goals[first].quick = t > 1.95 && t < 2.45; w[0] -= 0.1; goals[first].shrug = -0.05;
    }
  } else if (does === 'glove') {
    // One hand held out, the other pulls at its cuff, twice each.
    const second = t > 1.8, a = second ? 1 - first : first, tug = Math.max(0, Math.sin((t - (second ? 2.2 : 0.55)) * 7.5)) * on(second ? 2.1 : 0.45, second ? 3.6 : 1.75);
    const held = one ?? a, x = mid + 0.14;
    h.put(held, x, -0.44 - 0.03 * tug, front + 0.34, [-0.35, 0.3, 1], [-0.2, -1, 0.2], 0.12 + 0.3 * tug);
    if (one === undefined) { h.put(1 - held, mid + 0.02, -0.4 - 0.05 * tug, front + 0.27 - 0.12 * tug, [-0.7, -0.45, 0.45], [-0.45, -0.7, 0], 0.75); goals[1 - held].quick = t > 0.5; }
    w[0] += 0.34; w[1] += (held ? -1 : 1) * 0.12; w[3] += 0.06; w[4] += 0.05 * tug;
  } else if (does === 'crouch') {
    // Down on the haunches, the forearms on the thighs, a look at the ground and one ahead.
    const k = on(0.1, 4.8);
    h.sink = (s.girth > 0.03 ? 0.22 : 0.4) * ease(0.1, 0.9, t) * (1 - ease(4.1, 4.9, t));
    for (const a of both) if (t > 0.45 && t < 4.7) h.onThigh(a, a, s.girth > 0.03 ? 0.95 : 0.7); else h.put(a, 0.1, -0.78, front + 0.2, [-0.1, -0.8, 0.6], [-0.5, -0.6, 0], 0.3);
    w[0] += (t < 2.2 ? 0.2 : -0.22) * k; w[1] += (t < 2.2 ? 0 : 0.4 * Math.sin((t - 2.2) * 2.2)) * k; w[3] += 0.2 * k;
  } else if (does === 'point') {
    // The arm nearer to it, stretched, and shaken once or twice.
    const way = i.look ? wrap(Math.atan2(i.look[0] - i.x, i.look[2] - i.z) - i.yaw) : 0.4 * left, a = one ?? (way > 0 ? 0 : 1), out = clamp(a ? -way : way, -0.35, 1.3), k = on(0.15, 3), jab = 0.05 * Math.max(0, Math.sin((t - 0.9) * 8)) * ease(0.9, 1, t) * (1 - ease(1.9, 2.1, t)), reach = mix(0.5, 0.9 + jab, k), sn = Math.sin(out), cs = Math.cos(out);
    h.put(a, sn * reach, mix(-0.4, 0.1, k), cs * reach, [sn, 0.12, cs], [-0.35, -1, 0], 0.3, 0.9, 1, [0.7, -1, -0.2]);
    w[5] += clamp(way, -0.8, 0.8) * 0.22; w[3] += 0.06;
  } else if (does === 'follow') {
    // Looks where the other one points, on the toes for it, and nods.
    w[3] += 0.1 * on(0.2, 1.9); w[2] += 0.1 * left * on(0.3, 2); w[0] += t > 1.9 && t < 2.9 ? 0.2 * Math.sin((t - 1.9) * 2 * Math.PI * 2) ** 2 : -0.05;
  } else if (does === 'beckon') {
    // The forearm swings back towards the own shoulder: come here.
    const k = 0.5 + 0.5 * Math.sin((t - 0.3) * 10.5), n = ease(0.3, 0.6, t) * (1 - ease(1.9, 2.2, t));
    h.put(first, 0.26, 0.16 + 0.12 * k * n, 0.6 - 0.28 * k * n, [-0.05, mix(0.75, 1, k * n), mix(0.7, -0.55, k * n)], [-0.35, 0.2, -1], 0.12 + 0.3 * k * n, 1, 1, [0.9, -0.9, 0]); goals[first].quick = t > 0.3;
    w[0] -= 0.14 * k * n; w[2] += left * 0.08; w[5] -= left * 0.08;
  } else if (does === 'strap') {
    // Both thumbs under the braces, a hitch of the shoulders, then a look down one side and a pull there.
    const hitch = Math.max(0, Math.sin((t - 0.6) * 5.2)) * on(0.5, 1.9), low = on(1.9, 3.3);
    for (const a of both) { const own = a === first ? low : 0; h.put(a, mix(-0.1, -0.02, own), mix(-0.12 + 0.05 * hitch, -0.56, own), front + mix(0.12, 0.14, own), [-0.45, mix(0.9, -0.3, own), mix(0, 0.3, own)], [-0.2, 0, -1], 0.75, 0.9, 1, [0.9, -0.8, 0]); goals[a].shrug = 0.26 * hitch; goals[a].quick = own > 0.5; }
    goals[first].at[1] -= 0.04 * long * Math.max(0, Math.sin((t - 2.2) * 9)) * low;
    w[0] += 0.12 + 0.3 * low; w[1] += left * 0.35 * low; w[3] += 0.12 * low - 0.1 * hitch; w[4] += 0.06 * low;
  } else if (does === 'helmet') {
    // By the brim, a push to one side and back until it sits.
    const k = Math.sin((t - 0.6) * 5.5) * on(0.6, 2.5);
    head(first, lie('side', [0.8, 0.36, 0.66]), [-0.3, 0.85, 0.3], [-0.85, -0.2, -0.4]);
    if (one === undefined && overhead) head(1 - first, lie('side', [0.8, 0.36, 0.66]), [-0.3, 0.85, 0.3], [-0.85, -0.2, -0.4]);
    w[2] += 0.13 * k; w[0] += 0.12 - 0.06 * k;
  } else if (does === 'wrap') {
    // Takes hold of what it wears or has round it, draws it up to the chest, and a tug more.
    const up = ease(0.55, 1.3, t), tug = 0.05 * Math.max(0, Math.sin((t - 1.5) * 5)) * on(1.4, 2.9);
    if (t < 3.6) for (const a of both) { h.put(a, mix(0.02, mid + 0.17, up), mix(-0.5, -0.2, up) - (a === first ? 0 : 0.09) + tug, front + mix(0.42, 0.24, up), [-0.75, 0.55, 0.25], [-0.25, -0.15, -1], 0.8, 0.8, 1, [0.9, -0.9, 0.1]); goals[a].shrug = 0.24 * up; }
    w[0] += 0.2 * on(0.1, 3.6); w[3] += 0.12 * on(0.1, 3.7); w[4] += 0.05 * Math.sin(t * 2.1) * up;
  } else if (does === 'warm') {
    // Palm on palm, to and fro, and a breath into them.
    const k = Math.sin(t * 9) * on(0.5, 3.2), breath = on(1.6, 2.7);
    if (t < 3.4) for (const a of both) { const sg = a === first ? 1 : -1; h.put(a, mid + 0.045, -0.36 + 0.12 * breath, front + 0.34 + 0.035 * sg * k, [-0.12, 0.35, 1], [-1, 0, 0], 0.08, 0.8, 1, [0.9, -0.9, 0]); if (t > 0.5 && t < 3) goals[a].quick = true; goals[a].shrug = 0.14; }
    w[0] += 0.12 + 0.26 * breath; w[3] += 0.12 + 0.08 * breath;
  } else if (does === 'hark') {
    // A noise: the head comes up and round at once, holds still, and tries the other side.
    const to = seed % 2 ? 1 : -1, k = on(0, 3.6);
    w[1] += to * (t < 1.9 ? 0.75 : -0.5) * k; w[0] -= 0.24 * k; w[3] -= 0.12 * k; w[5] += to * (t < 1.9 ? 0.16 : -0.1) * k; w[2] += to * 0.09 * k;
  } else if (does === 'bury') {
    // Bent over, the face in both hands for a few breaths; once they rub it.
    const k = on(0.15, 4.3), rub = 0.05 * s.radius[B.head] * Math.sin(t * 7) * on(2.2, 3.3);
    if (t > 0.35 && t < 4.2) for (const a of both) { const p = lie('cheek', [0.42, 0.16, 1]); head(a, [p[0], p[1] + rub, p[2]], [-0.25, 1, 0.25], [0, 0, -1], [0.45, -1, 0.15]); }
    w[3] += 0.5 * k; w[0] += 0.36 * k; w[4] += 0.03 * Math.sin(t * 1.6) * k;
  } else if (does === 'comfort') {
    // The nearer hand on the neighbour's shoulder, a few pats, the head to him.
    const at = h.beside, a = one ?? (at && at[0] < 0 ? 1 : 0), sg = a ? -1 : 1, k = on(0.2, 3.9), over = ease(0.55, 1.05, t) * (1 - ease(3.1, 3.55, t));
    let stretch = 0;
    if (at && t > 0.2 && t < 3.8 && at[0] * sg > 0) {
      const pat = 0.06 * long * Math.max(0, Math.sin((t - 1) * 8.5)) * on(1, 2.7), g = goals[a];
      h.put(a, 0, 0, 0, [0.55, 0.4, 0.75], [0.75, -0.65, -0.1], 0.25, 0.9, 1, [0.6, -1, -0.1]);
      // Up before the own shoulder first and over from there; the palm comes to lie, the wrist is behind it.
      const back = 0.75 * s.radius[B.hand[a]], x = [mix(0.1 * long, at[0] * sg - 0.1 * back - broad, over), at[1] - 0.65 * back + pat + 0.1 * long * (1 - over) - s.offset[B.arm[0]][1], mix(front * long + 0.3 * long, at[2] - 0.75 * back, over)], far = Math.min(1, (0.95 * long) / Math.hypot(...x));
      g.at[0] = broad + x[0] * far; g.at[1] = s.offset[B.arm[0]][1] + x[1] * far; g.at[2] = x[2] * far; g.firm = over > 0.5;
      stretch = clamp((Math.hypot(at[0] * sg - 0.1 * back - broad, at[1] - 0.65 * back - s.offset[B.arm[0]][1], at[2] - 0.75 * back) / long - 0.9) * 0.8, 0, 0.22);
    }
    w[4] -= sg * (0.16 + stretch) * k; w[5] += sg * (0.14 + 0.5 * stretch) * k; w[2] -= sg * 0.12 * k; w[3] += 0.06 * k; w[0] += t > 1.2 && t < 2.6 ? 0.08 * Math.sin((t - 1.2) * 9) ** 2 : 0;
  } else if (does === 'heed') {
    // A hand lies on its shoulder: the head goes down and a little away from it, and nods once.
    const way = i.look ? wrap(Math.atan2(i.look[0] - i.x, i.look[2] - i.z) - i.yaw) : left, sg = way > 0 ? 1 : -1, k = on(0.1, 3.7);
    w[0] += 0.3 * k + 0.12 * Math.sin((t - 2) * 5) ** 2 * on(2, 2.6); w[2] += sg * 0.2 * k; w[4] += sg * 0.06 * k; w[3] += 0.08 * k;
  } else if (does === 'swing') {
    h.kick = on(0.1, 4.6); w[0] += 0.18 * h.kick; w[2] += 0.12 * Math.sin(t * 2.6) * h.kick; w[4] += 0.05 * Math.sin(t * 2.6) * h.kick;
  } else if (does === 'nestle') {
    // The head against whoever sits beside it.
    const way = i.look ? wrap(Math.atan2(i.look[0] - i.x, i.look[2] - i.z) - i.yaw) : left, sg = way > 0 ? 1 : -1, k = ease(0.1, 1.1, t) * (1 - ease(4.6, 5.4, t));
    w[4] -= sg * 0.34 * k; w[2] -= sg * 0.3 * k; w[1] -= sg * 0.5 * k; w[0] += 0.12 * k;
  } else {
    // Looks a thing over: bent a little, up and down it, then the hands on the hips and a step back in the trunk.
    const k = on(0.2, 3.4), sure = ease(3.5, 3.9, t);
    for (const a of both) if (a === first || t > 3.4) { const near = ease(0.1, 0.6, a === first ? t : t - 3.4); h.put(a, 0.16 + s.girth + 0.22 * (1 - near), -0.66, -0.04, [mix(0.2, -0.2, near), mix(-1, -0.5, near), 0.75 * near], [-1, -0.1, -0.2], 0.3, 0.9, 1, [1, 0.1, -0.75]); }
    w[3] += 0.3 * k - 0.1 * sure; w[0] += k * (0.05 - 0.28 * Math.sin(t * 1.9)) + sure * 0.12 * Math.sin((t - 3.5) * 9) * (1 - ease(4.6, 4.9, t)); w[1] += 0.42 * k * Math.sin(t * 1.25 + 0.4); w[5] += 0.16 * k * Math.sin(t * 1.25); h.sink = 0.05 * k;
  }
  // At the end the hands sink to the thighs, and only there they are let go; the elbows go first, or an arm that is level turns over.
  const end = ease(waits[does] - 0.75, waits[does] - 0.2, t);
  if (end > 0 && does !== 'crouch' && !h.sat) for (const g of goals) if (g.w) {
    const to = [broad + 2 * s.girth, s.offset[B.arm[0]][1] - 0.95 * long, 0.07 * long + 3 * s.girth];
    // From behind the back round the hip.
    const behind = g.at[2] < 0 && g.at[1] < 0;
    if (g.at[2] < 0) to[0] += 0.3 * long * (1 - ease(0.7, 1, end));
    for (let k = 0; k < 3; k++) { g.at[k] = mix(g.at[k], to[k], k === 0 && behind ? Math.min(1, 1.6 * end) : end) + (k === 0 && behind ? 0.16 * long * Math.sin(Math.PI * end) : 0); if (!behind) g.pole[k] = mix(g.pole[k], [0.2, -1, -0.45][k], Math.min(1, 3 * end)); g.tips[k] = mix(g.tips[k], [-0.1, -1, 0.15][k], behind ? Math.min(1, 1.8 * end) : end); g.palm[k] = mix(g.palm[k], [-1, 0, 0][k], end); }
    g.curl = mix(g.curl, 0.3, end); g.sure *= 1 - 0.7 * end; g.shrug *= 1 - end; g.quick = false; if (end > 0.4) g.firm = false;
  }
}
