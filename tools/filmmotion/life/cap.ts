// Does hair come through a cap or helmet? node --import tsx tools/filmmotion/life/cap.ts who file.glb [who file.glb ...]
// Every tick: how many locks have an edge that leaves the cap through its outside, seen from the head. Wanted: none, standing or moving.
import { readFileSync } from 'node:fs';
import { sheetOf, type Character } from '../cast';
import { Figure } from '../core/figure';
import { calm } from '../core/gait';
import { qrot } from '../core/math';
import { Puppet } from '../core/puppet';
import { World } from '../core/world';
import { readGlb, skeletonOf } from '../measure';
import { find } from '../recipes';
import { Life } from './life';
import type { Spec } from './secondary';

const dt = 1 / 60, cell = 0.02;
const scenes: [string, number, (p: Puppet) => void][] = [
  ['walk', 200, p => (p.goal = { x: 0, z: 30, run: false })], ['run', 160, p => (p.goal = { x: 0, z: 30, run: true })], ['turn', 120, p => (p.goal = { x: 0, z: -3, run: false })],
  ['shove', 90, p => p.shove(1, 0, 1.4)], ['fall back', 280, p => p.shove(0, -1, 2.4)], ['fall front', 280, p => p.shove(0, 1, 2.4)], ['fall side', 280, p => p.shove(1, 0, 2.6)],
];
let bad = 0;
const check = (ok: boolean, text: string) => { if (!ok) bad++; console.warn((ok ? 'ok   ' : 'FAIL ') + text); };

/** Vertices that sit in the same place are one; pieces are what hangs together. */
function pieces(P: ArrayLike<number>, index: ArrayLike<number>) {
  const id = new Map<string, number>(), up: number[] = [], root = (a: number): number => (up[a] === a ? a : (up[a] = root(up[a])));
  const spot = Array.from({ length: P.length / 3 }, (_, i) => { const k = [0, 1, 2].map(a => P[i * 3 + a].toFixed(4)).join(); let q = id.get(k); if (q === undefined) id.set(k, (q = up.push(up.length) - 1)); return q; });
  for (let i = 0; i < index.length; i += 3) { const a = root(spot[index[i]]); up[root(spot[index[i + 1]])] = a; up[root(spot[index[i + 2]])] = a; }
  return spot.map(root);
}

for (let n = 2; n + 1 < process.argv.length; n += 2) {
  const who = process.argv[n] as Character, file = process.argv[n + 1], name = `${who} ${file.split('/').pop()}`;
  try { sheetOf(who); } catch { find(who); }
  const raw = readFileSync(file), extras = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()).scenes[0].extras?.life, spec: Spec | undefined = typeof extras === 'string' ? JSON.parse(extras) : extras;
  const g = readGlb(file), s = skeletonOf(g, sheetOf(who).kg), H = s.joints.indexOf('head'), at = g.bind[H], onHead = (m: (typeof g.meshes)[number], i: number) => [0, 1, 2, 3].reduce((w, k) => w + (m.joint[i * 4 + k] === H ? m.weight[i * 4 + k] : 0), 0);
  // The skull: how wide the skin of the head is and where its middle lies.
  let wide = 0, top = -9;
  for (const m of g.meshes) if (/^skin/.test(m.material)) for (let i = 0; i < m.position.length / 3; i++) if (onHead(m, i) > 0.9) { wide = Math.max(wide, Math.abs(m.position[i * 3])); top = Math.max(top, m.position[i * 3 + 1]); }
  const eyes = at[1] + (top - at[1]) * 0.45, middle = [0, eyes, at[2]];
  // Headgear: firm pieces on the head, wide as half a skull or more, all of them above the eyes. Of these the outside.
  const shell: number[][] = [], grid = new Map<string, number[]>();
  for (const m of g.meshes) {
    if (/^(skin|hair|eye|teeth)/.test(m.material)) continue;
    const P = m.position, part = pieces(P, m.index), box = new Map<number, { n: number; on: number; lo: number; x0: number; x1: number }>();
    part.forEach((c, i) => { const b = box.get(c) ?? { n: 0, on: 0, lo: 9, x0: 9, x1: -9 }; box.set(c, b); b.n++; b.on += onHead(m, i); b.lo = Math.min(b.lo, P[i * 3 + 1]); b.x0 = Math.min(b.x0, P[i * 3]); b.x1 = Math.max(b.x1, P[i * 3]); });
    for (let i = 0; i < m.index.length; i += 3) {
      const b = box.get(part[m.index[i]])!;
      if (b.on / b.n < 0.9 || b.lo < eyes || b.x1 - b.x0 < wide) continue;
      const t = [0, 1, 2].flatMap(k => [0, 1, 2].map(a => P[m.index[i + k] * 3 + a])), u = [0, 1, 2].map(a => t[3 + a] - t[a]), v = [0, 1, 2].map(a => t[6 + a] - t[a]), c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...c) || 1;
      // Not the lining and not the underside of a peak: there hair may touch.
      if (c[1] / l < -0.2 || c.reduce((q, x, a) => q + x * ((t[a] + t[3 + a] + t[6 + a]) / 3 - middle[a]), 0) <= 0) continue;
      const me = shell.push([...t, ...c]) - 1, lo = [0, 1, 2].map(a => Math.floor(Math.min(t[a], t[3 + a], t[6 + a]) / cell)), hi = [0, 1, 2].map(a => Math.floor(Math.max(t[a], t[3 + a], t[6 + a]) / cell));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = `${x},${y},${z}`; (grid.get(k) ?? (grid.set(k, []), grid.get(k)!)).push(me); }
    }
  }
  if (!shell.length) { console.warn(`     ${name} wears nothing on the head`); continue; }
  // The hair: its points with their joints, its edges, and which lock each belongs to.
  const swings = new Set((spec?.chains ?? []).filter(c => c.parent === H || /^(hair|pony|lock|mop|curls)/.test(c.look)).flatMap(c => c.joints));
  const points: { p: number[]; by: [number, number][]; loose: boolean }[] = [], edges: [number, number, number][] = [];
  let locks = 0;
  for (const m of g.meshes) if (/^hair/.test(m.material)) {
    const from = points.length, part = pieces(m.position, m.index), seen = new Set<string>();
    for (let i = 0; i < m.position.length / 3; i++) { const by = [0, 1, 2, 3].map(k => [m.joint[i * 4 + k], m.weight[i * 4 + k]] as [number, number]).filter(q => q[1] > 0); points.push({ p: [0, 1, 2].map(a => m.position[i * 3 + a]), by, loose: by.some(q => swings.has(q[0])) }); }
    for (let i = 0; i < m.index.length; i += 3) for (let k = 0; k < 3; k++) { const a = m.index[i + k], b = m.index[i + ((k + 1) % 3)], key = a < b ? `${a},${b}` : `${b},${a}`; if (!seen.has(key)) { seen.add(key); edges.push([from + a, from + b, locks + part[a]]); } }
    locks += m.position.length / 3;
  }
  const moving = edges.filter(([a, b]) => points[a].loose || points[b].loose);
  // The lower rim all around, by direction. There hair comes out from under the cap and may lie on its edge; on the peak and further up it may not.
  const turns = 24, sector = (x: number, z: number) => Math.floor(((Math.atan2(x, z) / Math.PI + 1) / 2) * turns) % turns, low = new Array<number>(turns).fill(9);
  for (const t of shell) for (let k = 0; k < 9; k += 3) if (Math.hypot(t[k], t[k + 2] - at[2]) > wide * 0.5) { const i = sector(t[k], t[k + 2] - at[2]); low[i] = Math.min(low[i], t[k + 1]); }
  const rim = (q: number[], up: number) => !(up > 0.5 && q[2] - at[2] > wide * 0.6) && q[1] < low[sector(q[0], q[2] - at[2])] + 0.04;
  /** Still under some other part of the cap, seen outwards from the middle of the skull. */
  const under = (b: number[]) => {
    const d = b.map((x, a) => x - middle[a]);
    return shell.some(t => {
      const along = d[0] * t[9] + d[1] * t[10] + d[2] * t[11], f = ((t[0] - b[0]) * t[9] + (t[1] - b[1]) * t[10] + (t[2] - b[2]) * t[11]) / (along || 1e-12);
      return f > 0 && f < 1 && hits(t, b.map((x, a) => x + d[a] * f));
    });
  };
  const hits = (t: number[], q: number[]) => {
    for (let e = 0; e < 9; e += 3) { const o = (e + 3) % 9, d = [0, 1, 2].map(k => t[o + k] - t[e + k]), w = [0, 1, 2].map(k => q[k] - t[e + k]); if ((d[1] * w[2] - d[2] * w[1]) * t[9] + (d[2] * w[0] - d[0] * w[2]) * t[10] + (d[0] * w[1] - d[1] * w[0]) * t[11] < 0) return false; }
    return true;
  };
  /** Goes from a to b out through the outside? */
  const leaves = (a: number[], b: number[]) => {
    const lo = [0, 1, 2].map(k => Math.floor(Math.min(a[k], b[k]) / cell)), hi = [0, 1, 2].map(k => Math.floor(Math.max(a[k], b[k]) / cell));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (const i of grid.get(`${x},${y},${z}`) ?? []) {
      const t = shell[i], n0 = (a[0] - t[0]) * t[9] + (a[1] - t[1]) * t[10] + (a[2] - t[2]) * t[11], n1 = (b[0] - t[0]) * t[9] + (b[1] - t[1]) * t[10] + (b[2] - t[2]) * t[11];
      if (n0 > 0 || n1 <= 0) continue;
      const f = n0 / (n0 - n1), q = [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * f);
      const size = Math.hypot(t[9], t[10], t[11]);
      if (n1 / size > 0.002 && hits(t, q) && !rim(q, t[10] / size) && !under(b)) return true;
    }
    return false;
  };
  const through = (list: typeof edges, now: number[][]) => { const out = new Map<number, number[]>(); for (const [a, b, lock] of list) if (!out.has(lock) && (leaves(now[a], now[b]) || leaves(now[b], now[a]))) out.set(lock, now[b]); return out; };
  const say = (q?: number[]) => (q ? `, at ${q.map((x, a) => (100 * (x - at[a])).toFixed(0)).join('/')} cm from the head joint` : '');
  const still = through(edges, points.map(q => q.p)), first = [...still.values()][0];
  check(still.size === 0, `${name} standing: ${still.size} locks through the cap${say(first)}`);
  if (!moving.length || !spec) { console.warn(`     ${name}: no hair that swings, nothing more to test`); continue; }
  for (const [scene, ticks, act] of scenes) {
    let most = 0, when = 0, sum = 0, spot: number[] | undefined;
    const all = new Set<number>();
    for (const seed of [1, 2]) {
      const f = new Figure(s, sheetOf(who), new World(), seed, calm()), p = new Puppet(f), life: Life = new Life(f, who, spec), { world, place } = f.skin, now = points.map(q => q.p);
      for (let k = 0; k < 36; k++) { p.tick(dt); life.tick(dt); }
      act(p);
      for (let k = 0; k < ticks; k++) {
        p.tick(dt); life.tick(dt);
        const Q = world[H], back = [-Q[0], -Q[1], -Q[2], Q[3]];
        points.forEach(({ p, by, loose }, i) => {
          if (!loose) return;
          const o = [0, 0, 0];
          for (const [j, w] of by) { const v = qrot([0, 0, 0], world[j], p.map((x, a) => x - g.bind[j][a])) as number[]; for (let a = 0; a < 3; a++) o[a] += w * (v[a] + place[j][a]); }
          now[i] = (qrot([0, 0, 0], back, o.map((x, a) => x - place[H][a])) as number[]).map((x, a) => x + at[a]);
        });
        const out = through(moving, now);
        sum += out.size; out.forEach((_, lock) => all.add(lock));
        if (out.size > most) { most = out.size; when = k * dt; spot = [...out.values()][0]; }
      }
    }
    check(most === 0, `${name} ${scene}: at most ${most} locks through the cap in one tick${most ? ` (${when.toFixed(2)} s${say(spot)})` : ''}, ${(sum / ticks / 2).toFixed(2)} on average, ${all.size} different ones`);
  }
}
console.warn(bad ? `${bad} FAILED` : 'all well');
process.exitCode = bad ? 1 : 0;
