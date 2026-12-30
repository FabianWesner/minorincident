// Does skin come through the cloth at the shoulders when the arms really move? On the finished file, in the figure's own motion.
//   node --import tsx tools/filmfig/kit/shoulder.ts FILE.glb .. [--scenes=claw,shove] [--pictures=DIR]     what is BAD gets a picture of its moment, in DIR or beside the file: red = what counts
// What no side sees while it stands in the rest pose is hidden. In motion ten sides look at it, from the height of the game's camera and lower:
// a hidden piece that shows as a narrow strip (under 18 mm on a child's size) between one and the same cloth has come through. Skin: BAD above `most`.
// Moods, a look down and a squat are in it: in "tired" the neckbands of kid and stout man came off their sweaters (mi-pixar/body/mustfail, must stay BAD). Skin that clothes cut off from the bare neck counts
// even if one could look down on it through a wide collar at rest, unless one saw it along the same line then; a cap's strap or an arm in front cuts nothing off.
// Not counted: skin that runs on without a jump on the body into a neck or arm that was bare all along: the neckline when the head moves, the arm seen
// through the mouth of its sleeve, also over the lining (a real gap is cut off from both by cloth, and a hand in front of it is far away on the body), and a tear that is meant, declared in figures/<name>.json: "bare": [["L", x, y, z, radius]], cm from that arm joint, and the large tears of an infected (tears.ts).
// --gap: test of the check itself. In motion a hole of 3 cm is cut into all cloth beside the collar; at least nine tenths of the skin seen through it must count, or the exit code is 1.
// Only what shows through the hole counts then, so an old fault nearby proves nothing.
// --gap=sleeve cuts it into the sleeve a hand's width above its mouth, or as far down as this check looks when the sleeve is long.
// --came=LIST.json (one file): writes the corners, at rest, of all skin of the trunk that counted, for skin_under.ts --came. It changes nothing in the judgement; judge the cured file with other scenes too.
// Cloth is told but not judged: an armpit that opens shows more of the same cloth, which is right; a sleeve and trunk of two colours need a look.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { cases } from '../../filmmotion/cases';
import { sheetOf } from '../../filmmotion/cast';
import { Figure } from '../../filmmotion/core/figure';
import { calm } from '../../filmmotion/core/gait';
import { qrot } from '../../filmmotion/core/math';
import { World } from '../../filmmotion/core/world';
import { persona, type Expression } from '../../filmmotion/life/face';
import { Posture } from '../../filmmotion/life/posture';
import { readGlb, skeletonOf } from '../../filmmotion/measure';
import { find } from '../../filmmotion/recipes';
import { tears } from './tears';

const most = 0.5; // cm2
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const arg = process.argv.slice(2), pick = arg.find(a => a.startsWith('--scenes='))?.slice(9).split(',') ?? ['idle', 'nod', 'reel', 'run', 'forehand', 'overhead', 'claw', 'shove', 'fall-back', 'die-back', 'die-front', 'crawl', 'mood-tired', 'mood-sad', 'mood-scared', 'mood-angry', 'mood-pain', 'mood-happy', 'mood-roar', 'down', 'crouch'], pictures = arg.find(a => a.startsWith('--pictures='))?.slice(11);
const cameTo = arg.find(a => a.startsWith('--came='))?.slice(7), came = new Map<string, V>();
if (cameTo && arg.filter(a => !a.startsWith('--')).length !== 1) throw Error('--came requires a single figure');
let bad = 0, cut: { at: V; way: V }[] = [], tried = 0;
const through = [0, 0]; // points of skin seen through the holes: counted, let off
const gap = arg.find(a => /^--gap(=sleeve)?$/.test(a)), sleeve = gap === '--gap=sleeve', place = sleeve ? 'in the sleeve' : 'beside the collar';
for (const file of arg.filter(a => !a.startsWith('--'))) {
  const who = file.split('/').pop()!.replace('.glb', ''); try { sheetOf(who); } catch { find(who); } const g = readGlb(file), P: V[] = [], T: [number, number, number][] = [], what: string[] = [], weld = new Map<string, number>(), W: [number, number][][] = [];
  for (const m of g.meshes) {
    if (/hair/.test(m.material)) continue;
    // eyes only stand in the way: without them one looks through the head
    const kind = /eye/.test(m.material) ? 'eye' : m.material.startsWith('skin') ? 'skin' : 'cloth', id: number[] = [];
    for (let i = 0; i < m.position.length / 3; i++) { const p = [0, 1, 2].map(k => m.position[i * 3 + k]) as V, key = kind + p.map(v => Math.round(v * 5e4)).join(); let q = weld.get(key); if (q === undefined) { weld.set(key, (q = P.length)); P.push(p); what.push(kind); const w: [number, number][] = []; let s = 0; for (let k = 0; k < 4; k++) s += m.weight[i * 4 + k]; for (let k = 0; k < 4; k++) if (m.weight[i * 4 + k] > 0) w.push([m.joint[i * 4 + k], m.weight[i * 4 + k] / s]); W.push(w); } id.push(q); }
    for (let i = 0; i < m.index.length; i += 3) { const t = [id[m.index[i]], id[m.index[i + 1]], id[m.index[i + 2]]] as [number, number, number]; if (new Set(t).size === 3) T.push(t); }
  }
  const up = P.map((_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (const [a, b, c] of T) { up[root(a)] = root(b); up[root(b)] = root(c); }
  const height = Math.max(...P.map(p => p[1])), s = skeletonOf(g, sheetOf(who).kg), px = .0015 * height / 1.4, comp = P.map((_, i) => root(i));
  // What is seen of the shoulder from 10 sides, from the height of the game's camera and lower: nobody looks up into a sleeve: number of the triangle for every point of a grid.
  const views: V[] = [], low: V[] = [], ring = (L: V[], n: number, e: number) => { for (let a = 0; a < n; a++) { const w = (a * 2 * Math.PI) / n + e; L.push([Math.sin(w) * Math.cos(e), Math.sin(e), Math.cos(w) * Math.cos(e)]); } }; ring(views, 5, .3); ring(views, 5, .85); low.push(...views); ring(low, 8, 0); ring(low, 8, .5); ring(low, 6, 1.2);
  const N = Math.round(.30 * height / px), depth = new Float32Array(N * N), seen = new Int32Array(N * N), at2 = new Float32Array(N * N), at3 = new Float32Array(N * N), thru = new Float32Array(N * N);
  const rest = (i: number): V => { const [a, b, c] = T[seen[i]], u = at2[i], v = at3[i]; return [0, 1, 2].map(e => P[a][e] * (1 - u - v) + P[b][e] * u + P[c][e] * v) as V; };
  const hole = (p: V) => cut.some(h => { const w = sub(p, h.at), a = dot(w, h.way); return a > -.02 * height && a < .1 * height && Math.hypot(...w.map((v, e) => v - a * h.way[e])) < .0107 * height; });
  const draw = (Q: V[], L: number[], o: V, d: V) => {
    const n = Math.hypot(d[2], d[0]), u: V = [d[2] / n, 0, -d[0] / n], v = cross(d, u); depth.fill(-1e9); thru.fill(-1e9); seen.fill(-1);
    for (const k of L) {
      const q = T[k].map(i => { const w = sub(Q[i], o); return [dot(w, u) / px + N / 2, dot(w, v) / px + N / 2, dot(w, d)]; }), D = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (Math.abs(D) < 1e-9 || (D < 0 && what[T[k][0]] === 'skin') || q.every(w => w[0] < 0) || q.every(w => w[0] > N) || q.every(w => w[1] < 0) || q.every(w => w[1] > N)) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(q[0][1], q[1][1], q[2][1]))); y <= Math.min(N - 1, Math.max(q[0][1], q[1][1], q[2][1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(q[0][0], q[1][0], q[2][0]))); x <= Math.min(N - 1, Math.max(q[0][0], q[1][0], q[2][0])); x++) {
        const b = ((x - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (y - q[0][1])) / D, c = ((q[1][0] - q[0][0]) * (y - q[0][1]) - (x - q[0][0]) * (q[1][1] - q[0][1])) / D; if (b < 0 || c < 0 || b + c > 1) continue;
        const z = q[0][2] * (1 - b - c) + q[1][2] * b + q[2][2] * c; if (z <= depth[y * N + x]) continue;
        if (cut.length && what[T[k][0]] === 'cloth' && hole([0, 1, 2].map(e => P[T[k][0]][e] * (1 - b - c) + P[T[k][1]][e] * b + P[T[k][2]][e] * c) as V)) { thru[y * N + x] = Math.max(thru[y * N + x], z); continue; }
        depth[y * N + x] = z; seen[y * N + x] = k; at2[y * N + x] = b; at3[y * N + x] = c;
      }
    }
  };
  const plan = new URL(`../figures/${who}.json`, import.meta.url), recipe = existsSync(plan) ? JSON.parse(readFileSync(plan, 'utf8')) : {}, bare = (recipe.bare ?? []) as [string, number, number, number, number][];
  const holes = bare.map(([S, x, y, z, r]) => ({ at: (g.bind[g.joints.indexOf('arm' + S)] as V).map((v, i) => v + [x, y, z][i] / 100) as V, r: r / 100 }));
  if (bare.length) console.log(`${who}: ${bare.length} tear(s) left out as declared: ${bare.map(b => b.join(' ')).join('; ')} cm`);
  // how far covered skin beside a bare neck may show as its neckline, share of the height: an open shirt collar needs more, declared as "neckline" by its body (kit/bodies.json)
  const table = <T>(f: string): T => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')) as T, wears = (n: string): string => { const r = table<{ body?: { base?: string }; from?: string }>(`../figures/${n}.json`); return r.body?.base ?? (r.from ? wears(r.from) : ''); };
  const bodies = table<Record<string, { neckline?: number; from?: string } | undefined>>('./bodies.json'), open_ = (b = ''): number | undefined => bodies[b] && (bodies[b].neckline ?? open_(bodies[b].from)), deep = recipe.neckline ?? (existsSync(plan) ? open_(wears(who)) : undefined);
  const neckline = +(deep ?? .012); if (deep) console.log(`${who}: open collar, neckline ${(neckline * height * 100).toFixed(1)} cm deep as declared`);
  const meant = tears(file, arg); if (meant.told) console.log(`${who}: ${meant.told}`);
  const torn = T.map(t => holes.some(h => t.every(i => Math.hypot(...sub(P[i], h.at)) < h.r)));
  // Covered at rest: straight out from the body there is cloth within 4 cm (on a child's size). One may still look down on such skin through a wide collar.
  const grid = new Map<string, number[]>(), G = .02 * height, reach = .028 * height, cellOf = (p: V) => p.map(v => Math.floor(v / G)).join();
  T.forEach((t, k) => { if (what[t[0]] !== 'cloth') return; const a = [0, 1, 2].map(e => Math.floor(Math.min(...t.map(i => P[i][e])) / G)), b = [0, 1, 2].map(e => Math.floor(Math.max(...t.map(i => P[i][e])) / G)); for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) { const c = [x, y, z].join(), l = grid.get(c); if (l) l.push(k); else grid.set(c, [k]); } });
  /** Does a line from a point of the resting figure meet cloth, all of it or only that of the arms? */
  const meets = (o: V, d: V, reach: number, sleeves: boolean) => {
    const tried = new Set<number>();
    for (let r = 0; r <= reach; r += G / 3) for (const m of grid.get(cellOf(o.map((v, e) => v + d[e] * r) as V)) ?? []) {
      if (tried.has(m) || (sleeves && !arm[m])) continue; tried.add(m); const [p, q, w] = T[m].map(i => P[i]), e1 = sub(q, p), e2 = sub(w, p), h = cross(d, e2), det = dot(e1, h); if (Math.abs(det) < 1e-12) continue;
      const f = sub(o, p), u = dot(f, h) / det, g2 = cross(f, e1), v = dot(d, g2) / det, far = dot(e2, g2) / det; if (u >= 0 && v >= 0 && u + v <= 1 && far > 0 && far < reach) return true;
    }
    return false;
  };
  const clad = new Map<number, boolean>(), covered = (k: number) => {
    let is = clad.get(k); if (is !== undefined) return is;
    const [a, b, c] = T[k].map(i => P[i]), n = cross(sub(b, a), sub(c, a)), l = Math.hypot(...n);
    clad.set(k, (is = meets([0, 1, 2].map(e => (a[e] + b[e] + c[e]) / 3) as V, n.map(v => v / l) as V, reach, false))); return is;
  };
  const mid = T.map(t => [0, 1, 2].map(k => (P[t[0]][k] + P[t[1]][k] + P[t[2]][k]) / 3) as V);
  // a head hides more of the neck below it than a cuff hides of its arm
  const arm = T.map(t => /^(arm|fore|hand)/.test(g.joints[W[t[0]].reduce((a, b) => (b[1] > a[1] ? b : a))[0]]));
  // cloth that goes with the head (1) or with an arm (2)
  const worn = T.map(t => { const n = g.joints[W[t[0]].reduce((a, b) => (b[1] > a[1] ? b : a))[0]]; return /^(head|jaw)/.test(n) ? 1 : /^(arm|fore|hand)/.test(n) ? 2 : 0; });
  const own = T.map(t => what[t[0]] === 'skin' && t.every(i => W[i].reduce((s, [b, w]) => s + (/^(neck|head|jaw|arm|elbow|fore|wrist|hand)/.test(g.joints[b]) ? w : 0), 0) > .5));
  cut = [];
  const worst: Record<string, { cm2: number; when: string; at: V; pic?: Int32Array; red?: Set<number>; many: number }> = {};
  const sides = ['L', 'R'].map(S => {
    const j = g.joints.indexOf('arm' + S), o = g.bind[j] as V, list = T.map((_, k) => k), open = new Set<number>();
    const free = new Map<string, V[]>(); // points of skin that were bare all along, in cells
    for (const d of low) { draw(P, list, o, d); for (let i = 0; i < N * N; i++) if (seen[i] >= 0) { open.add(seen[i]); if (what[T[seen[i]][0]] === 'skin' && !arm[seen[i]]) { const p = rest(i), key = p.map(v => Math.floor(v / neckline / height)).join(), l = free.get(key); if (!l) free.set(key, [p]); else if (l.length < 60) l.push(p); } } }
    const close = new Set(list.filter(k => T[k].every(i => Math.hypot(...sub(P[i], o)) < .125 * height))); 
    // the neckline: covered skin that lies close to skin of neck or chest that was bare all along; what lies further out is a gap, even if the collar is torn open up to it
    const rim = (p: V) => { const c = p.map(v => Math.floor(v / neckline / height)); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let e = -1; e < 2; e++) for (const q of free.get([c[0] + a, c[1] + b, c[2] + e].join()) ?? []) if (Math.hypot(...sub(p, q)) < neckline * height) return true; return false; };
    // the bone of the sleeve's lowest edge
    let low2 = j, down = 0; T.forEach((t, k) => { if (!arm[k] || what[t[0]] !== 'cloth' || Math.sign(mid[k][0]) !== Math.sign(o[0])) return; const l = Math.hypot(...sub(mid[k], o)); if (l > down) { down = l; low2 = W[t[0]].reduce((a, b) => (b[1] > a[1] ? b : a))[0]; } });
    return { S, j, list, open, close, rim, mouth: low2 };
  });
  // from the covered skin nearest to a point 6 cm in from the arm joint towards the neck, 7 cm up, 2 cm forward (on a man of 1.55 m), outwards
  if (gap) cut = sides.flatMap(({ S, open, close, rim }) => {
    const J = (n: string) => g.bind[g.joints.indexOf(n + S)] as V, j = J('arm'); let best: number | undefined;
    if (sleeve) {
      // the way down the arm: shoulder, elbow, wrist
      const e = J('foreArm'), h = J('hand'), a1 = Math.hypot(...sub(e, j)), down = (p: V) => { const s = dot(sub(p, j), sub(e, j)) / a1; return s < a1 ? s : a1 + dot(sub(p, e), sub(h, e)) / Math.hypot(...sub(h, e)); };
      const bare = [...T.keys()].filter(k => arm[k] && open.has(k) && what[T[k][0]] === 'skin' && Math.sign(mid[k][0]) === Math.sign(j[0])).map(k => down(mid[k])).sort((a, b) => a - b), mouth = bare[Math.floor(bare.length * .02)] ?? 1, at = Math.min(mouth - .052 * height, .1 * height);
      const out = (k: number) => { const [a, b, c] = T[k], n = cross(sub(P[b], P[a]), sub(P[c], P[a])); return (n[0] * Math.sign(j[0]) + n[1]) / Math.hypot(...n); };
      best = at < .02 * height ? undefined : [...close].filter(k => arm[k] && what[T[k][0]] === 'skin' && !open.has(k) && out(k) > .7 && Math.abs(down(mid[k]) - at) < .03 * height).sort((a, b) => Math.abs(down(mid[a]) - at) - Math.abs(down(mid[b]) - at))[0];
      console.log(`${who} ${S}: mouth of the sleeve ${(mouth * 100).toFixed(0)} cm from the shoulder` + (best === undefined ? ', no covered skin a hand above it, nothing to test' : `, hole at ${(down(mid[best]) * 100).toFixed(0)} cm`)); if (best === undefined) return [];
    } else {
      const to = [-6, 7, 2].map((v, i) => j[i] + (i ? 1 : Math.sign(j[0])) * v / 100 * height / 1.55) as V, far = (k: number) => Math.hypot(...sub(mid[k], to));
      best = [...close].filter(k => what[T[k][0]] === 'skin' && !open.has(k) && !rim(mid[k]) && T[k].every(i => !rim(P[i]))).sort((a, b) => far(a) - far(b))[0]; if (best === undefined || far(best) > .08 * height) { console.log(`${who} ${S}: no covered skin beside the collar, nothing to test`); return []; }
    }
    const [a, b, c] = T[best], n = cross(sub(P[b], P[a]), sub(P[c], P[a])), l = Math.hypot(...n); tried++; return [{ at: mid[best], way: n.map(v => v / l) as V }];
  });
  // looks down before its own toes; the same in a squat with a bent back, which nobody does in the game yet, but clothes have to bear it
  const bent: Record<string, object> = { down: {}, crouch: { crouch: .45, hunch: .55 } };
  for (const name of pick) {
    // an expression moves back, neck, shoulders and arms on top of the gait: "tired" lets the shoulders hang
    const mood = name.startsWith('mood-') ? (name.slice(5) as Expression) : undefined;
    const c = (mood || bent[name] ? { act: () => {}, seconds: 2.5 } : (cases as Record<string, { act: (f: unknown, t: number, dt: number) => void; seconds?: number; world?: () => World }>)[name]) as { act: (f: unknown, t: number, dt: number) => void; seconds?: number; world?: () => World } | undefined; if (!c) throw new Error('no scene ' + name);
    const sheet = { ...sheetOf(who), ...bent[name] }, f = new Figure(s, sheet, c.world?.() ?? new World(), 1, calm()), life = mood && new Posture(f), bow = mood ? persona(sheet.persona ?? who, sheet.undead, sheet.heavy).bow : 1, end = Math.min(c.seconds ?? 4, 5); let t = 0; if (bent[name]) f.intent.look = [0, 0, .3 * height];
    for (let k = 0; t < end; k++, t += 1 / 60) {
      c.act(f, t, 1 / 60); f.tick(1 / 60); life?.tick(1 / 60, mood, 1, 0, 0, 0, 0, !!sheet.undead, bow); if (k % 24) continue;
      for (const { S, j, list, open, close, rim, mouth } of sides) {
        const Q: V[] = []; for (const k of list) for (const i of T[k]) Q[i] ??= (() => { const p: V = [0, 0, 0]; for (const [b, w] of W[i]) { const v = qrot([0, 0, 0], f.skin.world[b], sub(P[i], s.bind[b] as V)); for (let q = 0; q < 3; q++) p[q] += w * (v[q] + f.skin.place[b][q]); } return p; })();
        const o = f.skin.place[j] as V, now: Record<string, [number, number, Int32Array, Set<number>]> = {};
        for (const d of views) {
          draw(Q, list, o, d); const here: Record<string, [number, number, Set<number>]> = {}, far = Math.round(.018 * height / 1.4 / px);
          // Did one see this skin at rest already along the same line, turned back with its bone? Then nothing has opened: the tip of an open V, cut off from the neck only by the chin (office-woman). Where a neckband came off its sweater the cloth lay in this line (trial-kid, tired).
          const always = (i: number) => {
            const k = seen[i], b = W[T[k][0]].reduce((a, b) => (b[1] > a[1] ? b : a))[0], w = f.skin.world[b], back: [number, number, number, number] = [-w[0], -w[1], -w[2], w[3]];
            return !meets(rest(i), qrot([0, 0, 0], back, d) as V, .25 * height, false);
          };
          const line = new Uint8Array(N * N), todo: number[] = [], skin = (i: number) => seen[i] >= 0 && what[T[seen[i]][0]] === 'skin', lining = (i: number) => seen[i] >= 0 && what[T[seen[i]][0]] === 'cloth' && !open.has(seen[i]); // the inside of a sleeve, seen through its mouth
          for (let i = 0; i < N * N; i++) if (skin(i) && own[seen[i]] && open.has(seen[i])) { line[i] = arm[seen[i]] ? 1 : 2; todo.push(i); }
          // An arm is in front of the neck when it stands well before it, or when its piece of sleeve belongs far away from there: a cuff that touches the throat is only 5 to 14 mm before it (depot-clerk, overhead).
          // A cap's strap or an arm held in front of the neck cuts nothing off: only clothes on the body do. `from` is the skin last left on the way across: nearest first, or a strap is entered at the ear and left at the throat.
          const from = new Int32Array(N * N).fill(-1), over = (q: number, i: number) => { const m = seen[q]; return m >= 0 && what[T[m][0]] === 'cloth' && (worn[m] === 1 || (worn[m] === 2 && (depth[q] - depth[i] > .03 * height || Math.hypot(...sub(rest(q), rest(i))) > .08 * height))); };
          for (let next = 0; next < todo.length; next++) {
            const i = todo[next], x = i % N, last = from[i] >= 0 ? from[i] : i;
            for (const q of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) {
              if (q < 0 || q >= N * N || line[q]) continue;
              if (skin(q) ? (line[i] === 1 ? Math.hypot(...sub(rest(q), rest(last))) < .07 * height : Math.hypot(...sub(mid[seen[q]], mid[seen[last]])) < .16 * height) : line[i] === 1 && lining(q) && Math.hypot(...sub(rest(q), rest(last))) < .07 * height) { line[q] = skin(q) && arm[seen[q]] && open.has(seen[q]) ? 1 : line[i]; todo.push(q); }
              else if (line[i] === 2 && over(q, last)) { line[q] = 2; from[q] = last; todo.push(q); }
            }
          }
          for (let y = far; y < N - far; y++) for (let x = far; x < N - far; x++) {
            const k = seen[y * N + x]; if (k < 0 || what[T[k][0]] === 'eye' || !close.has(k) || torn[k] || (what[T[k][0]] === 'skin' && meant.inside(rest(y * N + x))) || (cut.length && thru[y * N + x] <= depth[y * N + x])) continue;
            // cloth cuts it off from every bare neck and arm: then covered skin counts even if one could look down on it through a wide collar at rest, and the two sides may be two pieces, band and sweater
            const apart = what[T[k][0]] === 'skin' && !line[y * N + x]; if (open.has(k) && !(apart && covered(k) && !always(y * N + x))) continue;
            const off = line[y * N + x] === 1 || (line[y * N + x] === 2 && rim(rest(y * N + x))) || (() => {
              // Skin of the arm: the line of sight, turned back to rest with its bone. Meets it the sleeve there, then one looks through a hole; does it go out freely, through the sleeve's mouth.
              if (!arm[k] || what[T[k][0]] !== 'skin') return false;
              // The same with the bone that carries the mouth: past a bent elbow one looks at the upper arm from there.
              const at = [0, 1, 2].map(e => Q[T[k][0]][e] * (1 - at2[y * N + x] - at3[y * N + x]) + Q[T[k][1]][e] * at2[y * N + x] + Q[T[k][2]][e] * at3[y * N + x]) as V;
              return [W[T[k][0]].reduce((a, b) => (b[1] > a[1] ? b : a))[0], mouth].some(b => { const w = f.skin.world[b], back: [number, number, number, number] = [-w[0], -w[1], -w[2], w[3]], o = qrot([0, 0, 0], back, sub(at, f.skin.place[b] as V)) as V; return !meets(o.map((v, e) => v + (s.bind[b] as V)[e]) as V, qrot([0, 0, 0], back, d) as V, .25 * height, true); });
            })(); if (off && !cut.length) continue;
            const me = comp[T[k][0]], other = (dx: number, dy: number) => { for (let r = 1; r <= far; r++) { const m = seen[(y + dy * r) * N + x + dx * r]; if (m < 0) return -1; const c = comp[T[m][0]]; if (c !== me) return what[T[m][0]] === 'cloth' ? c : -1; } return -1; };
            // a narrow strip of what was hidden, with one and the same cloth on both sides
            const a = other(1, 0), b = other(-1, 0), c = other(0, 1), e = other(0, -1); if (!((a >= 0 && (a === b || (apart && b >= 0))) || (c >= 0 && (c === e || (apart && e >= 0))))) continue;
            if (cut.length && what[T[k][0]] === 'skin') { through[+off]++; if (off) continue; }
            const h = (here[what[T[k][0]]] ??= [0, k, new Set()]); h[0]++; h[2].add(y * N + x);
            if (cameTo && what[T[k][0]] === 'skin' && !arm[k]) for (const i of T[k]) came.set(P[i].join(), P[i]);
          }
          for (const [kind, [n, k, red]] of Object.entries(here)) if (n > (now[kind]?.[0] ?? 0)) now[kind] = [n, k, seen.slice(), red];
        }
        for (const [kind, [n, k, pic, red]] of Object.entries(now)) { const e = (worst[S + ' ' + kind] ??= { cm2: 0, when: '', at: [0, 0, 0], many: 0 }), cm2 = n * px * px * 1e4; if (cm2 > .1) e.many++; if (cm2 > e.cm2) { e.cm2 = cm2; e.when = `${name} ${t.toFixed(1)} s`; e.at = sub(P[T[k][0]], g.bind[j] as V); e.pic = pic; e.red = red; } }
      }
    }
  }
  for (const [k, e] of Object.entries(worst)) {
    if (e.cm2 < 0.1) continue;
    const [S, kind] = k.split(' '), hard = kind === 'skin' && e.cm2 > most; bad += +hard;
    console.log(`${hard ? 'BAD  ' : ''}${who} shoulder ${S}: ${kind === 'skin' ? 'skin comes through the cloth' : 'cloth from below shows (look, if its colour differs)'}, ${e.cm2.toFixed(1)} cm2 in ${e.when}, at ${e.many} moments; ${e.at.map(v => (v * 100).toFixed(0)).join(' ')} cm from the joint`);
    if ((!pictures && !hard) || !e.pic) continue;
    const b = Buffer.alloc(N * N * 3);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const m = e.pic[(N - 1 - y) * N + x], q = (y * N + x) * 3; if (m < 0) continue;
      const c = comp[T[m][0]] % 97;
      (e.red!.has((N - 1 - y) * N + x) ? [255, 0, 0] : what[T[m][0]] === 'skin' ? [225, 170, 140] : [60 + c, 110 + ((c * 7) % 80), 150]).forEach((v, i) => (b[q + i] = v));
    }
    const to = `${pictures ?? file.replace(/[^/]*$/, '.')}/shoulder-${S}-${kind}.jpg`; spawnSync('magick', ['ppm:-', '-filter', 'point', '-resize', '300%', to], { input: Buffer.concat([Buffer.from(`P6 ${N} ${N} 255\n`), b]) });
    console.log(`  its picture (red = what counts): ${to}`);
  }
}
if (cameTo) {
  writeFileSync(cameTo, JSON.stringify([...came.values()]));
  console.log(`${came.size} corners of skin that came out, in ${cameTo}`);
}
if (gap && !tried) { console.log('not tested: no covered skin ' + place); process.exit(2); }
if (gap) {
  const all = through[0] + through[1], share = through[0] / Math.max(all, 1); console.log(`${(share * 100).toFixed(0)} % of the skin seen through the holes counts (${all} points), ${bad} of ${tried} holes above the limit ${place}`);
  // in a wide sleeve the arm lies deep and a hole shows little of it: then it is the share that proves it
  if (all < 200) { console.log('not tested: too little skin to see through the holes, take more scenes'); process.exit(2); }
  const good = share > .9; console.log(good ? 'the exceptions let no gap off' : 'the exceptions LET A GAP OFF'); process.exit(good ? 0 : 1);
}
console.log(bad ? `${bad} BAD at the shoulders` : 'shoulders good');
process.exit(bad ? 1 : 0);
