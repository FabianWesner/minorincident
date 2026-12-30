// Does cloth stretch in motion like rubber? A sleeve whose hidden end holds on to the trunk is pulled out into smeared bands and opens a crack at the armhole; no other check sees that.
// Counts the triangles of the clothes with an edge more than 4 times as long as at rest (the first 1.5 cm are free: small triangles in a fold), in all scenes with a bent trunk or raised arms. On the finished file.
//   node --import tsx tools/filmfig/kit/stretch.ts FILE.glb ..     exit 1 when BAD. Must fail: mi-pixar/body/mustfail/armhole/trial-stout.glb
import { load, play, sub, type V } from './pose';

const most = 250, times = 4, free = .015, small = .004; // cm2 on a man of 1.55 m (accepted figures stay below 210); m
const scenes = ['down', 'crouch', 'crawl', 'fall-back', 'die-front', 'shove', 'overhead', 'forehand', 'mood-scared', 'mood-pain'];
const way = (a: V, b: V) => Math.hypot(...sub(a, b)), sides = (a: V, b: V, c: V) => [way(a, b), way(b, c), way(c, a)];
let bad = 0;
for (const file of process.argv.slice(2)) {
  const fig = load(file), { who, P, T, size } = fig, rest = T.map(([a, b, c]) => sides(P[a], P[b], P[c]));
  let worst: [number, string, V] = [0, '', [0, 0, 0]];
  play(fig, scenes, 12, (when, at) => {
    let sum = 0, big = 0, where: V = [0, 0, 0];
    T.forEach((t, k) => {
      const e = sides(at(t[0]), at(t[1]), at(t[2])); if (Math.max(...e.map((v, i) => (v - free * size) / Math.max(rest[k][i], small * size))) < times) return;
      const h = (e[0] + e[1] + e[2]) / 2, a = Math.sqrt(Math.max(h * (h - e[0]) * (h - e[1]) * (h - e[2]), 0)) * 1e4 / size / size; sum += a; if (a > big) { big = a; where = P[t[0]]; }
    });
    if (sum > worst[0]) worst = [sum, when, where];
  });
  const hard = worst[0] > most; if (hard) bad++; console.log(`${hard ? 'BAD  ' : ''}${who}: ${worst[0].toFixed(0)} cm2 of cloth stretched more than ${times} times${worst[0] ? ` in ${worst[1]}; ${worst[2].map(v => (v * 100).toFixed(0)).join(' ')} cm` : ''}`);
}
console.log(bad ? `${bad} BAD: cloth stretches like rubber` : 'cloth holds its shape'); process.exit(bad ? 1 : 0);
