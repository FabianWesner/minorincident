import { readFileSync, writeFileSync } from 'node:fs';
import type { load, V } from './pose';
// Hidden cloth that came out in motion takes the weights of the triangle that covers it: under.ts --hold
export function hold(file: string, out: string, { P, W, T, root }: ReturnType<typeof load>, came: Set<number>, above: ([number, number, number] | undefined)[], reach: number) {
  const change = new Map<string, [number, number][]>(), key = (p: V) => p.map(v => Math.round(v * 5e4)).join(); let whole = 0;
  P.forEach((p, i) => {
    if (!above[i]) return; let far = came.has(i) ? 0 : reach; if (far) for (const q of came) if (root(q) === root(i)) far = Math.min(far, Math.hypot(P[q][0] - p[0], P[q][1] - p[1], P[q][2] - p[2]));
    const s = 1 - far / reach; if (s <= 0) return; if (s === 1) whole++; const [k, u, v] = above[i]!, sum = new Map<number, number>(), add = (w: [number, number][], f: number) => w.forEach(([b, x]) => sum.set(b, (sum.get(b) ?? 0) + x * f));
    add(W[i], 1 - s); add(W[T[k][0]], s * (1 - u - v)); add(W[T[k][1]], s * u); add(W[T[k][2]], s * v);
    const four = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = four.reduce((a, b) => a + b[1], 0); change.set(key(p), four.map(([b, x]) => [b, x / all]));
  });
  const raw = Buffer.from(readFileSync(file)), n = raw.readUInt32LE(12), j = JSON.parse(raw.subarray(20, 20 + n).toString()), size: Record<number, number> = { 5121: 1, 5123: 2, 5126: 4 };
  const field = (i: number) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], b = size[a.componentType], wide = v.byteStride ?? b * (a.type === 'VEC3' ? 3 : 4), from = 28 + n + (v.byteOffset ?? 0) + (a.byteOffset ?? 0); if (!b || a.sparse) throw Error('accessor of an unknown kind');
    const full = b === 1 ? 255 : 65535, at = (r: number, c: number) => from + r * wide + c * b;
    return { n: a.count as number, full: b === 4 ? 0 : full, get: (r: number, c: number) => (b === 4 ? raw.readFloatLE(at(r, c)) : raw.readUIntLE(at(r, c), b)), set: (r: number, c: number, x: number) => void (b === 4 ? raw.writeFloatLE(x, at(r, c)) : raw.writeUIntLE(x, at(r, c), b)) };
  };
  for (const m of j.meshes) for (const p of m.primitives) {
    if (/skin|hair|eye|teeth/.test(j.materials[p.material].name) || p.attributes.JOINTS_0 === undefined) continue;
    const pos = field(p.attributes.POSITION), jo = field(p.attributes.JOINTS_0), we = field(p.attributes.WEIGHTS_0);
    for (let i = 0; i < pos.n; i++) {
      const w = change.get(key([pos.get(i, 0), pos.get(i, 1), pos.get(i, 2)])); if (!w) continue; const x = [0, 1, 2, 3].map(k => w[k]?.[1] ?? 0), whole = we.full ? x.map(v => Math.round(v * we.full)) : x; if (we.full) whole[0] += we.full - whole.reduce((a, b) => a + b, 0);
      for (let k = 0; k < 4; k++) { jo.set(i, k, w[k]?.[0] ?? 0); we.set(i, k, whole[k]); }
    }
  }
  writeFileSync(out, raw); return `${whole} points came out and move with the cloth above them now, ${change.size - whole} beside them partly: ${out}`;
}
