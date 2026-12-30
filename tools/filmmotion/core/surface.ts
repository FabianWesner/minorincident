// The skin of a drawn figure, to lay a hand on: each of its 16 bodies as a table of radii around its own Y, and
// as two maps of how far it goes ahead and back: a chest is flat, and between it and a sleeve there is air that no radius knows of.
import { qrot, type Vec } from './math';
import type { Skeleton } from './skeleton';

const round = 36, high = 20, wide = 28, maps = 2 + round * high, step = (2 * Math.PI) / round;
/** Of the skin points of a body against its joint: lowest and highest, then `round` radii for each of `high` slices; then the breadth, and for as many slices `wide` places ahead and as many back. */
export function rind(cloud: number[][]): Float32Array {
  const o = new Float32Array(maps + 1 + 2 * wide * high), ys = cloud.map(p => p[1]).sort((a, b) => a - b), n = ys.length;
  if (n < 8) return o;
  const low = (o[0] = ys[Math.floor(n * 0.004)]), top = (o[1] = ys[Math.floor((n - 1) * 0.996)]), tall = top - low || 1, where: number[] = [];
  const broad = (o[maps] = 1e-3 + cloud.map(p => Math.abs(p[0])).sort((a, b) => a - b)[Math.floor((n - 1) * 0.996)]), front = o.subarray(maps + 1, maps + 1 + wide * high).fill(-9), rear = o.subarray(maps + 1 + wide * high).fill(-9);
  for (const [x, y, z] of cloud) {
    const i = Math.min(high - 1, Math.max(0, Math.floor(((y - low) / tall) * high))), k = Math.min(wide - 1, Math.max(0, Math.floor(((x / broad + 1) / 2) * wide)));
    front[i * wide + k] = Math.max(front[i * wide + k], z); rear[i * wide + k] = Math.max(rear[i * wide + k], -z);
  }
  // Where only the back of her has points, or only the front, as at a seam or a silhouette, the maps know nothing.
  const thick = Array.from(front, (z, k) => z + rear[k]).filter(d => d > 0).sort((a, b) => a - b), least = 0.6 * (thick[thick.length >> 1] ?? 0);
  front.forEach((z, k) => { if (z + rear[k] < least) front[k] = rear[k] = -9; });
  // Fields without a point between others: from those beside them, two fields far at most.
  for (const map of [front, rear]) for (let n = 0; n < 2; n++) {
    const was = map.slice();
    for (let i = 0; i < high; i++) for (let k = 0; k < wide; k++) if (was[i * wide + k] < -8) {
      let sum = 0, of = 0;
      for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const v = i + a < 0 || i + a >= high || k + b < 0 || k + b >= wide ? -9 : was[(i + a) * wide + k + b]; if (v > -8) { sum += v; of++; } }
      if (of > 1) map[i * wide + k] = sum / of;
    }
  }
  for (const [x, y, z] of cloud) {
    const i = Math.min(high - 1, Math.max(0, Math.floor(((y - low) / tall) * high))), k = ((Math.round(Math.atan2(x, z) / step) % round) + round) % round, at = 2 + i * round + k;
    o[at] = Math.max(o[at], Math.hypot(x, z));
    where.push(at);
  }
  // The middle of what lies outermost: the farthest point of each field would make her thicker than she is.
  const sum = new Float32Array(o.length), count = new Float32Array(o.length);
  cloud.forEach(([x, , z], n) => { const r = Math.hypot(x, z), at = where[n]; if (r > o[at] - 0.015) { sum[at] += r; count[at]++; } });
  for (let k = 2; k < o.length; k++) if (count[k]) o[k] = sum[k] / count[k];
  // Where no point lies the neighbours tell: all round first, then from slice to slice.
  for (let i = 0; i < high; i++) {
    const row = o.subarray(2 + i * round, 2 + (i + 1) * round), was = row.slice();
    if (was.some(r => r > 0)) for (let k = 0; k < round; k++) if (!was[k]) {
      let a = 1, b = 1;
      while (!was[(k - a + round) % round]) a++;
      while (!was[(k + b) % round]) b++;
      const p = was[(k - a + round) % round], q = was[(k + b) % round];
      // A wide gap is where the body goes on into the next one, as an arm into the chest: no skin of its own there.
      row[k] = a + b > 5 ? Math.min(p, q) * 0.8 : (p * b + q * a) / (a + b);
    }
  }
  for (let i = 1; i < high; i++) if (!o[2 + i * round]) o.copyWithin(2 + i * round, 2 + (i - 1) * round, 2 + i * round);
  for (let i = high - 2; i >= 0; i--) if (!o[2 + i * round]) o.copyWithin(2 + i * round, 2 + (i + 1) * round, 2 + (i + 2) * round);
  return o;
}

/** A figure as it is drawn: where the joints of its bodies are, and how these are turned (x y z w). */
export type Drawn = { s: Pick<Skeleton, 'rind' | 'height'>; at: ArrayLike<number>; turn: ArrayLike<number>; alive?: ArrayLike<number | boolean> };
const l = [0, 0, 0], back = [0, 0, 0, 1];
/** How deep a place lies in one body: metres, below 0 outside. Level with the skin it is 0 all round, above and below the body it is outside. */
export function deep(f: Drawn, b: number, p: Vec) {
  const t = f.s.rind[b], low = t[0], top = t[1];
  if (f.alive && !f.alive[b]) return -9;
  for (let k = 0; k < 3; k++) { l[k] = p[k] - f.at[b * 3 + k]; back[k] = -f.turn[b * 4 + k]; }
  back[3] = f.turn[b * 4 + 3];
  qrot(l, back, l);
  const h = ((l[1] - low) / (top - low || 1)) * high - 0.5, i = Math.min(high - 2, Math.max(0, Math.floor(h))), v = Math.min(1, Math.max(0, h - i));
  const a = Math.atan2(l[0], l[2]) / step, k = Math.floor(a), u = a - k, at = (i: number, k: number) => t[2 + i * round + (((k % round) + round) % round)];
  const r = (at(i, k) * (1 - u) + at(i, k + 1) * u) * (1 - v) + (at(i + 1, k) * (1 - u) + at(i + 1, k + 1) * u) * v;
  const flat = Math.min(r - Math.hypot(l[0], l[2]), l[1] - low, top - l[1]);
  if (flat < 0) return flat;
  // Within the radii: ahead and back the maps know it better.
  const c = ((l[0] / t[maps] + 1) / 2) * wide - 0.5, m = Math.min(wide - 2, Math.max(0, Math.floor(c))), e = Math.min(1, Math.max(0, c - m));
  return Math.min(flat, over(t, maps + 1 + i * wide + m, v, e) - l[2], over(t, maps + 1 + wide * high + i * wide + m, v, e) + l[2]);
}
/** What a map says between four of its fields; 9 where it knows nothing. */
function over(t: ArrayLike<number>, o: number, v: number, e: number) {
  let sum = 0, all = 0;
  for (let k = 0; k < 4; k++) {
    const z = t[o + (k >> 1) * wide + (k & 1)], w = (k >> 1 ? v : 1 - v) * (k & 1 ? e : 1 - e);
    if (z > -8) { sum += z * w; all += w; }
  }
  return all > 0.3 ? sum / all : 9;
}
/** The deepest of several. */
export function depth(f: Drawn, on: readonly number[], p: Vec) {
  let most = -9;
  for (const b of on) most = Math.max(most, deep(f, b, p));
  return most;
}
/**
 * Where a straight way first meets the skin of these bodies: `through` lies on it, it goes along `way` (a unit vector), from `far` metres before `through`.
 * Writes the place and gives the body, or -1 if it passes them all: then `out` is the place where it comes closest.
 */
export function meet(f: Drawn, on: readonly number[], through: Vec, way: Vec, out: number[], far = 0.6) {
  let least = -9, near = 0, last = -far;
  const p = [0, 0, 0], put = (t: number) => { for (let k = 0; k < 3; k++) p[k] = through[k] + way[k] * t; return p; };
  for (let t = -far; t <= 0.25; t += 0.012) {
    const d = depth(f, on, put(t));
    if (d > least) { least = d; near = t; }
    if (d >= 0) {
      let a = last, b = t;
      for (let n = 0; n < 5; n++) { const m = (a + b) / 2; if (depth(f, on, put(m)) >= 0) b = m; else a = m; }
      put(b);
      for (let k = 0; k < 3; k++) out[k] = p[k];
      return on.reduce((w, c) => (deep(f, c, p) > deep(f, w, p) ? c : w), on[0]);
    }
    last = t;
  }
  put(near);
  for (let k = 0; k < 3; k++) out[k] = p[k];
  return -1;
}
