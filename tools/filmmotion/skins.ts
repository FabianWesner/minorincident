// How far the skin of one figure is from another's, on the whole meshes, in node (attacks.ts, attacks.page.ts).
import type { Figure } from './core/figure';
import { load } from './load';
import type { Glb } from './measure';
import { shotOf, skinned } from './preview';

export type Mesh = { at: Float32Array; index: Uint32Array; from: Glb['meshes'][number] };
export const meshes = (f: Figure, who: string): Mesh[] => { const { glb } = load(who), shot = shotOf(f.skin, ''); return glb.meshes.map(m => ({ at: skinned(glb, m, shot), index: m.index, from: m })); };
/** The points of the skin that these joints carry. */
export function skinOf(all: Mesh[], glb: Glb, want: RegExp, every = 1) {
  const out: number[][] = [];
  for (const { at, from } of all) if (!/^(hair|lash|brow)/.test(from.material)) for (let i = 0; i < at.length / 3; i += every) {
    let most = 0;
    for (let k = 1; k < 4; k++) if (from.weight[i * 4 + k] > from.weight[i * 4 + most]) most = k;
    if (want.test(glb.joints[from.joint[i * 4 + most]])) out.push([at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]);
  }
  return out;
}
/** Whether her skin goes round a point: the solid angles of all her triangles (winding number), which open edges of cloth do not disturb. */
function inside(p: number[], hers: Mesh[]) {
  let all = 0;
  for (const { at, index, from } of hers) if (!/^(hair|lash|brow)/.test(from.material)) for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], ax = at[a] - p[0], ay = at[a + 1] - p[1], az = at[a + 2] - p[2], bx = at[b] - p[0], by = at[b + 1] - p[1], bz = at[b + 2] - p[2], cx = at[c] - p[0], cy = at[c + 1] - p[1], cz = at[c + 2] - p[2];
    const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz), lc = Math.hypot(cx, cy, cz);
    all += Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb);
  }
  return all / (2 * Math.PI) > 0.5;
}
/** Metres from the nearest of these points to the skin of a figure; below 0 as deep as the deepest is in it. */
export function gap(points: number[][], hers: Mesh[]) {
  if (!points.length) return 9;
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], near = 0.25, tri: number[][] = [];
  for (const p of points) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], p[k] - near)), (hi[k] = Math.max(hi[k], p[k] + near));
  for (const { at, index, from } of hers) if (!/^(hair|lash|brow)/.test(from.material)) for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    if ([0, 1, 2].every(k => Math.max(at[a + k], at[b + k], at[c + k]) > lo[k] && Math.min(at[a + k], at[b + k], at[c + k]) < hi[k])) tri.push([at[a], at[a + 1], at[a + 2], at[b], at[b + 1], at[b + 2], at[c], at[c + 1], at[c + 2]]);
  }
  if (!tri.length) return 9;
  const cell = 0.04, grid = new Map<number, number[][]>(), key = (x: number, y: number, z: number) => (Math.floor(x / cell) * 73856093) ^ (Math.floor(y / cell) * 19349663) ^ (Math.floor(z / cell) * 83492791);
  for (const t of tri) { const k = key((t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3); (grid.get(k) ?? grid.set(k, []).get(k)!).push(t); }
  const about = (p: number[], n: number) => { const out: number[][] = []; for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) out.push(...(grid.get(key(p[0] + x * cell, p[1] + y * cell, p[2] + z * cell)) ?? [])); return out; };
  let least = 9;
  const within: [number, number[]][] = [];
  for (const p of points) {
    let best = 9, square = 0, side = 1, of = about(p, 1);
    if (!of.length) of = least > 0.05 ? about(p, 5) : [];
    for (const t of of) {
      // To the middle, the corners and the foot on the plane: enough for triangles of a centimetre or two.
      const u = [t[3] - t[0], t[4] - t[1], t[5] - t[2]], v = [t[6] - t[0], t[7] - t[1], t[8] - t[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-10) continue;
      const h = ((p[0] - t[0]) * n[0] + (p[1] - t[1]) * n[1] + (p[2] - t[2]) * n[2]) / l, w = [p[0] - t[0] - (n[0] / l) * h, p[1] - t[1] - (n[1] / l) * h, p[2] - t[2] - (n[2] / l) * h];
      const uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], uv = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], wu = w[0] * u[0] + w[1] * u[1] + w[2] * u[2], wv = w[0] * v[0] + w[1] * v[1] + w[2] * v[2], det = uu * vv - uv * uv;
      let s = Math.max(0, (vv * wu - uv * wv) / det), r = Math.max(0, (uu * wv - uv * wu) / det);
      if (s + r > 1) { const q = s + r; s /= q; r /= q; }
      const d = Math.hypot(p[0] - t[0] - u[0] * s - v[0] * r, p[1] - t[1] - u[1] * s - v[1] * r, p[2] - t[2] - u[2] * s - v[2] * r);
      // On an edge the face that looks at it more squarely says on which side it is.
      if (d < best - 1e-5 || (d < best + 1e-5 && Math.abs(h) > square)) (best = d), (square = Math.abs(h)), (side = h < 0 ? -1 : 1);
    }
    if (best > 0.15) continue;
    // Pockets, straps and folds have two sides: whether a point is in her the whole of her says, below.
    if (side < 0) within.push([best, p]); else least = Math.min(least, best);
  }
  for (const [far, p] of within.sort((a, b) => b[0] - a[0])) if (inside(p, hers)) return -far; else least = Math.min(least, far);
  return least;
}
/** The skin of a hand, and of the face. */
export const handOf = (h: number) => new RegExp(`^(hand|thumb|index|middle|little|weaponSocket).*${'LR'[h]}$`), faceOf = /^(head|jaw|neck)/;
