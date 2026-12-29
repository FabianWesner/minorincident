// Does a thin strip of cloth stand off as a loop from everything beside it? A shirt's hem band that swung with an apron's panel did, and no other check saw it (mrs-alvarez, depot-clerk, 29 Dec).
// Looked at are narrow things that lie on other cloth at rest (hem bands, bindings, waistbands): in motion they must not leave all of it. What hangs on a strand of its own (ends of a sash, cords) may.
//   node --import tsx tools/filmfig/kit/loops.ts FILE.glb .. [--scenes=live-walk,..] [--all: every piece's numbers]     exit 1 when BAD
import { load, play, sub, dot, cross, type V } from './pose';

const on = .012, off = .025, long = .12; // m on a man of 1.55 m: lies on cloth at rest; has left it; along this length of the strip (diagonal of the box round the points that left)
const arg = process.argv.slice(2), all = arg.includes('--all'), pick = arg.find(a => a.startsWith('--scenes='))?.slice(9).split(',') ?? ['live-idle', 'live-walk', 'live-run', 'live-shove', 'live-crouch', 'live-down', 'live-crawl', 'live-fall-back', 'live-die-front'];
/** distance from p to the triangle abc */
function near(p: V, a: V, b: V, c: V): number {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), at = (u: number, v: number) => Math.hypot(ap[0] - u * ab[0] - v * ac[0], ap[1] - u * ab[1] - v * ac[1], ap[2] - u * ab[2] - v * ac[2]);
  const d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return at(0, 0);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return at(1, 0);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return at(0, 1);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return at(1 - w, w); }
  const n = 1 / (va + vb + vc); return at(vb * n, vc * n);
}
let bad = 0;
for (const file of arg.filter(a => !a.startsWith('--'))) {
  const fig = load(file), { who, g, P, W, T, root, size } = fig;
  const pieces = new Map<number, number[]>(); P.forEach((_, i) => (pieces.get(root(i)) ?? pieces.set(root(i), []).get(root(i))!).push(i));
  const tri = T.map(t => ({ t, k: root(t[0]) }));
  /** distance of each point to the cloth of other pieces, as far as `most` */
  const gaps = (k: number, list: number[], at: (i: number) => V, box: { lo: V; hi: V; k: number; t: number[] }[], most: number) => list.map(i => {
    const p = at(i); let d = most;
    for (const b of box) if (b.k !== k && [0, 1, 2].every(e => p[e] > b.lo[e] - d && p[e] < b.hi[e] + d)) d = Math.min(d, near(p, at(b.t[0]), at(b.t[1]), at(b.t[2])));
    return d;
  });
  const boxes = (at: (i: number) => V) => tri.map(({ t, k }) => { const q = t.map(at); return { k, t, lo: [0, 1, 2].map(e => Math.min(q[0][e], q[1][e], q[2][e])) as V, hi: [0, 1, 2].map(e => Math.max(q[0][e], q[1][e], q[2][e])) as V }; });
  const rest = (i: number) => P[i], still = boxes(rest);
  const strand = W.map(w => w.reduce((a, [b, v]) => a + (/^(sashend|cord|hair|tail|lock)/.test(g.joints[b]) ? v : 0), 0) > .3);
  const span = (l: number[], at: (i: number) => V) => l.length ? Math.hypot(...[0, 1, 2].map(e => Math.max(...l.map(i => at(i)[e])) - Math.min(...l.map(i => at(i)[e])))) : 0;
  const strips: { k: number; list: number[] }[] = [];
  for (const [k, list] of pieces) {
    if (list.length < 20 || span(list, rest) < long * size || list.filter(i => strand[i]).length > .3 * list.length) continue;
    // narrow: its area over its longest way is under 4 cm
    let area = 0; for (const { t } of tri.filter(x => x.k === k)) area += Math.hypot(...cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]]))) / 2;
    if (area / span(list, rest) > .08 * size) continue;
    const d = gaps(k, list, rest, still, .1), lying = list.filter((_, n) => d[n] < on * size);
    if (lying.length > .6 * list.length) strips.push({ k, list: lying });
  }
  let worst = { len: 0, when: '', n: 0, of: 0, far: 0, where: [0, 0, 0] as V, at: [0, 0, 0] as V };
  const each = new Map<number, typeof worst>();
  play(fig, pick, 12, (when, at) => {
    const box = boxes(at);
    for (const { k, list } of strips) {
      const d = gaps(k, list, at, box, .06 * size), out = list.filter((_, n) => d[n] > off * size), len = span(out, rest) / size;
      const now = { len, when, n: out.length, of: list.length, far: Math.max(...d) / size, where: (out.length ? [0, 1, 2].map(e => out.reduce((s, i) => s + P[i][e], 0) / out.length) : [0, 0, 0]) as V, at: P[list[0]] };
      if (len > (each.get(k)?.len ?? -1)) each.set(k, now);
      if (len > worst.len) worst = now;
    }
  });
  const cm = (p: V) => p.map(v => (v * 100).toFixed(0)).join(' '), hard = worst.len > long; if (hard) bad++;
  if (all) for (const [k, w] of each) console.log(`     ${who} piece of ${pieces.get(k)!.length} at ${cm(P[k])}: ${(w.len * 100).toFixed(1)} cm long, ${w.n}/${w.of} points, gap up to ${(w.far * 100).toFixed(1)} cm, ${w.when}`);
  console.log(`${hard ? 'BAD  ' : ''}${who}: ${strips.length} narrow strips on cloth; ${worst.len ? `the longest length standing off is ${(worst.len * 100).toFixed(1)} cm (${worst.n} of ${worst.of} points) in ${worst.when}, round ${cm(worst.where)} cm (x y z at rest; z < 0 is the back)` : 'none leaves it'}`);
}
console.log(bad ? `${bad} BAD: a loop of cloth stands off` : 'no loop'); process.exit(bad ? 1 : 0);
