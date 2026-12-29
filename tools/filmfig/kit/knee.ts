// Does skin show through long trousers at a bent knee? A ring of it stays inside there, for the stump of a cut leg (knee_ring.py). Told in the build, no stop. On the finished file, thinned as the street draws it.
//   nice -n 19 node --import tsx tools/filmfig/kit/knee.ts FILE.glb .. [--scenes=crouch,run]     exit 1 when it shows
// Judged is a closed ring. Where the skin goes on beyond the knee the trousers are torn or short: what a moving hem lays bare there is only told (look).
// Through the cloth is skin that lies in front of it: straight behind it, within 4 cm, is cloth. Skin inside an open hole has none behind it; that is only told (look).
// Shows: from two of 17 sides, level or from above, a spot of the skin is seen past all cloth. Must fail: mi-pixar/body/mustfail/knee/nadia.glb (32 cm2 in a crouch)
import { nearby, thin } from '../../filmlab/thin';
import { cross, dot, lid, load, play, sub, unit, type V } from './pose';

const arg = process.argv.slice(2), scenes = arg.find(a => a.startsWith('--scenes='))?.slice(9).split(',') ?? ['crouch', 'run'];
const ways: V[] = []; for (let x = -1; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = -1; z < 2; z++) if (x || y || z) ways.push(unit([x, y, z]));
const spots = [[1 / 3, 1 / 3, 1 / 3], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]];
const BEHIND = 0.04;
type Mesh = { material: string; position: Float32Array; joint: ArrayLike<number>; weight: ArrayLike<number>; index: ArrayLike<number> };
/** The file is read without its normals. */
function normals({ position: p, index }: Mesh) {
  const n = new Float32Array(p.length), at = (i: number): V => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  for (let t = 0; t < index.length; t += 3) { const x = cross(sub(at(index[t + 1]), at(index[t])), sub(at(index[t + 2]), at(index[t]))); for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) n[index[t + k] * 3 + e] += x[e]; }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; for (let e = 0; e < 3; e++) n[i + e] /= l; }
  return n;
}
let bad = 0;
for (const file of arg.filter(a => !a.startsWith('--'))) {
  const fig = load(file), P: V[] = [], W: [number, number][][] = [], part: Record<'skin' | 'figure', number[][]> = { skin: [], figure: [] };
  for (const m of fig.g.meshes as unknown as Mesh[]) {
    const kind = m.material === 'skin' ? 'skin' : m.material === 'figure' ? 'figure' : undefined; if (!kind) continue;
    const from = P.length, n = m.position.length / 3;
    for (let i = 0; i < n; i++) { P.push([m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]]); const w = [0, 1, 2, 3].map((k): [number, number] => [m.joint[i * 4 + k], m.weight[i * 4 + k]]).filter(q => q[1] > 0.001), all = w.reduce((a, q) => a + q[1], 0); W.push(w.map(([b, v]) => [b, v / all])); }
    const index = await thin({ P: m.position, N: normals(m), J: m.joint, W: m.weight, F: Uint32Array.from(m.index), cloth: kind === 'figure' ? () => true : undefined }, nearby[`film_${kind}`]);
    for (let t = 0; t < index.length; t += 3) part[kind].push([from + index[t], from + index[t + 1], from + index[t + 2]]);
  }
  const bind = (name: string) => fig.s.bind[fig.g.joints.indexOf(name)] as V, knees = [bind('shinL'), bind('shinR')], leg = bind('legL')[1] - bind('footL')[1];
  const ring = part.skin.filter(t => t.every(i => knees.some(k => Math.abs(P[i][1] - k[1]) < 0.1 * leg && Math.abs(P[i][0] - k[0]) < 0.25 * leg)));
  // Pieces of skin: those that reach beyond the band of the ring are bare on purpose.
  const up = new Map<string, string>(), key = (i: number) => P[i].map(v => Math.round(v * 1e5)).join(), root = (k: string): string => { let r = k; while (up.get(r) !== undefined && up.get(r) !== r) r = up.get(r)!; up.set(k, r); return r; };
  for (const [a, b, c] of part.skin) { up.set(root(key(a)), root(key(b))); up.set(root(key(b)), root(key(c))); }
  const beyond = new Set(part.skin.flat().filter(i => Math.abs(P[i][1] - knees[0][1]) > 0.1 * leg).map(i => root(key(i)))), closed = ring.length > 0 && ring.some(t => !beyond.has(root(key(t[0]))));
  // Only what is under cloth at rest can come through.
  const seen = (at: (i: number) => V) => {
    const cloth = part.figure.map(t => t.map(at) as [V, V, V]);
    return ring.map(t => {
      const [a, b, c] = t.map(at), x = cross(sub(b, a), sub(c, a)), n = unit(x);
      const open = spots.filter(([u, v, w]) => { const p = [0, 1, 2].map(e => a[e] * u + b[e] * v + c[e] * w) as V; let free = 0; for (const d of ways) if (dot(d, n) > 0.3 && !cloth.some(([q, r, s]) => lid(p, d, q, r, s) || lid(p, d, q, s, r)) && ++free > 1) return true; return false; }).length;
      const m = [0, 1, 2].map(e => (a[e] + b[e] + c[e]) / 3) as V, back = n.map(v => -v * BEHIND) as V, over = open > 0 && cloth.some(([q, r, s]) => { const e = cross(sub(r, q), sub(s, q)), h = dot(e, back); if (Math.abs(h) < 1e-14) return false; const f = dot(e, sub(q, m)) / h; if (f < 0 || f > 1) return false; const g = m.map((v, i) => v + back[i] * f) as V; return dot(cross(sub(r, q), sub(g, q)), e) >= 0 && dot(cross(sub(s, r), sub(g, r)), e) >= 0 && dot(cross(sub(q, s), sub(g, s)), e) >= 0; });
      const area = (Math.hypot(...x) / 2) * 1e4 * (open / spots.length); return [area, over ? area : 0];
    });
  };
  const rest = seen(i => P[i]), hidden = rest.map(a => a[0] === 0); let worst = [0, ''] as [number, string], moments = 0, front = [0, ''] as [number, string], times = 0;
  if (hidden.some(Boolean)) play({ ...fig, P, W } as never, scenes, 36, (when, at) => { const now = seen(at), sum = (k: number) => now.reduce((a, q, i) => a + (hidden[i] ? q[k] : 0), 0), out = sum(0), over = sum(1); if (out > 1) moments++; if (out > worst[0]) worst = [out, when]; if (over > 1) times++; if (over > front[0]) front = [over, when]; });
  const fault = times > 0 && closed; if (fault) bad++;
  const say = !ring.length ? 'no skin at the knee' : !moments ? 'no skin comes through the cloth at a bent knee' : fault ? `${front[0].toFixed(1)} cm2 of skin come through the trousers at the knee in ${front[1]}, at ${times} moments` : `${worst[0].toFixed(1)} cm2 of skin show ${closed ? 'in an open hole' : 'out of torn or short trousers'} at the knee in ${worst[1]}, at ${moments} moments${times ? `; ${front[0].toFixed(1)} cm2 of them lie in front of cloth in ${front[1]}` : ''}`;
  console.log(`${fault ? 'BAD  ' : moments ? 'look ' : ''}${fig.who}: ${say}`);
}
process.exit(bad ? 1 : 0);
