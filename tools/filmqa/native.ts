// Early warning without browser and graphics card: the motion code alone, four figures, flat ground, no hair or cloth. node --import tsx tools/filmqa/native.ts SOURCE GLBS [figures]
// SOURCE = folder of a version with tools/filmmotion in it (git archive COMMIT tools/filmmotion tools/filmlab | tar x -C SOURCE), GLBS = folder with FIGURE.glb.
// Deaths: highest hand in cm at 0.7, 1.5, 3 s. Dead hand: number of 72 deaths with a hand inside a leg (closer to its middle than 0.05 of the height), and the highest hand at rest.
// Jumps: hand, foot or head more than 6 cm further in one tick than in the ticks beside it. Passes: while getting up, how deep the round hand goes into shin or foot, measured with the thickness the motion code itself uses (feet count as thick as shins). It says nothing about looks.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ActionName } from '../filmmotion/core/actions';
import type { Figure as Body } from '../filmmotion/core/figure';
import type { Puppet as Driver } from '../filmmotion/core/puppet';
const [src, glbs, whos = 'heroine,resident,zombie,alpha'] = process.argv.slice(2), load = (f: string) => import(pathToFileURL(join(src, 'tools/filmmotion', f)).href);
const { sheetOf } = await load('cast.ts'), { Figure } = await load('core/figure.ts'), { calm } = await load('core/gait.ts'), { Puppet } = await load('core/puppet.ts'), { World } = await load('core/world.ts'), { readGlb, skeletonOf } = await load('measure.ts'), { B } = await load('core/skeleton.ts');
const dt = 1 / 60, far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const seg = (p: number[], a: number[], b: number[]) => { const d = [0, 1, 2].map(i => b[i] - a[i]), l = d.reduce((s, v) => s + v * v, 0) || 1, t = Math.max(0, Math.min(1, d.reduce((s, v, i) => s + v * (p[i] - a[i]), 0) / l)); return far(p, a.map((v, i) => v + d[i] * t)); };
type Do = (o: { f: Body; p: Driver }, dir: (right: number, ahead: number) => [number, number], k: number) => unknown;
for (const who of whos.split(',')) {
  const s = skeletonOf(readGlb(join(glbs, who + '.glb')), sheetOf(who).kg);
  const make = (ticks: number, seed = 1, x = 0, z = 0, yaw = 0) => { const f = new Figure(s, sheetOf(who), new World(), seed, calm(x, z, yaw)), p = new Puppet(f); for (let k = 0; k < ticks; k++) p.tick(dt); return { f, p, at: (n: string) => [...f.skin.place[f.s.joints.indexOf(n)]].slice(0, 3) as number[] }; };
  const H = make(1).at('head')[1] * 1.12, hand = (at: (n: string) => number[], c: string) => { const w = at('hand' + c), e = at('foreArm' + c); return w.map((v, i) => v + (v - e[i]) * 0.3); };
  const say: string[] = [];
  for (const [name, die] of [['Die', (f: Body) => f.die()], ['head off', (f: Body) => f.cut(B.head)], ['back', (f: Body) => f.die(0, -1)], ['front', (f: Body) => f.die(0, 1)], ['left', (f: Body) => f.die(1, 0)], ['right', (f: Body) => f.die(-1, 0)]] as const) {
    const rows: number[][] = [[], [], []];
    for (let m = 0; m < 10; m++) { const o = make(30 + m * 5); die(o.f); [42, 48, 90].forEach((n, i) => { for (let k = 0; k < n; k++) o.p.tick(dt); rows[i].push(Math.max(o.at('handL')[1], o.at('handR')[1]) * 100); }); }
    say.push(`${name} ${rows.map(r => `${Math.min(...r).toFixed(0)}-${Math.max(...r).toFixed(0)}`).join(' / ')}`);
  }
  let inside = 0, top = 0, topAt = '';
  for (let k = 0; k < 8; k++) for (const power of [0.8, 1, 1.2]) for (let m = 0; m < 3; m++) {
    const o = make(42 + m * 8), a = (k * Math.PI) / 4; o.f.die(Math.sin(a) * power, Math.cos(a) * power); for (let i = 0; i < 240; i++) o.p.tick(dt);
    let near = 9; for (const c of ['L', 'R']) { const h = hand(o.at, c); if (h[1] > top) { top = h[1]; topAt = `${k * 45} deg, power ${power}, moment ${m}`; } for (const [p, q] of [['legL', 'kneeL'], ['kneeL', 'footL'], ['legR', 'kneeR'], ['kneeR', 'footR']]) near = Math.min(near, seg(h, o.at(p), o.at(q)) / H); }
    if (near < 0.05) inside++;
  }
  let jumps = 0, most = 0, mostAt = ''; const pass: string[] = [];
  for (const [side, x, z] of [['front', 0, -1], ['back', 0, 1], ['left', 1, 0], ['right', -1, 0]] as const) {
    let close = 0, closeAt = 'never', deep = 0;
    for (const power of [1.8, 3]) for (let m = 0; m < 4; m++) {
      const o = make(30 + m * 11), J = ['handL', 'handR', 'footL', 'footR', 'head'], way: number[][] = J.map(() => []); let was = J.map(o.at), up = -1, now = 0; o.p.shove(x, z, power);
      for (let k = 0; k < 400; k++) {
        o.p.tick(dt); const p = J.map(o.at); p.forEach((q, i) => way[i].push(far(q, was[i]) * 100)); was = p;
        const mode = o.f.mode as string; if (mode === 'rise' && up < 0) up = k;
        if (up < 0 || k - up > 200) continue;
        now = 0; for (const c of ['L', 'R']) { const h = hand(o.at, c); for (const g of ['L', 'R']) for (const [a, b] of [['knee', 'foot'], ['foot', 'toe']]) { const d = (s.radius[B.hand[0]] + s.radius[B.shin[0]] - seg(h, o.at(a + g), o.at(b + g))) * 100; if (d > 3) now = 1; if (d > close) { close = d; closeAt = `hand${c} at ${a}${g}, ${((k - up) * dt).toFixed(2)} s after he starts, power ${power}, moment ${m}`; } } }
        deep += now;
      }
      way.forEach((w, i) => w.forEach((v, k) => { if (k < 48) return; if (v - Math.max(w[k - 1], w[k + 1] ?? 0) > 6) jumps++; if (v > most) { most = v; mostAt = `${J[i]} ${(k * dt).toFixed(2)} s, ${side} ${power}, moment ${m}`; } }));
    }
    pass.push(`${side} ${close.toFixed(1)} cm (${closeAt}); longer than 3 cm: ${(deep / 8 * dt).toFixed(2)} s per time`);
  }
  // The same action at 0, 0 heading 0.4 and somewhere else on flat ground, with the same and with another heading: a goal, elbow side or hand turn left at its default pulls towards the middle of the world or towards north.
  const apart: string[][] = [[], []], none: Do = () => 0, walks: Do = (o, dir) => (o.p.stick = dir(0, 1)), blow = (n: ActionName): [string, Do, Do] => [n, o => { o.p.strike(n); if (o.f.mode === 'up' && !o.f.actor.name) throw new Error('no blow ' + n); }, none];
  const spot = (x: number, z: number, yaw: number) => { const sn = Math.sin(yaw), cs = Math.cos(yaw), o = make(30, 1, x, z, yaw); return { o, dir: (r: number, f: number): [number, number] => [f * sn + r * cs, f * cs - r * sn], own: (n: string) => { const q = o.at(n), a = q[0] - x, b = q[2] - z; return [a * cs - b * sn, q[1], a * sn + b * cs]; } }; };
  for (const [name, act, each] of [
    ...[['front', 0, -1], ['back', 0, 1], ['left', 1, 0], ['right', -1, 0]].map<[string, Do, Do]>(([n, x, z]) => [String(n), (o, dir) => o.p.shove(...dir(x as number, z as number), 1.8), none]), ['die', (o, dir) => o.f.die(...dir(0, 1)), none], ['arm off', o => o.f.cut(B.fore[0]), none],
    ['leg off, crawl', o => o.f.cut(B.shin[0]), walks], ['walk', none, walks], ['turn', none, (o, dir, k) => (o.p.stick = dir(0, k < 120 ? 1 : -1))], ...(['forehand', 'overhead', 'shove', 'claw', 'bite', 'slam'] as const).map(blow),
  ] as [string, Do, Do][]) {
    const all = [spot(0, 0, 0.4), spot(-20, -22, 0.4), spot(-20, -22, 2.2)], J = s.joints.filter((n: string) => n !== 'root'), from = J.map(all[0].own), worst = [0, 0], at = ['', '']; let moved = 0;
    for (const w of all) act(w.o, w.dir, 0);
    for (let k = 0; k < 420; k++) {
      for (const w of all) { each(w.o, w.dir, k); w.o.p.tick(dt); }
      J.forEach((j: string, i: number) => { const p = all[0].own(j); moved = Math.max(moved, far(p, from[i])); [1, 2].forEach(n => { const d = far(p, all[n].own(j)) * 100; if (d > worst[n - 1]) { worst[n - 1] = d; at[n - 1] = `${j} ${(k * dt).toFixed(2)} s`; } }); });
    }
    if (moved < 0.15) throw new Error(`${who} ${name}: nothing moved`);
    worst.forEach((w, n) => { if (w > 3) apart[n].push(`${name} ${w.toFixed(0)} cm (${at[n]})`); });
  }
  console.log(`${who}, ${H.toFixed(2)} m\n  deaths 0.7/1.5/3 s: ${say.join('; ')}\n  at rest: ${inside} of 72 with a hand inside a leg, highest hand ${(top * 100).toFixed(0)} cm (${topAt})\n  getting up: ${jumps} jumps, furthest ${most.toFixed(0)} cm (${mostAt})\n  hand into shin or foot: ${pass.join('\n    ')}\n  same action differs at another place: ${apart[0].join('; ') || 'no'}\n  and with another heading: ${apart[1].join('; ') || 'no'}`);
}
