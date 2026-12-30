// Does one piece of cloth poke through its neighbour, and does skin show between two pieces while the figure just stands? On the finished file.
// Not counted: skin that another view shows joined to the bare face or neck, or to a bare elbow, knee or ring of a limb, without a jump, the far half of an open V for example.
// --gap: test of that exception. A hole of 2 cm is cut into the cloth 3 cm beside the neckline, with skin below it; it must be found, or the exit code is 1.
//   node --import tsx tools/filmfig/kit/layers.ts FILE.glb .. [--gap] [--scenes=claw,shove] [--pictures=DIR]     (at rest unless scenes are named; in motion only the poking is looked for, and it tells of every armpit)
// Poking: two layers of cloth lie closer than 12 mm (on a child's size). Within 30 mm around a point one of them is on top almost everywhere; where the
// other one is on top instead, it has come through: told with its largest patch, not judged, since between two pieces of one colour nobody sees it. Skin between: skin at rest with cloth all around it, however large, unless the figure's file names it as a tear (tears.ts).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cases } from '../../filmmotion/cases';
import { sheetOf } from '../../filmmotion/cast';
import { Figure } from '../../filmmotion/core/figure';
import { calm } from '../../filmmotion/core/gait';
import { qrot } from '../../filmmotion/core/math';
import { World } from '../../filmmotion/core/world';
import { readGlb, skeletonOf } from '../../filmmotion/measure';
import { find } from '../../filmmotion/recipes';
import { tears } from './tears';
import { throat } from './throat';

const most = 0.5; // cm2 of skin
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const arg = process.argv.slice(2), pick = arg.find(a => a.startsWith('--scenes='))?.slice(9).split(',').filter(Boolean) ?? [], pictures = arg.find(a => a.startsWith('--pictures='))?.slice(11);
let bad = 0; const gap = arg.includes('--gap'); let missed = 0;
for (const file of arg.filter(a => !a.startsWith('--'))) {
  const who = file.split('/').pop()!.replace('.glb', ''); try { sheetOf(who); } catch { find(who); }
  const g = readGlb(file), P: V[] = [], T: V[] = [], cloth: boolean[] = [], hair: boolean[] = [], weld = new Map<string, number>(), W: [number, number][][] = [];
  for (const m of g.meshes) {
    if (/eye/.test(m.material)) continue;
    const tuft = /hair/.test(m.material), kind = !tuft && !m.material.startsWith('skin'), id: number[] = [];
    for (let i = 0; i < m.position.length / 3; i++) {
      const p = [0, 1, 2].map(k => m.position[i * 3 + k]) as V, key = tuft + ' ' + kind + p.map(v => Math.round(v * 5e4)).join(); let q = weld.get(key);
      if (q === undefined) { weld.set(key, (q = P.length)); P.push(p); cloth.push(kind); hair.push(tuft); const w: [number, number][] = []; let s = 0; for (let k = 0; k < 4; k++) s += m.weight[i * 4 + k]; for (let k = 0; k < 4; k++) if (m.weight[i * 4 + k] > 0) w.push([m.joint[i * 4 + k], m.weight[i * 4 + k] / s]); W.push(w); }
      id.push(q);
    }
    for (let i = 0; i < m.index.length; i += 3) { const t = [id[m.index[i]], id[m.index[i + 1]], id[m.index[i + 2]]] as V; if (new Set(t).size === 3) T.push(t); }
  }
  const up = P.map((_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (const [a, b, c] of T) { up[root(a)] = root(b); up[root(b)] = root(c); }
  const height = Math.max(...P.map(p => p[1])), s = skeletonOf(g, sheetOf(who).kg), unit = height / 1.4, px = .0015 * unit, comp = P.map((_, i) => root(i)), N = Math.round(.5 * height / px);
  const area = new Map<number, number>(); for (const t of T) { const [a, b, c] = t.map(i => P[i]); area.set(comp[t[0]], (area.get(comp[t[0]]) ?? 0) + Math.hypot(...cross(sub(b, a), sub(c, a))) * 5e3); } // cm2 of every piece
  const thread = T.map(t => cloth[t[0]] && area.get(comp[t[0]])! < 4 * unit * unit); // the threads of a torn edge are not drawn: below a hem the skin is open then, in a hole it has cloth all around it
  const recipeFile = new URL(`../figures/${who}.json`, import.meta.url), bare = (existsSync(recipeFile) ? (JSON.parse(readFileSync(recipeFile, 'utf8')).bare ?? []) : []) as [string, number, number, number, number][];
  const holes = bare.map(([S, x, y, z, r]) => ({ at: (g.bind[g.joints.indexOf('arm' + S)] as V).map((v, i) => v + [x, y, z][i] / 100) as V, r: r / 100 }));
  const meant = tears(file, arg); if (meant.told) console.log(`${who}: ${meant.told}`); // the large tears of an infected
  const views: V[] = []; for (const [n, e] of [[8, .15], [8, .75]]) for (let a = 0; a < n; a++) { const w = (a + .5 * +(e > .5)) * 2 * Math.PI / n; views.push([Math.sin(w) * Math.cos(e), Math.sin(e), Math.cos(w) * Math.cos(e)]); }
  // bare skin, in cells of 3 mm: what some view shows joined to the face or neck
  const joined = new Set<string>(), ux = new Float32Array(N * N), vx = new Float32Array(N * N), key3 = (p: V) => p.map(v => Math.floor(v / .003 / unit)), rest = (i: number) => { const [a, b, c] = T[k1[i]], u = ux[i], w = vx[i]; return [0, 1, 2].map(e => P[a][e] * (1 - u - w) + P[b][e] * u + P[c][e] * w) as V; };
  const isJoined = (p: V) => { const c = key3(p); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let e = -1; e < 2; e++) if (joined.has([c[0] + a, c[1] + b, c[2] + e].join())) return true; return false; };
  const face = T.map(t => !cloth[t[0]] && !hair[t[0]] && t.every(i => W[i].reduce((q, [b, w]) => q + (/^(head|jaw)/.test(g.joints[b]) ? w : 0), 0) > .5));
  // and an elbow or knee with no cloth round it: that limb is bare on purpose, also between a sleeve and a sweatband
  // trousers beside a hanging arm are no sleeve: on an arm counts only the cloth that moves with it
  const own = W.map(w => w.reduce((q, [b, x]) => q + (/^(arm|elbow|fore|wrist|hand)/.test(g.joints[b]) ? x : 0), 0) > .5), worn = (n: string, i: number) => cloth[i] && (own[i] || !n.startsWith('fore'));
  for (const n of ['foreArmL', 'foreArmR', 'shinL', 'shinR']) {
    const o = g.bind[g.joints.indexOf(n)] as V | undefined, near = (i: number) => Math.hypot(...sub(P[i], o!)) < .07 * unit; if (!o || P.some((_, i) => worn(n, i) && near(i))) continue;
    T.forEach((t, k) => { if (!cloth[t[0]] && !hair[t[0]] && t.every(near)) face[k] = true; });
  }
  // the same for a forearm or shin with a ring of at least 2 cm without any cloth, all the way round, between a sleeve and a glove: a hole in the cloth has cloth on the other side of the limb
  for (const [n, m] of [['foreArmL', 'handL'], ['foreArmR', 'handR'], ['shinL', 'footL'], ['shinR', 'footR']]) {
    const o = g.bind[g.joints.indexOf(n)] as V | undefined, e = g.bind[g.joints.indexOf(m)] as V | undefined; if (!o || !e) continue; const way = sub(e, o), long = Math.hypot(...way), step = .005 * unit, count = Math.floor(long / step), dressed = new Uint8Array(count);
    const on = (i: number) => { const w = sub(P[i], o), a = dot(w, way) / long; return Math.hypot(...w.map((v, k) => v - a * way[k] / long)) < .09 * unit ? a / step : NaN; }, span = (t: V) => { const l = t.map(on); return [Math.min(...l), Math.max(...l)]; };
    for (const t of T) if (worn(n, t[0])) { const [a, b] = span(t); for (let k = Math.max(0, Math.floor(a)); k <= Math.min(count - 1, b); k++) dressed[k] = 1; }
    for (let a = 0, b = 0; a < count; a = b + 1) { b = a; while (b < count && !dressed[b]) b++; if (b - a >= 4) T.forEach((t, k) => { if (!cloth[t[0]] && !hair[t[0]]) { const [u, v] = span(t); if (u >= a && v <= b) face[k] = true; } }); }
  }
  let cut: { at: V; way: V } | undefined;
  // and the open throat, with the chin out of the way: the tip of a V
  const goes = (i: number) => W[i].reduce((q, [b, w]) => q + (/^(head|jaw)/.test(g.joints[b]) ? w : 0), 0), inCut = (p: V) => { const w = sub(p, cut!.at), a = dot(w, cut!.way); return a > -.02 * unit && a < .1 * unit && Math.hypot(...w.map((v, e) => v - a * cut!.way[e])) < .01 * unit; };
  let open: (at: V) => boolean = () => false; const opened = () => { open = throat(P, T, T.map((t, k) => (hair[t[0]] || thread[k] ? 'other' : cloth[t[0]] ? 'cloth' : 'skin')), goes, g.bind[g.joints.indexOf('neck')] as V, height, cut && inCut); };
  // the two nearest layers of different pieces for every point of the picture
  const z1 = new Float32Array(N * N), z2 = new Float32Array(N * N), k1 = new Int32Array(N * N), k2 = new Int32Array(N * N);
  const draw = (Q: V[], o: V, d: V) => {
    const n = Math.hypot(d[2], d[0]), u: V = [d[2] / n, 0, -d[0] / n], v = cross(d, u); z1.fill(-1e9); z2.fill(-1e9); k1.fill(-1); k2.fill(-1);
    for (let k = 0; k < T.length; k++) {
      if (thread[k]) continue;
      const q = T[k].map(i => { const w = sub(Q[i], o); return [dot(w, u) / px + N / 2, dot(w, v) / px + N / 2, dot(w, d)]; }), D = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (D < 1e-9 && (!(cloth[T[k][0]] || hair[T[k][0]]) || Math.abs(D) < 1e-9)) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(q[0][0], q[1][0], q[2][0]))), x1 = Math.min(N - 1, Math.max(q[0][0], q[1][0], q[2][0])), y0 = Math.max(0, Math.ceil(Math.min(q[0][1], q[1][1], q[2][1]))), y1 = Math.min(N - 1, Math.max(q[0][1], q[1][1], q[2][1]));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const b = ((x - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (y - q[0][1])) / D, c = ((q[1][0] - q[0][0]) * (y - q[0][1]) - (x - q[0][0]) * (q[1][1] - q[0][1])) / D; if (b < 0 || c < 0 || b + c > 1) continue;
        if (cut && cloth[T[k][0]]) { const w = sub([0, 1, 2].map(e => P[T[k][0]][e] * (1 - b - c) + P[T[k][1]][e] * b + P[T[k][2]][e] * c) as V, cut.at), a = dot(w, cut.way); if (a > -.02 * unit && a < .1 * unit && Math.hypot(...w.map((v, e) => v - a * cut!.way[e])) < .01 * unit) continue; }
        const z = q[0][2] * (1 - b - c) + q[1][2] * b + q[2][2] * c, i = y * N + x, me = comp[T[k][0]];
        if (z > z1[i]) { if (k1[i] < 0 || comp[T[k1[i]][0]] !== me) { z2[i] = z1[i]; k2[i] = k1[i]; } z1[i] = z; k1[i] = k; ux[i] = b; vx[i] = c; }
        else if (z > z2[i] && comp[T[k1[i]][0]] !== me) { z2[i] = z; k2[i] = k; }
      }
    }
  };
  const R = Math.round(.03 * unit / px), worst = { cloth: { cm2: 0, when: '', at: [0, 0, 0] as V, many: 0, pic: undefined as Uint8Array | undefined }, skin: { cm2: 0, when: '', at: [0, 0, 0] as V, many: 0, pic: undefined as Uint8Array | undefined } };
  const isSkin = (i: number) => k1[i] >= 0 && !cloth[T[k1[i]][0]] && !hair[T[k1[i]][0]];
  const join = (where: string) => {
    for (const d of views) {
      draw(P, centre(P, where), d); const on = new Uint8Array(N * N), l: number[] = []; for (let i = 0; i < N * N; i++) if (isSkin(i) && face[k1[i]]) { on[i] = 1; l.push(i); }
      while (l.length) { const i = l.pop()!, x = i % N; joined.add(key3(rest(i)).join()); for (const q of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (q >= 0 && q < N * N && !on[q] && isSkin(q) && Math.abs(z1[q] - z1[i]) < .006 * unit) { on[q] = 1; l.push(q); } }
    }
  };
  const look = (Q: V[], where: string, name: string, still: boolean) => {
    const o = centre(Q, where);
    for (const d of views) {
      draw(Q, o, d);
      // which piece is on top around here: sums over a square, per pair of pieces
      const pairs = new Map<string, number[]>(), mark = new Uint8Array(N * N);
      for (let i = 0; i < N * N; i++) { const a = k1[i], b = k2[i]; if (a < 0 || b < 0 || z1[i] - z2[i] > .012 * unit) continue; const p = comp[T[a][0]], q = comp[T[b][0]]; if (!cloth[T[a][0]] || !cloth[T[b][0]]) continue; const key = p < q ? p + ' ' + q : q + ' ' + p; let l = pairs.get(key); if (!l) pairs.set(key, (l = [])); l.push(p < q ? i : -i - 1); }
      for (const l of pairs.values()) {
        if (l.length < 40) continue;
        const A = new Int32Array((N + 1) * (N + 1)), B = new Int32Array((N + 1) * (N + 1)); for (const e of l) { const i = e < 0 ? -e - 1 : e, x = i % N, y = (i - x) / N; (e < 0 ? B : A)[(y + 1) * (N + 1) + x + 1]++; }
        for (const S of [A, B]) for (let y = 1; y <= N; y++) for (let x = 1; x <= N; x++) S[y * (N + 1) + x] += S[(y - 1) * (N + 1) + x] + S[y * (N + 1) + x - 1] - S[(y - 1) * (N + 1) + x - 1];
        const box = (S: Int32Array, x: number, y: number) => { const a = Math.max(0, x - R), b = Math.min(N, x + R + 1), c = Math.max(0, y - R), e = Math.min(N, y + R + 1); return S[e * (N + 1) + b] - S[c * (N + 1) + b] - S[e * (N + 1) + a] + S[c * (N + 1) + a]; };
        for (const e of l) { const i = e < 0 ? -e - 1 : e, x = i % N, y = (i - x) / N, a = box(A, x, y), b = box(B, x, y), mine = e < 0 ? b : a, its = e < 0 ? a : b; if (its > 60 && mine < .35 * (mine + its)) mark[i] = 1; }
      }
      // only what is at least 6 mm wide: a seam that runs a hair over its neighbour is no fault
      const wide = new Uint8Array(N * N); for (let y = 0; y < N - 4; y++) for (let x = 0; x < N - 4; x++) { let all = 1; for (let a = 0; a < 4 && all; a++) for (let b = 0; b < 4; b++) if (!mark[(y + a) * N + x + b]) { all = 0; break; } if (all) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) wide[(y + a) * N + x + b] = 1; }
      islands(wide, 'cloth', name);
      if (still) { // skin with cloth all around it
        const skin = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) if (k1[i] >= 0 && !cloth[T[k1[i]][0]] && !hair[T[k1[i]][0]] && !isJoined(rest(i)) && !open(rest(i)) && !meant.inside(rest(i)) && !holes.some(h => Math.hypot(...sub(P[T[k1[i]][0]], h.at)) < h.r)) skin[i] = 1;
        islands(skin, 'skin', name);
      }
    }
  };
  const islands = (m: Uint8Array, kind: 'cloth' | 'skin', name: string, largest = 1e9) => {
    const seen = new Uint8Array(N * N); let sum = 0, at = -1; const all: number[] = [];
    for (let i = 0; i < N * N; i++) {
      if (!m[i] || seen[i]) continue; const l = [i]; seen[i] = 1; let edge = false, rim = 0, sewn = 0;
      for (let e = 0; e < l.length; e++) { const p = l[e], x = p % N, y = (p - x) / N; if (kind === 'skin' && Math.min(x, y, N - 1 - x, N - 1 - y) < 8) edge = true; /* a hand cut off by the picture looks like skin inside its cuff */ if (!x || !y || x === N - 1 || y === N - 1) { edge = true; continue; } for (const q of [p - 1, p + 1, p - N, p + N]) { if (m[q] && !seen[q]) { seen[q] = 1; l.push(q); } if (kind === 'skin' && !m[q]) { if (k1[q] < 0) edge = true; else { rim++; sewn += +cloth[T[k1[q]][0]]; } } } }
      const cm2 = l.length * px * px * 1e4 / unit / unit; if (kind === 'skin' && (edge || sewn < .8 * rim)) continue; if (cm2 < .06 || cm2 > largest) continue; if (kind === 'skin') sum += cm2; else if (cm2 > sum) { sum = cm2; at = i; } if (at < 0) at = i; all.push(...l);
    }
    const w = worst[kind]; if (sum > .2) w.many++; if (sum > w.cm2) { w.cm2 = sum; w.when = name; w.at = P[T[k1[at]][0]]; if (pictures) { const b = new Uint8Array(N * N * 3), on = new Set(all); for (let i = 0; i < N * N; i++) { const k = k1[i]; if (k < 0) continue; const c = comp[T[k][0]] % 97, j = (N - 1 - Math.floor(i / N)) * N + i % N; b.set(on.has(i) ? [255, 0, 0] : hair[T[k][0]] ? [70, 45, 30] : cloth[T[k][0]] ? [60 + c, 110 + ((c * 7) % 80), 150] : [225, 170, 140], j * 3); } w.pic = b; } }
  };
  let place: V[] = g.bind as V[]; const centre = (_: V[], n: string) => place[g.joints.indexOf(n)];
  for (const n of ['armL', 'armR', 'head']) join(n);
  if (gap) { // the cloth nearest to 3 cm beside the neckline, on the chest. The finished file has no skin below it any more (skin_under.ts), so a patch of skin is laid 4 mm below the hole
    const neck = g.bind[g.joints.indexOf('neck')] as V, edge = [...joined].map(k => k.split(',').map(v => (+v + .5) * .003 * unit) as V).filter(p => p[1] < neck[1] + .06 * unit && p[1] > neck[1] - .2 * unit && Math.hypot(p[0] - neck[0], p[2] - neck[2]) < .1 * unit && p[2] > neck[2]); let best = -1, off = 1e9;
    draw(P, centre(P, 'neck'), views[0]);
    for (let i = 0; i < N * N; i += 3) {
      const k = k1[i]; if (k < 0 || !cloth[T[k][0]] || thread[k]) continue;
      const [a, b, c] = T[k].map(i => P[i]), n = cross(sub(b, a), sub(c, a)), m = rest(i); if (n[2] / Math.hypot(...n) < .5 || m[1] > neck[1]) continue;
      let near = 1e9; for (const p of edge) near = Math.min(near, Math.hypot(...sub(p, m))); if (Math.abs(near - .03 * unit) < off) { off = Math.abs(near - .03 * unit); best = i; }
    }
    if (best < 0 || off > .01 * unit) { console.log(`${who}: no cloth beside the neckline, not tested`); process.exit(2); }
    const k = k1[best], [a, b, c] = T[k].map(i => P[i]), n = cross(sub(b, a), sub(c, a)), l = Math.hypot(...n), way = n.map(v => v / l) as V, at = rest(best).map((v, e) => v - .004 * unit * way[e]) as V; cut = { at, way }; console.log(`${who}: hole at ${at.map(v => (v * 100).toFixed(0)).join(' ')} cm`);
    const x = cross([0, 1, 0], way).map((v, _, q) => v / Math.hypot(...q)) as V, y = cross(way, x), o = P.length; for (let e = 0; e < 13; e++) { const w = e * Math.PI / 6, r = e < 12 ? .013 * unit : 0; P.push(at.map((v, i) => v + r * (Math.cos(w) * x[i] + Math.sin(w) * y[i])) as V); cloth.push(false); hair.push(false); own.push(false); W.push(W[T[k][0]]); comp.push(o); }
    for (let e = 0; e < 12; e++) {
      T.push([o + 12, o + e, o + (e + 1) % 12]);
      thread.push(false);
      face.push(false);
    }
    // the joined skin is found again with the hole in place: it must not join the hole
    joined.clear(); for (const n of ['armL', 'armR', 'head']) join(n);
  }
  opened(); for (const n of ['armL', 'armR', 'head']) look(P, n, 'rest', true);
  for (const name of pick) {
    const c = (cases as Record<string, { act: (f: unknown, t: number, dt: number) => void; seconds?: number; world?: () => World }>)[name]; if (!c) throw new Error('no scene ' + name);
    const f = new Figure(s, sheetOf(who), c.world?.() ?? new World(), 1, calm()), end = Math.min(c.seconds ?? 4, 5); let t = 0;
    for (let k = 0; t < end; k++, t += 1 / 60) {
      c.act(f, t, 1 / 60); f.tick(1 / 60); if (k % 48) continue;
      const Q = P.map((q, i) => { const p: V = [0, 0, 0]; for (const [b, w] of W[i]) { const v = qrot([0, 0, 0], f.skin.world[b], sub(q, s.bind[b] as V)); for (let e = 0; e < 3; e++) p[e] += w * (v[e] + f.skin.place[b][e]); } return p; });
      place = f.skin.place as V[]; for (const n of ['armL', 'armR']) look(Q, n, `${name} ${t.toFixed(1)} s`, false);
    }
  }
  if (gap && worst.skin.cm2 <= most) { missed++; console.log(`${who}: the hole was NOT found, ${worst.skin.cm2.toFixed(1)} cm2`); }
  for (const kind of ['cloth', 'skin'] as const) {
    const w = worst[kind], hard = kind === 'skin' && w.cm2 > most; bad += +hard; if (w.cm2 < (kind === 'cloth' ? 1 : .1)) continue;
    console.log(`${hard ? 'BAD  ' : ''}${who}: ${kind === 'cloth' ? 'one cloth pokes through its neighbour (look)' : 'skin shows between two pieces of cloth at rest'}, ${w.cm2.toFixed(1)} cm2 in ${w.when}, ${w.many} views; at ${w.at.map(v => (v * 100).toFixed(0)).join(' ')} cm`);
    if (pictures && w.pic) writeFileSync(`${pictures}/${who}-layers-${kind}.ppm`, Buffer.concat([Buffer.from(`P6 ${N} ${N} 255\n`), w.pic]));
  }
}
if (gap) { console.log(missed ? 'the exception LETS A HOLE OFF' : 'the hole is found'); process.exit(missed ? 1 : 0); }
console.log(bad ? `${bad} BAD layers` : 'layers good');
process.exit(bad ? 1 : 0);
