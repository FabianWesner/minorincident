// Does cloth that is hidden for good come through the cloth above it? The inner end of a sleeve runs under the sweater, a vest over a shirt; near its edge a piece may slide into view,
// further in than 3 cm never. At rest every hidden point finds the triangle that covers it; in the poses with a bent trunk it must stay below that triangle, or below other cloth.
// --hold=OUT.glb (one file): writes it with the cure. A point of the trunk that came out moves from now on with the cloth that covers it, its hidden neighbours up to 3 cm away partly; what one sees keeps its weights and nothing changes at rest.
// Judged are the ends of sleeves, and everything at the trunk: a skirt under a cardigan (with its cloth swinging), a shirt under a vest. An open robe may swing off the trunks, and what lies below it is only told. On the finished file.
//   node --import tsx tools/filmfig/kit/under.ts FILE.glb .. [--scenes=crouch,crawl]     exit 1 when BAD. Must fail: mi-pixar/body/mustfail/belly/trial-stout.glb (sleeve end on the belly in "tired" and in a squat)
import { existsSync, readFileSync } from 'node:fs';
import { hold } from './hold';
import { cross, dot, lid, load, play, sub, unit, type V } from './pose';

const most = 1, out2 = .004, edge = .03, cover = .03; // cm2; m: what sticks out less is under three points of a picture 1080 high from 2 m away, nobody sees it; on a man of 1.55 m: from the visible edge, thickness of what covers
const recipe = (n: string): unknown => { const f = new URL(`../figures/${n}.json`, import.meta.url); if (!existsSync(f)) return {}; const R = JSON.parse(readFileSync(f, 'utf8')); return R.from ? [R, recipe(R.from)] : R; };
const arg = process.argv.slice(2), pick = arg.find(a => a.startsWith('--scenes='))?.slice(9).split(',') ?? ['live-down', 'live-crouch', 'live-crawl', 'live-fall-back', 'live-die-front', 'mood-tired', 'mood-sad', 'mood-scared', 'mood-pain', 'live-idle', 'live-walk', 'live-run', 'live-shove'];
const cured = arg.find(a => a.startsWith('--hold='))?.slice(7);
let bad = 0;
for (const file of arg.filter(a => !a.startsWith('--'))) {
  const fig = load(file), { who, g, P, W, T, root, size } = fig;
  const N = P.map(() => [0, 0, 0] as V), area = new Float64Array(P.length); for (const [a, b, c] of T) { const n = cross(sub(P[b], P[a]), sub(P[c], P[a])); for (const i of [a, b, c]) { for (let k = 0; k < 3; k++) N[i][k] += n[k]; area[i] += Math.hypot(...n) / 6; } }
  // an arm that hangs beside the trunk covers it only for a moment, and a hand's cuff the thigh
  const arm = W.map(w => w.reduce((a, [b, v]) => a + (/^(arm|elbow|fore|wrist|hand)/.test(g.joints[b]) ? v : 0), 0)), limb = arm.map(a => a > .3);
  const above = P.map((p, i): [number, number, number] | undefined => {
    if (limb[i]) return; const n = unit(N[i]); let best: [number, number, number] | undefined, far = cover * size;
    T.forEach(([a, b, c], k) => { if (Math.abs(P[a][1] - p[1]) > .12 * size || root(a) === root(i) || limb[a] || limb[b] || limb[c]) return; const h = lid(p, n, P[a], P[b], P[c]); if (h && h[0] < far) { far = h[0]; best = [k, h[1], h[2]]; } }); return best;
  });
  const open = new Map<number, V[]>(); P.forEach((p, i) => { if (!above[i]) (open.get(root(i)) ?? open.set(root(i), []).get(root(i))!).push(p); });
  const deep = P.map((_, i) => i).filter(i => above[i] && open.has(root(i)) && open.get(root(i))!.every(q => Math.hypot(...sub(q, P[i])) > edge * size)), sleeve = new Set(P.map((_, i) => i).filter(i => arm[i] > .9).map(root)); // a vest whose edge follows the arm a little is no sleeve
  const trunk = W.map(w => w.reduce((a, [b, v]) => a + (/^(hip|torso|spine|chest|clavicle|neck|skirt)/.test(g.joints[b]) ? v : 0), 0) > .5), robe = /"robe/.test(JSON.stringify(recipe(who)));
  // a skirt swings off the short trousers below it: that they show then is what they are there for
  const swings = W.map(w => w.reduce((a, [b, v]) => a + (/^skirt/.test(g.joints[b]) ? v : 0), 0)), bared = (i: number) => swings[i] < .3 && T[above[i]![0]].some(v => swings[v] > .3);
  const came = new Set<number>();
  for (const [what, list, judged] of [['end of a sleeve', deep.filter(i => sleeve.has(root(i))), true], ['cloth at the trunk', deep.filter(i => !sleeve.has(root(i)) && trunk[i] && !bared(i)), !robe], ['other cloth (look)', deep.filter(i => !sleeve.has(root(i)) && (!trunk[i] || bared(i))), false]] as [string, number[], boolean][]) {
    let worst: [number, string, V] = [0, '', [0, 0, 0]], count = 0, mild = 0, mildAt = '', mildly = 0; const deepOnly = what === 'cloth at the trunk' && /"vest"/.test(JSON.stringify(recipe(who))); // a shirt 7 mm past the binding of a vest is nothing to be seen (builder, run 0.4 s); without a vest every place counts
    play(fig, pick, 12, (when, at, turn) => {
      const hid = (p: V, n: V, i: number) => T.some(t => { const a = at(t[0]); if (t.includes(i) || Math.hypot(...sub(a, p)) > .15 * size) return false; const h = lid(p, n, a, at(t[1]), at(t[2])); return !!h && h[0] < 2 * cover * size; });
      let out = 0, most1 = 0, where: V = [0, 0, 0];
      for (const i of list) { const [k, u, v] = above[i]!, [a, b, c] = T[k].map(at), n = unit(cross(sub(b, a), sub(c, a))), d = dot(sub(at(i), [0, 1, 2].map(e => a[e] * (1 - u - v) + b[e] * u + c[e] * v) as V), n); if (d > out2 && !hid(at(i), unit(turn(i, N[i])), i)) { if (what === 'cloth at the trunk') came.add(i); out += area[i] * 1e4; if (d > most1) { most1 = d; where = P[i]; } } }
      if (deepOnly && most1 < .01) { if (out > most) mildly++; if (out > mild) { mild = out; mildAt = `${when}, up to ${(most1 * 1000).toFixed(0)} mm`; } return; } if (out > most) count++; if (out > worst[0]) worst = [out, `${when}, up to ${(most1 * 1000).toFixed(0)} mm`, where];
    });
    const hard = judged && (what === 'cloth at the trunk' ? worst[0] > 4 && count > 6 : worst[0] > most); if (hard) bad++; console.log(`${hard ? 'BAD  ' : ''}${who}, ${what}: ${list.length} hidden points; ${worst[0] ? `${worst[0].toFixed(1)} cm2 come through in ${worst[1]}, at ${count} moments; ${worst[2].map(v => (v * 100).toFixed(0)).join(' ')} cm` : 'none comes through'}${mild ? `; let off below 10 mm: ${mild.toFixed(1)} cm2 in ${mildAt}, at ${mildly} moments` : ''}${what === 'cloth at the trunk' && robe ? '; not judged under an open robe' : ''}`);
  }
  if (cured) console.log(hold(file, cured, fig, came, above, edge * size));
}
console.log(bad ? `${bad} BAD: hidden cloth comes out` : 'hidden cloth good'); process.exit(bad ? 1 : 0);
