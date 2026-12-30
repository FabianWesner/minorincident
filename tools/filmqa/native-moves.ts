// Every movement tick by tick, without browser and graphics card, to compare two versions: node --import tsx tools/filmqa/native-moves.ts SOURCE GLBS [figures]
// Per action the worst of two places, two headings and three starting moments. jumps = hand, foot or head goes more than 4 cm further in a tick than in both neighbours; snaps = a joint turns more than 12 degrees further than in both neighbours;
// far, turn = furthest step (cm) and turn (degrees) with joint and time; blows: how far the hand gets ahead of the hip (cm) and its highest speed (m/s): a weaker blow shows there; low = lowest hand or foot joint above its ground (cm).
// It compares versions. Whether a movement looks good is judged from pictures.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ActionName } from '../filmmotion/core/actions';
import type { Figure as Body } from '../filmmotion/core/figure';
import type { Puppet as Driver } from '../filmmotion/core/puppet';
const [src, glbs, whos = 'heroine,resident,zombie,alpha'] = process.argv.slice(2), load = (f: string) => import(pathToFileURL(join(src, 'tools/filmmotion', f)).href);
const { sheetOf } = await load('cast.ts'), { Figure } = await load('core/figure.ts'), { calm } = await load('core/gait.ts'), { Puppet } = await load('core/puppet.ts'), { World } = await load('core/world.ts'), { readGlb, skeletonOf } = await load('measure.ts'), { B } = await load('core/skeleton.ts'), { tools } = await load('core/actions.ts');
type O = { f: Body; p: Driver; dir: (r: number, a: number) => [number, number] }; type Do = (o: O, k: number) => unknown;
const dt = 1 / 60, go = (r: number, a: number, hurry = true): Do => o => { o.p.stick = o.dir(r, a); o.p.hurry = hurry; }, strike = (n: ActionName, tool = 'none'): Do => (o, k) => { if (!k) { o.p.tool = tools[tool]; o.p.strike(n); if (o.f.mode === 'up' && !o.f.actor.name) throw Error('no blow ' + n); } };
const once = (first: (o: O) => unknown, each?: Do): Do => (o, k) => { if (!k) first(o); each?.(o, k); };
const list: [string, Do, number, string?][] = [
  ...(['forehand', 'backhand', 'overhead', 'shove', 'throw', 'claw', 'bite', 'slam', 'roar'] as const).map(n => [n, strike(n), 170] as [string, Do, number]), ...(['forehand', 'backhand', 'overhead'] as const).map(n => [n + ' bat', strike(n, 'bat'), 170] as [string, Do, number]),
  ['walk', go(0, 1, false), 240], ['run', go(0, 1), 240], ['stop', (o, k) => (o.p.stick = k < 90 ? o.dir(0, 1) : [0, 0]), 200], ['turn about', (o, k) => (o.p.stick = o.dir(0, k < 90 ? 1 : -1)), 240], ['sideways', (o, k) => (o.p.stick = k < 90 ? o.dir(0, 1) : o.dir(1, 0)), 200],
  ['stairs up', go(0, 1, false), 330, 'stairs'], ['stairs down', go(0, -1, false), 330, 'down'], ...[['front', 0, -1], ['back', 0, 1], ['left', 1, 0], ['right', -1, 0]].map(([n, r, a]) => ['push ' + n, once(o => o.p.shove(...o.dir(r as number, a as number), 2.4)), 480] as [string, Do, number]),
  ['light push', once(o => o.p.shove(...o.dir(0, -1), 0.6)), 150], ['die', once(o => o.f.die()), 240], ['no shin, crawl', once(o => o.f.cut(B.shin[0]), go(0, 1, false)), 480], ['no legs, crawl', once(o => { o.f.cut(B.shin[0]); o.f.cut(B.shin[1]); }, go(0, 1, false)), 480], ['no arm, run', once(o => o.f.cut(B.fore[0]), go(0, 1)), 240],
];
for (const who of whos.split(',')) {
  const s = skeletonOf(readGlb(join(glbs, who + '.glb')), sheetOf(who).kg), at = (n: string) => s.joints.indexOf(n), ends = ['handL', 'handR', 'footL', 'footR', 'head'].map(at), skip = /root|hair|pony|weapon|index|middle|little|thumb|toe|eye|jaw/;
  console.log(who);
  for (const [name, act, long, land] of list) {
    let jumps = 0, snaps = 0, far = 0, farAt = '', turn = 0, turnAt = '', ahead = 0, fast = 0, low = 9;
    for (const [x, z, yaw] of [[0, 0, 0.4], [-20, -22, 2.2]]) for (let m = 0; m < 3; m++) {
      const sn = Math.sin(yaw), cs = Math.cos(yaw), dir = (r: number, a: number): [number, number] => [a * sn + r * cs, a * cs - r * sn], w = new World();
      if (land) for (let i = 0; i < 4; i++) { const [bx, bz] = dir(0, land === 'down' ? -(2.2 + i * -0.32 + 0.5) + 1.2 : 2.2 + i * 0.32); w.add({ x: x + bx, y: 0.08 * (i + 1), z: z + bz, hx: 1.1, hy: 0.08 * (i + 1), hz: 1.6, yaw }); }
      const f = new Figure(s, sheetOf(who), w, 1, calm(x, z, yaw)), p = new Puppet(f), o: O = { f, p, dir }; for (let k = 0; k < 30 + m * 11; k++) p.tick(dt);
      const P: number[][][] = [], Q: number[][][] = [];
      for (let k = 0; k < long; k++) { act(o, k); p.tick(dt); P.push(ends.map(i => [...f.skin.place[i]].slice(0, 3) as number[])); Q.push(s.joints.map((_: string, i: number) => { const l = f.skin.local; return Array.from(typeof l[0] === 'number' ? l.slice(i * 4, i * 4 + 4) : l[i]) as number[]; })); 
        for (const e of [0, 1, 2, 3]) { const q = P[k][e]; low = Math.min(low, q[1] - w.top(q[0], q[2], q[1] + 0.1)); }
        const h = f.skin.place[at('hip')]; for (const e of [0, 1]) ahead = Math.max(ahead, (P[k][e][0] - h[0]) * Math.sin(f.intent.yaw) + (P[k][e][2] - h[2]) * Math.cos(f.intent.yaw)); }
      const when = (k: number) => `${(k * dt).toFixed(2)} s ${x ? 'far' : 'near'} ${m}`;
      ends.forEach((_, e) => { const d = P.map((q, k) => (k ? Math.hypot(...q[e].map((v, c) => v - P[k - 1][e][c])) * 100 : 0)); d.forEach((v, k) => { if (e < 2) fast = Math.max(fast, v * 0.6); if (v > far) { far = v; farAt = `${s.joints[ends[e]]} ${when(k)}`; } if (k > 1 && v - Math.max(d[k - 1], d[k + 1] ?? v) > 4) jumps++; }); });
      s.joints.forEach((n: string, i: number) => { if (skip.test(n)) return; const d = Q.map((q, k) => (k ? 2 * Math.acos(Math.min(1, Math.abs(q[i].reduce((a, v, c) => a + v * Q[k - 1][i][c], 0)))) * 57.3 : 0)); d.forEach((v, k) => { if (v > turn) { turn = v; turnAt = `${n} ${when(k)}`; } if (k > 1 && v - Math.max(d[k - 1], d[k + 1] ?? v) > 12) snaps++; }); });
    }
    console.log(`  ${name.padEnd(15)} jumps ${jumps} snaps ${snaps} | far ${far.toFixed(1)} (${farAt}) | turn ${turn.toFixed(0)} (${turnAt}) | ahead ${(ahead * 100).toFixed(0)} fast ${fast.toFixed(1)} | low ${(low * 100).toFixed(0)}`);
  }
}
