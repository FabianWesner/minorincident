// Does a tail of hair fall when its owner lies dead, and is it calm while she lives? node --import tsx tools/filmmotion/life/tail.ts [who file.glb]
// Measured on the drawn hair, not on the chain: a chain can lie on the ground while the hair hangs on other joints and stands in the air.
import { readFileSync } from 'node:fs';
import { cases } from '../cases';
import { sheetOf, type Character } from '../cast';
import { Figure } from '../core/figure';
import { calm } from '../core/gait';
import { qrot } from '../core/math';
import { Puppet } from '../core/puppet';
import { World } from '../core/world';
import { readGlb, skeletonOf } from '../measure';
import { Life } from './life';
import type { Spec } from './secondary';

const who = (process.argv[2] ?? 'heroine') as Character, file = process.argv[3] ?? `/Users/wesner/Workspace/mi-pixar/play-src/${who}.glb`, dt = 1 / 60;
const raw = readFileSync(file), g = readGlb(file), s = skeletonOf(g, sheetOf(who).kg), spec: Spec = JSON.parse(JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()).scenes[0].extras.life);
let bad = 0;
const check = (ok: boolean, text: string) => { if (!ok) bad++; console.warn((ok ? 'ok   ' : 'FAIL ') + text); };
const tails = spec.chains.filter(c => c.look === 'pony');
if (!tails.length) console.warn(`${who} has no tail`);
for (const c of tails) {
  // The hair of the tail: what lies along the chain's lower two thirds, further from the head than the band.
  const band = c.nodes[0], from = Math.max(1, Math.floor(c.nodes.length / 3)), points: { p: number[]; by: [number, number][] }[] = [];
  let own = 0;
  for (const m of g.meshes) if (/^hair/.test(m.material)) for (let i = 0; i < m.position.length / 3; i++) {
    const p = [0, 1, 2].map(k => m.position[i * 3 + k]), near = Math.min(...c.nodes.slice(from).map(q => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
    if (near > 0.25 || p[2] > band[2] - 0.08) continue;
    const by = [0, 1, 2, 3].map(k => [m.joint[i * 4 + k], m.weight[i * 4 + k]] as [number, number]).filter(x => x[1] > 0);
    points.push({ p, by });
    own += by.reduce((n, [j, w]) => n + (c.joints.includes(j) ? w : 0), 0);
  }
  check(own / points.length > 0.8, `${who} ${c.name}: ${((100 * own) / points.length).toFixed(0)} % of the tail's hair follows its own joints`);
  // Alive it goes along with the head: a start, a turn or a push swings it, but it does not stand out or whip.
  for (const [name, act] of Object.entries<(f: Figure, p: Puppet) => void>({ start: (_f, p) => (p.goal = { x: 0, z: 30, run: true }), 'turn round': (_f, p) => (p.goal = { x: 0, z: -3, run: false }), 'pushed onto the belly': (_f, p) => p.shove(0, 1, 2.5), 'sinking onto the back': (_f, p) => p.shove(0, -1, 1.8) })) {
    const f = new Figure(s, sheetOf(who), new World(), 1, calm()), p = new Puppet(f), life = new Life(f, who, spec), { world, place } = f.skin, head = c.parent, past: number[][] = [];
    let tick = 0, tenth = 0, down = 0, high = -90;
    for (let k = 0; k < 126; k++) {
      if (k === 36) act(f, p);
      p.tick(dt); life.tick(dt);
      if (k < 35) continue;
      const Q = world[head], m = points.reduce<number[]>((o, { p, by }) => by.reduce((o, [j, w]) => { const v = qrot([0, 0, 0], world[j], [0, 1, 2].map(k => p[k] - g.bind[j][k])); return o.map((x, k) => x + (w * (place[j][k] + v[k])) / points.length); }, o), [0, 0, 0]);
      const v = (qrot([0, 0, 0], [-Q[0], -Q[1], -Q[2], Q[3]], m.map((x, k) => x - place[head][k])) as number[]).map((x, k) => x + g.bind[head][k] - band[k]), l = Math.hypot(...v), way = v.map(x => x / l), turn = (o?: number[]) => (o ? (Math.acos(Math.min(1, o.reduce((n, x, k) => n + x * way[k], 0))) * 180) / Math.PI : 0);
      tick = Math.max(tick, turn(past.at(-1))); tenth = Math.max(tenth, turn(past.at(-10))); past.push(way);
      // Half a second after the head came down the weight has won: the tail lies: draped over the back of the head it may be a little above the band, but it does not stand up.
      const root = place[c.joints[0]], rise = m.map((x, k) => x - root[k]);
      down = place[head][1] < 0.45 ? down + 1 : 0;
      if (down > 30 && root[1] > 0.12) high = Math.max(high, rise[1] * 100);
    }
    // Her head comes down on the folded tail and it has to unfold to the other side: a sweep over the ground, no jump.
    const sweeps = name === 'sinking onto the back';
    check(tick < (sweeps ? 12 : 5) && tenth < (sweeps ? 85 : 31) && high < 8, `${who} ${c.name}, ${name}: turns against the head at most ${tick.toFixed(1)} degrees a tick, ${tenth.toFixed(0)} in 0.16 s${high > -90 ? `; lying for half a second its middle is ${high.toFixed(0)} cm above the band at most` : ''}`);
  }
  // Down and up again, all seen from the head: no tick throws a piece of the tail round or far. Twist about its own axis is only noted.
  for (const [side, dx, dz] of [['back', 0, -1], ['front', 0, 1], ['left', -1, 0], ['right', 1, 0]] as const) {
    let way = 0, wayAt = '', round = 0, roundAt = '', twist = 0;
    for (const power of [1.8, 2.4, 3.2]) for (let seed = 1; seed <= 16; seed++) {
      const f = new Figure(s, sheetOf(who), new World(), seed, calm(-8, -9, 0)), p = new Puppet(f), life = new Life(f, who, spec), { world, place } = f.skin, Q = world[c.parent], back = [0, 0, 0, 1];
      let was: number[][] = [], dir: number[][] = [], spun: number[] = [];
      for (let k = 0; k < 250; k++) {
        if (k === 40) p.shove(dx, dz, power);
        p.tick(dt); life.tick(dt);
        if (k < 30) continue;
        for (let a = 0; a < 3; a++) back[a] = -Q[a];
        back[3] = Q[3];
        const last = c.joints.at(-1)!, end = c.nodes.at(-1)!.map((x, a) => x - c.nodes.at(-2)![a]), tip = (qrot([0, 0, 0], world[last], end) as number[]).map((x, a) => x + place[last][a]);
        const now = [...c.joints.map(j => [...place[j]]), tip].map(q => qrot([0, 0, 0], back, q.map((x, a) => x - place[c.parent][a])) as number[]);
        const ways = now.slice(1).map((q, i) => { const d = q.map((x, a) => x - now[i][a]), l = Math.hypot(...d); return d.map(x => x / l); });
        // How far a joint is spun about its piece: what is left of its turn when the piece's own way is taken out.
        const spin = c.joints.map((j, i) => { const a = i ? world[c.joints[i - 1]] : Q, b = world[j], q = [0, 1, 2].map(k => a[3] * b[k] - b[3] * a[k] - (a[(k + 1) % 3] * b[(k + 2) % 3] - a[(k + 2) % 3] * b[(k + 1) % 3])), w = a[3] * b[3] + a[0] * b[0] + a[1] * b[1] + a[2] * b[2], r = c.nodes[i + 1].map((x, k) => x - c.nodes[i][k]), l = Math.hypot(...r); return (2 * Math.atan2(q.reduce((n, x, k) => n + (x * r[k]) / l, 0), w) * 180) / Math.PI; });
        const when = `power ${power}, start ${seed}, ${((k - 40) * dt).toFixed(2)} s, ${f.mode}`;
        if (was.length) {
          now.forEach((q, i) => { const m = Math.hypot(...q.map((x, a) => x - was[i][a])); if (m > way) { way = m; wayAt = when; } });
          ways.forEach((q, i) => { const a = (Math.acos(Math.min(1, q.reduce((n, x, k) => n + x * dir[i][k], 0))) * 180) / Math.PI; if (a > round) { round = a; roundAt = when; } });
          spin.forEach((a, i) => { const d = Math.abs(((a - spun[i] + 540) % 360) - 180); twist = Math.max(twist, d); });
        }
        was = now; dir = ways; spun = spin;
      }
    }
    check(way < 0.09 && round < 45, `${who} ${c.name}, shoved ${side}, down and up again: a joint or the tip moves at most ${(way * 100).toFixed(1)} cm a tick (${wayAt}), a piece turns at most ${round.toFixed(0)} degrees (${roundAt}); twist ${twist.toFixed(0)}`);
  }
  for (const name of ['die-front', 'die-back', 'die-left', 'die-right']) for (const seed of [1, 2, 3]) {
    const f = new Figure(s, sheetOf(who), new World(), seed, calm()), life = new Life(f, who, spec), { world, place } = f.skin;
    for (let k = 0; k <= 210; k++) { cases[name].act(f, k * dt, dt); f.tick(dt); life.tick(dt); }
    const now = points.map(({ p, by }) => by.reduce((o, [j, w]) => { const v = qrot([0, 0, 0], world[j], [0, 1, 2].map(k => p[k] - g.bind[j][k])) as number[]; return o.map((x, k) => x + w * (place[j][k] + v[k])); }, [0, 0, 0]));
    const y = now.map(p => p[1]).sort((a, b) => a - b);
    // In the back or the backpack: deeper than 2 cm in the body's own oval.
    const sunk = now.filter(p => spec.solids.some(o => {
      if (!['pack', 'chest'].includes(o.name)) return false;
      const Q = world[o.joint], v = qrot([0, 0, 0], [-Q[0], -Q[1], -Q[2], Q[3]], p.map((x, k) => x - place[o.joint][k])) as number[], q = o.axes.map(a => a.reduce((n, x, k) => n + x * (v[k] + g.bind[o.joint][k] - o.at[k]), 0)), thin = Math.min(o.wide, o.deep), over = Math.max(0, Math.abs(q[1]) - o.half);
      return (1 - Math.hypot(q[0] / o.wide, q[2] / o.deep, over / thin)) * thin > 0.02;
    })).length / now.length;
    const top = place[c.joints[0]][1], middle = y[y.length >> 1], under = y.filter(x => x < -0.02).length / y.length;
    // Half of it lower than the band, or flat on the ground when the band is there itself; thin ends may dip in.
    check(middle < Math.max(top, 0.15) && under < 0.1 && sunk < 0.1, `${who} ${c.name} ${name} ${seed}: middle of the hair ${(middle * 100).toFixed(0)} cm up, band ${(top * 100).toFixed(0)} cm, ${(under * 100).toFixed(0)} % more than 2 cm under the ground, ${(sunk * 100).toFixed(0)} % in back or pack`);
  }
}
console.warn(bad ? `${bad} FAILED` : 'all well');
process.exitCode = bad ? 1 : 0;
