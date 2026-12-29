// The mouth of a finished model, for the checks: how far each face shape lifts its corners, and how much of the teeth one sees.
import { readFileSync } from 'node:fs';
import { shapes } from './face';

type Part = { teeth: boolean; x: Float64Array; d: (Float64Array | undefined)[]; at: Float64Array };
/** Bytes of a component, and what 1 is when it is normalized. */
const kinds: Record<number, [number, number]> = { 5120: [1, 127], 5121: [1, 255], 5122: [2, 32767], 5123: [2, 65535], 5125: [4, 1], 5126: [4, 1] };
export function mouth(file: string) {
  const raw = readFileSync(file), n = raw.readUInt32LE(12), j = JSON.parse(raw.subarray(20, 20 + n).toString()), bin = raw.subarray(28 + n), parts: Part[] = [];
  const one = (type: number, at: number) => type === 5126 ? bin.readFloatLE(at) : type === 5125 ? bin.readUInt32LE(at) : type === 5123 ? bin.readUInt16LE(at) : type === 5122 ? bin.readInt16LE(at) : type === 5121 ? bin.readUInt8(at) : bin.readInt8(at);
  const read = (i: number, c: number) => {
    const a = j.accessors[i], t = a.componentType, [size, whole] = kinds[t], full = a.normalized ? whole : 1, out = new Float64Array(a.count * c), v = j.bufferViews[a.bufferView], z = a.sparse;
    if (v) for (let q = 0; q < a.count; q++) for (let k = 0; k < c; k++) out[q * c + k] = one(t, (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + q * (v.byteStride ?? c * size) + k * size) / full;
    if (z) for (let q = 0; q < z.count; q++) {
      const it = z.indices.componentType, at = one(it, (j.bufferViews[z.indices.bufferView].byteOffset ?? 0) + (z.indices.byteOffset ?? 0) + q * kinds[it][0]);
      for (let k = 0; k < c; k++) out[at * c + k] = one(t, (j.bufferViews[z.values.bufferView].byteOffset ?? 0) + (z.values.byteOffset ?? 0) + (q * c + k) * size) / full;
    }
    return out;
  };
  for (const m of j.meshes) for (const q of m.primitives) {
    const names: string[] = m.extras?.targetNames ?? [], of: string = j.materials[q.material].name;
    if (names.includes('smile') && /^(skin|teeth|hair_solid)/.test(of)) parts.push({ teeth: of.startsWith('teeth'), x: read(q.attributes.POSITION, 3), d: shapes.map(s => names.includes(s) ? read(q.targets[names.indexOf(s)].POSITION, 3) : undefined), at: read(q.indices, 1) });
  }
  // The corners: the places which `smile` lifts most, on both sides.
  const { x, d } = parts.reduce((a, b) => (b.x.length > a.x.length && !b.teeth ? b : a)), up = d[shapes.indexOf('smile')]!, all = Array.from({ length: x.length / 3 }, (_, i) => i);
  const ends = [1, -1].flatMap(s => all.filter(i => x[i * 3] * s > 0.004).sort((a, b) => up[b * 3 + 1] - up[a * 3 + 1]).slice(0, 14)), lift = d.map(s => (s ? ends.reduce((t, i) => t + s[i * 3 + 1], 0) / ends.length : 0));
  const T = parts.filter(p => p.teeth), mid = [0, 1, 2].map(k => T.reduce((t, p) => t + p.x.reduce((s, y, i) => (i % 3 === k ? s + y : s), 0), 0) / Math.max(1, T.reduce((t, p) => t + p.x.length / 3, 0)));
  let half = 0;
  for (const p of T) for (let i = 0; i < p.x.length; i += 3) half = Math.max(half, Math.abs(p.x[i] - mid[0]));
  /** Teeth in sight from straight ahead, mm2: [middle, both ends of the row]. */
  const seen = (w: ArrayLike<number>) => {
    const tri: { t: boolean; p: number[] }[] = [], out = [0, 0];
    for (const p of parts) {
      const X = p.x.slice();
      p.d.forEach((s, i) => { if (s && Math.abs(w[i]) > 1e-3) for (let k = 0; k < X.length; k++) X[k] += s[k] * w[i]; });
      for (let i = 0; i < p.at.length; i += 3) { const a = p.at[i] * 3; if (Math.abs(X[a] - mid[0]) < 0.09 && Math.abs(X[a + 1] - mid[1]) < 0.09 && X[a + 2] > mid[2] - 0.05) tri.push({ t: p.teeth, p: [0, 1, 2].flatMap(c => [0, 1, 2].map(k => X[p.at[i + c] * 3 + k])) }); }
    }
    const turn = (p: number[], a: number, b: number, x: number, y: number) => (p[a] - x) * (p[b + 1] - y) - (p[b] - x) * (p[a + 1] - y);
    for (const { t, p } of tri) {
      const area = turn(p, 3, 6, p[0], p[1]) / 2;
      if (!t || area <= 0) continue;
      const x = (p[0] + p[3] + p[6]) / 3, y = (p[1] + p[4] + p[7]) / 3, z = (p[2] + p[5] + p[8]) / 3 + 2e-4;
      const hidden = tri.some(({ p: q }) => {
        const a = turn(q, 3, 6, x, y), b = turn(q, 6, 0, x, y), c = turn(q, 0, 3, x, y), sum = a + b + c;
        return ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)) && Math.abs(sum) > 1e-14 && (a * q[2] + b * q[5] + c * q[8]) / sum > z;
      });
      if (!hidden) out[Math.abs(x - mid[0]) < 0.4 * half ? 0 : 1] += area * 1e6;
    }
    return out;
  };
  return { lift, seen: T.length ? seen : undefined };
}
