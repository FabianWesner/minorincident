// Counts cloth inside the legs, on the skinned triangles that are drawn, at every other tick and half way between two ticks.
//   node --import tsx tools/filmmotion/life/cloth.ts [zombie|alpha|a built recipe] [scene,scene ..] [FILE.glb]
// `inside`: cloth surface deeper than 3 mm in a leg, cm2, mean and worst; `share`: moments with more than 2 cm2.
// `bare`: seconds in which the hem has risen above half of its height below the belt while the figure is on its feet; `twitch`: fastest change of speed at rest.
import { readFileSync } from 'node:fs';
import { cases } from '../cases';
import { sheetOf, type Character } from '../cast';
import { Figure } from '../core/figure';
import { calm } from '../core/gait';
import { World } from '../core/world';
import { find } from '../recipes';
import { readGlb, skeletonOf } from '../measure';
import { Life } from './life';
import { scenes } from './scenes';

const dt = 1 / 60, all = { ...cases, ...scenes };
export const set = ['idle', 'walk', 'jog', 'run', 'life-run-stop', 'turn', 'life-turn', 'spin', 'backwards', 'strafe', 'stairs', 'kerb', 'crawl', 'shot-belly', 'life-gut', 'shot-leg', 'shot-shoulder', 'push-back', 'push-front', 'push-left', 'fall-back', 'fall-front', 'fall-left', 'fall-run', 'life-fall', 'die', 'die-front', 'blast', 'leg-off'];
export type Tri = { a: number; b: number; c: number };
/** Called with the points of every measured moment: tools that draw. */
export type Look = (scene: string, t: number, X: Float64Array, cloth: Tri[], leg: Tri[], hip: ArrayLike<number>, area: number) => void;
export function inspect(who: Character, file: string, names = set, tell = true, look?: Look) {
  const raw = readFileSync(file), json = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()), glb = readGlb(file), s = skeletonOf(glb, sheetOf(who).kg), spec = JSON.parse(json.scenes[0].extras.life);
  const ring = new Set<number>(spec.chains.filter((c: { follow?: unknown[] }) => (c.follow?.length ?? 0) > 1).flatMap((c: { joints: number[] }) => c.joints)), limb = glb.joints.map(n => /^(leg|knee|shin)[LR]$/.test(n));
  // One list of points; triangles that hang on the ring's joints are cloth, those on a leg are leg.
  const P: number[] = [], J: number[] = [], W: number[] = [], cloth: Tri[] = [], leg: Tri[] = [], seen = new Set<string>();
  for (const m of glb.meshes) {
    const off = P.length / 3; P.push(...m.position); J.push(...m.joint); W.push(...m.weight);
    const part = (i: number, f: (j: number) => boolean) => { let n = 0; for (let k = 0; k < 4; k++) if (f(m.joint[i * 4 + k])) n += m.weight[i * 4 + k]; return n; };
    for (let i = 0; i < m.index.length; i += 3) {
      const v = [m.index[i], m.index[i + 1], m.index[i + 2]], h = v.reduce((n, q) => n + part(q, j => ring.has(j)), 0) / 3, l = v.reduce((n, q) => n + part(q, j => limb[j]), 0) / 3, t = { a: v[0] + off, b: v[1] + off, c: v[2] + off };
      if (h > 0.5) cloth.push(t);
      else if (l > 0.6 && h < 0.02 && !/^cloth_edge/.test(m.material)) { leg.push(t); seen.add(m.material); }
    }
  }
  const segment = leg.map(t => { const j = glb.joints[J[t.a * 4 + [0, 1, 2, 3].reduce((a, k) => (W[t.a * 4 + k] > W[t.a * 4 + a] ? k : a), 0)]]; return (/R$/.test(j) ? 2 : 0) + (/^shin/.test(j) ? 1 : 0); });
  const n = P.length / 3, used = new Uint8Array(n);
  for (const t of [...cloth, ...leg]) used[t.a] = used[t.b] = used[t.c] = 1;
  const X = new Float64Array(n * 3), L = glb.joints.length, Q = new Float64Array(L * 4), A = new Float64Array(L * 3), out: Record<string, { mean: number; worst: number; share: number; when: number; bare: number; twitch: number }> = {};
  const hip = glb.joints.indexOf('hip'), rest = cloth.length ? Math.min(...cloth.map(t => P[t.a * 3 + 1])) : 0, belt = s.bind[hip][1];
  if (tell) console.warn(`${who}: ${cloth.length} cloth triangles, ${leg.length} on the legs (${[...seen].join(', ')}), hem at ${rest.toFixed(2)}`);
  for (const name of names) {
    const c = all[name];
    if (!c) { console.warn('no scene', name); continue; }
    const f = new Figure(s, sheetOf(who), c.world?.() ?? new World(), 1, calm()), l = new Life(f, who, spec), body = { was: f.skin.local.slice(), hip: [0, 0, 0], move: new Float64Array(L * 3), local: f.skin.local.slice() };
    const within = new Uint8Array(cloth.length); let pass = 0;
    let opened = 0, sum = 0, worst = 0, when = 0, many = 0, count = 0, bare = 0, twitch = 0; const speed = new Float64Array(n * 3), last = new Float64Array(n * 3); let had = 0;
    const pose = (local: ArrayLike<number>, at: number[], move: ArrayLike<number>) => {
      for (let j = 0; j < L; j++) {
        const p = s.parents[j], q = j * 4; let x = s.bind[j][0] - (p < 0 ? 0 : s.bind[p][0]) + move[j * 3], y = s.bind[j][1] - (p < 0 ? 0 : s.bind[p][1]) + move[j * 3 + 1], z = s.bind[j][2] - (p < 0 ? 0 : s.bind[p][2]) + move[j * 3 + 2];
        if (j === hip) [x, y, z] = at;
        const bx = local[q], by = local[q + 1], bz = local[q + 2], bw = local[q + 3];
        if (p < 0) { Q[q] = bx; Q[q + 1] = by; Q[q + 2] = bz; Q[q + 3] = bw; A[j * 3] = x; A[j * 3 + 1] = y; A[j * 3 + 2] = z; continue; }
        const a = p * 4, ax = Q[a], ay = Q[a + 1], az = Q[a + 2], aw = Q[a + 3], tx = 2 * (ay * z - az * y), ty = 2 * (az * x - ax * z), tz = 2 * (ax * y - ay * x);
        A[j * 3] = A[p * 3] + x + aw * tx + ay * tz - az * ty; A[j * 3 + 1] = A[p * 3 + 1] + y + aw * ty + az * tx - ax * tz; A[j * 3 + 2] = A[p * 3 + 2] + z + aw * tz + ax * ty - ay * tx;
        Q[q] = aw * bx + ax * bw + ay * bz - az * by; Q[q + 1] = aw * by - ax * bz + ay * bw + az * bx; Q[q + 2] = aw * bz + ax * by - ay * bx + az * bw; Q[q + 3] = aw * bw - ax * bx - ay * by - az * bz;
      }
      for (let i = 0; i < n; i++) {
        if (!used[i]) continue;
        let X0 = 0, Y0 = 0, Z0 = 0;
        for (let k = 0; k < 4; k++) {
          const w = W[i * 4 + k]; if (!w) continue;
          const j = J[i * 4 + k], q = j * 4, b = s.bind[j], x = P[i * 3] - b[0], y = P[i * 3 + 1] - b[1], z = P[i * 3 + 2] - b[2], ax = Q[q], ay = Q[q + 1], az = Q[q + 2], aw = Q[q + 3], tx = 2 * (ay * z - az * y), ty = 2 * (az * x - ax * z), tz = 2 * (ax * y - ay * x);
          X0 += w * (A[j * 3] + x + aw * tx + ay * tz - az * ty); Y0 += w * (A[j * 3 + 1] + y + aw * ty + az * tx - ax * tz); Z0 += w * (A[j * 3 + 2] + z + aw * tz + ax * ty - ay * tx);
        }
        X[i * 3] = X0; X[i * 3 + 1] = Y0; X[i * 3 + 2] = Z0;
      }
    };
    /** Cloth surface inside the legs, cm2. */
    const inside = (note = false) => {
      const alive = leg.filter(t => f.body.alive[s.carrier[J[t.a * 4]]]), whole = alive.length === leg.length ? leg : alive;
      const boxes = [0, 1, 2, 3].map(q => { const own = whole.filter((_, i) => segment[whole === leg ? i : leg.indexOf(whole[i])] === q), a = [9e9, 9e9, 9e9], z = [-9e9, -9e9, -9e9]; for (const t of own) for (const v of [t.a, t.b, t.c]) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], X[v * 3 + k]); z[k] = Math.max(z[k], X[v * 3 + k]); } return { a, z }; });
      let area = 0;
      for (let i = note ? 0 : pass++ % 2; i < cloth.length; i += note ? 1 : 2) {
        const t = cloth[i];
        if (!note && within[i]) continue;
        const p = [0, 1, 2].map(k => (X[t.a * 3 + k] + X[t.b * 3 + k] + X[t.c * 3 + k]) / 3);
        if (!boxes.some(b => p[0] > b.a[0] && p[0] < b.z[0] && p[1] > b.a[1] && p[1] < b.z[1] && p[2] > b.a[2] && p[2] < b.z[2])) continue;
        let angle = 0, near = 9e9, below = false;
        for (const u of whole) {
          const a = [0, 1, 2].map(k => X[u.a * 3 + k] - p[k]), b = [0, 1, 2].map(k => X[u.b * 3 + k] - p[k]), d = [0, 1, 2].map(k => X[u.c * 3 + k] - p[k]), la = Math.hypot(a[0], a[1], a[2]), lb = Math.hypot(b[0], b[1], b[2]), ld = Math.hypot(d[0], d[1], d[2]);
          angle += 2 * Math.atan2(a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0]), la * lb * ld + (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * ld + (b[0] * d[0] + b[1] * d[1] + b[2] * d[2]) * la + (a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) * lb);
          const mid = Math.hypot(a[0] + b[0] + d[0], a[1] + b[1] + d[1], a[2] + b[2] + d[2]) / 3;
          if (mid < near) below = a[1] + b[1] + d[1] < 0;
          near = Math.min(near, la, lb, ld, mid);
        }
        if (angle < 2 * Math.PI || near < 0.003) continue;
        // Between a leg that lies and the ground cloth is pressed flat; nobody sees it.
        if (below && f.mode !== 'up' && p[1] < 0.12) continue;
        if (note) { within[i] = 1; continue; }
        const e = [0, 1, 2].map(k => X[t.b * 3 + k] - X[t.a * 3 + k]), g = [0, 1, 2].map(k => X[t.c * 3 + k] - X[t.a * 3 + k]);
        area += 10000 * Math.hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]);
      }
      return area;
    };
    pose(Array.from({ length: L * 4 }, (_, i) => (i % 4 === 3 ? 1 : 0)), s.bind[hip], new Float64Array(L * 3)); inside(true);
    if (tell && name === names[0]) console.warn(`  left out, because they are inside a leg before anything moves: ${within.reduce((a, b) => a + b, 0)} triangles`);
    // Round the body in eight parts: how high the hem hangs in each before anything moves, and which points are on the net.
    const part = (i: number) => ((Math.round((Math.atan2(X[i * 3] - s.bind[hip][0], X[i * 3 + 2] - s.bind[hip][2]) / Math.PI) * 4) + 8) % 8), net = [...new Set(cloth.flatMap(t => [t.a, t.b, t.c]))], parts8 = [0, 1, 2, 3, 4, 5, 6, 7].map(q => net.filter(i => part(i) === q && X[i * 3 + 1] < s.bind[hip][1] - 0.6 * (s.bind[hip][1] - rest)));
    let k = 0;
    for (let t = 0; t < Math.min(c.seconds, 6); t = ++k * dt) {
      body.was.set(f.skin.local); const at = [...f.skin.hip], was = l.parts.move.slice();
      if (k) body.was.set(body.local);
      c.act(f, t, dt); f.tick(dt); l.tick(dt); body.local.set(f.skin.local);
      if (k < 6) continue;
      const measure = (when_: number) => { const a = inside(); sum += a; count++; if (a > 2) many++; if (a > worst) { worst = a; when = when_; } look?.(name, when_, X, cloth, leg, f.skin.hip, a); };
      if (k % 4 === 0) { pose(f.skin.local, [...f.skin.hip], l.parts.move); measure(t); }
      else if (k % 4 === 2) {
        // As the page draws half way: turns and hip between the two ticks.
        const half = body.was.slice();
        for (let j = 0; j < L; j++) { let d = 0; for (let q = 0; q < 4; q++) d += body.was[j * 4 + q] * body.local[j * 4 + q]; let len = 0; for (let q = 0; q < 4; q++) len += (half[j * 4 + q] = body.was[j * 4 + q] * (d < 0 ? -1 : 1) + body.local[j * 4 + q]) ** 2; for (let q = 0; q < 4; q++) half[j * 4 + q] /= Math.sqrt(len); }
        pose(half, at.map((v, q) => (v + f.skin.hip[q]) / 2), was.map((v, q) => (v + l.parts.move[q]) / 2)); measure(t - dt / 2);
      }
      if (cloth.length && k % 2 === 0) {
        if (k % 4 !== 0) pose(f.skin.local, [...f.skin.hip], l.parts.move);
        // A part is bare when its hem has risen above half of the way to the belt.
        const open = parts8.filter(p => p.length > 20 && f.skin.hip[1] - p.reduce((a, i) => a + X[i * 3 + 1], 0) / p.length < 0.35 * (belt - rest)).length;
        if (f.mode === 'up' && open) { bare += 2 * dt; if (open > opened) opened = open; }
        if (name === 'idle' && t > 1) { for (const q of net) for (let i = q * 3; i < q * 3 + 3; i++) { const v = (X[i] - last[i]) / (2 * dt); if (had > 1) twitch = Math.max(twitch, Math.abs(v - speed[i])); speed[i] = v; } had++; }
        last.set(X);
      }
    }
    out[name] = { mean: sum / count, worst, share: many / count, when, bare, twitch };
    if (tell) console.warn(`  ${name.padEnd(15)} inside ${(sum / count).toFixed(1).padStart(6)} worst ${worst.toFixed(0).padStart(4)} cm2 at ${when.toFixed(2)}  share ${((100 * many) / count).toFixed(0).padStart(3)} %  bare ${bare.toFixed(2)} s (${opened} of 8)${twitch ? `  twitch ${twitch.toFixed(3)} m/s` : ''}`);
  }
  return out;
}
if (process.argv[1]?.endsWith('cloth.ts')) {
  const [who = 'zombie', list, file] = process.argv.slice(2), known = find(who), r = Object.values(inspect(who as Character, file ?? (who === 'zombie' || who === 'alpha' ? `/Users/wesner/Workspace/mi-pixar/life/cloth/${who}.glb` : known.file), list && list !== 'all' ? list.split(',') : set));
  console.warn(`${who}: mean ${(r.reduce((n, x) => n + x.mean, 0) / r.length).toFixed(2)} cm2, worst ${Math.max(...r.map(x => x.worst)).toFixed(0)} cm2, moments over 2 cm2 ${((100 * r.reduce((n, x) => n + x.share, 0)) / r.length).toFixed(1)} %, bare ${r.reduce((n, x) => n + x.bare, 0).toFixed(2)} s`);
}
