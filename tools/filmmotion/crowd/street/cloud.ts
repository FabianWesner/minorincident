import { type joints, clothOf, type Dressing } from './meeting';

type Cloud = {
  before: Float64Array;
  best: Float64Array;
  inside: Float64Array;
  outside: Float64Array;
  left: Float64Array;
  right: Float64Array;
  body: Float32Array;
  head: Float32Array;
  L: Float32Array;
  R: Float32Array;
};
const known = new WeakMap<object, Cloud>();

/** One weighted vertex per small cell, shared by copies of a costume. */
export function prepare(d: Dressing) {
  const previous = known.get(d.figure.s);
  if (previous) return previous;
  const result = samples(d, false).next();
  if (result.done) return result.value;
}

export async function prepareLater(d: Dressing, pause: () => Promise<void>) {
  const work = samples(d, true);
  for (;;) {
    const next = work.next();
    if (next.done) return;
    await pause();
  }
}

function* samples(d: Dressing, split: boolean) {
  const key = d.figure.s;
  const old = known.get(key);
  if (old) return old;
  const m = clothOf(d);
  if (!m) return;
  const { joints, bind } = d.figure.s;
  function* sample(step: number, re?: RegExp) {
    const seen = new Set<number>(),
      out: number[] = [];
    const use = joints.map(name => !re || re.test(name));
    for (const { rest, bone, weight } of m!)
      for (let i = 0, k = 0; i < rest.length; i += 3, k += 4) {
        if (split && k % 16384 === 0) yield;
        const j = bone[k];
        if (!use[j]) continue;
        const x = rest[i],
          y = rest[i + 1],
          z = rest[i + 2];
        const id = Math.round(x / step) * 1048576 + Math.round(y / step) * 1024 + Math.round(z / step);
        if (seen.has(id)) continue;
        seen.add(id);
        const h = weight[k + 1] ? bone[k + 1] : j;
        out.push(
          j,
          x - bind[j][0],
          y - bind[j][1],
          z - bind[j][2],
          h,
          x - bind[h][0],
          y - bind[h][1],
          z - bind[h][2],
          weight[k + 1] / (weight[k] + weight[k + 1] || 1),
        );
      }
    return new Float32Array(out);
  }
  const points = {
    body: yield* sample(0.03),
    head: yield* sample(0.024, /^(head|neck|jaw)/),
    L: yield* sample(0.014, /^(hand|thumb|index|middle|little|weaponSocket).*L$/),
    R: yield* sample(0.014, /^(hand|thumb|index|middle|little|weaponSocket).*R$/),
  };
  const local = () => new Float64Array(4 * joints.length);
  const cloud = {
    ...points,
    before: local(),
    best: local(),
    inside: local(),
    outside: local(),
    left: new Float64Array(Math.max(points.L.length, points.head.length) / 3),
    right: new Float64Array(points.R.length / 3),
  };
  known.set(key, cloud);
  return cloud;
}

// Build each rotation once instead of twice per point.
let projected: Float64Array = new Float64Array(0);
let rows = new Float64Array(0);
export function project(data: Float32Array, at: ReturnType<typeof joints>, out: Float64Array = projected) {
  const r = rows.length >= at.turn.length * 12 ? rows : (rows = new Float64Array(at.turn.length * 12));
  for (let j = 0, k = 0; j < at.turn.length; j++, k += 12) {
    const q = at.turn[j],
      p = at.place[j],
      x = q[0],
      y = q[1],
      z = q[2],
      w = q[3];
    r[k] = 1 - 2 * (y * y + z * z);
    r[k + 1] = 2 * (x * y - z * w);
    r[k + 2] = 2 * (x * z + y * w);
    r[k + 3] = p[0];
    r[k + 4] = 2 * (x * y + z * w);
    r[k + 5] = 1 - 2 * (x * x + z * z);
    r[k + 6] = 2 * (y * z - x * w);
    r[k + 7] = p[1];
    r[k + 8] = 2 * (x * z - y * w);
    r[k + 9] = 2 * (y * z + x * w);
    r[k + 10] = 1 - 2 * (x * x + y * y);
    r[k + 11] = p[2];
  }
  if (out.length < data.length / 3) projected = out = new Float64Array(data.length / 3);
  for (let i = 0, k = 0; i < data.length; i += 9) {
    const j = data[i] * 12,
      w = data[i + 8],
      a = data[i + 1],
      b = data[i + 2],
      c = data[i + 3];
    let x = r[j] * a + r[j + 1] * b + r[j + 2] * c + r[j + 3];
    let y = r[j + 4] * a + r[j + 5] * b + r[j + 6] * c + r[j + 7];
    let z = r[j + 8] * a + r[j + 9] * b + r[j + 10] * c + r[j + 11];
    if (w) {
      const h = data[i + 4] * 12,
        u = data[i + 5],
        v = data[i + 6],
        t = data[i + 7];
      x += w * (r[h] * u + r[h + 1] * v + r[h + 2] * t + r[h + 3] - x);
      y += w * (r[h + 4] * u + r[h + 5] * v + r[h + 6] * t + r[h + 7] - y);
      z += w * (r[h + 8] * u + r[h + 9] * v + r[h + 10] * t + r[h + 11] - z);
    }
    out[k++] = x;
    out[k++] = y;
    out[k++] = z;
  }
  return out;
}
