// The hand against its forearm, tick by tick, without browser and graphics card: node --import tsx tools/filmqa/native-wrist.ts SOURCE GLBS [figures]
// 48 pushes (4 ways, 3 strengths, 4 moments) from the push until 1.5 s after he stands, and 6 deaths. bend = angle between forearm and hand, roll = turn of the hand round the forearm's line, 0 = as built.
// A human wrist bends to about 90 and rolls (with the forearm) about 90 each way. Beyond bend 100 or roll 120 the hand looks broken. "for" = longest time without a pause; step = largest change of the hand against the forearm in one tick.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Figure as Body } from '../filmmotion/core/figure';
import type { Puppet as Driver } from '../filmmotion/core/puppet';
const [src, glbs, whos = 'heroine,resident,zombie,alpha'] = process.argv.slice(2), load = (f: string) => import(pathToFileURL(join(src, 'tools/filmmotion', f)).href);
const { sheetOf } = await load('cast.ts'), { Figure } = await load('core/figure.ts'), { calm } = await load('core/gait.ts'), { Puppet } = await load('core/puppet.ts'), { World } = await load('core/world.ts'), { readGlb, skeletonOf } = await load('measure.ts'), { B } = await load('core/skeleton.ts');
const dt = 1 / 60, deg = 180 / Math.PI;
for (const who of whos.split(',')) {
  const s = skeletonOf(readGlb(join(glbs, who + '.glb')), sheetOf(who).kg), all: Record<string, { bend: number; roll: number; long: number; step: number; at: string }[]> = { lying: [], 'getting up': [], after: [], dead: [] };
  const go = (name: string, act: (f: Body, p: Driver) => void, m: number, dead = false) => {
    const f = new Figure(s, sheetOf(who), new World(), 1, calm(-8, -9, 0.4)), p = new Puppet(f); for (let k = 0; k < 36 + m * 7; k++) p.tick(dt); act(f, p);
    const got: Record<string, { bend: number; roll: number; long: number; step: number; at: string }> = {}, run = [0, 0], was: number[][] = []; let up = 0, begun = 0;
    for (let k = 1; k < 700 && up < 90; k++) {
      p.tick(dt); if (f.mode === 'rise') begun ||= k; if (f.mode === 'up' && begun) up++; if (f.mode === 'up' && !begun) continue;
      const part = dead ? 'dead' : f.mode === 'fall' ? 'lying' : f.mode === 'rise' ? 'getting up' : 'after', g = (got[part] ??= { bend: 0, roll: 0, long: 0, step: 0, at: '' });
      for (const i of [0, 1]) {
        const a = f.shown.subarray(B.fore[i] * 4, B.fore[i] * 4 + 4), b = f.shown.subarray(B.hand[i] * 4, B.hand[i] * 4 + 4), [x, y, z, w] = [-a[0], -a[1], -a[2], a[3]];
        const q = [w * b[0] + x * b[3] + y * b[2] - z * b[1], w * b[1] - x * b[2] + y * b[3] + z * b[0], w * b[2] + x * b[1] - y * b[0] + z * b[3], w * b[3] - x * b[0] - y * b[1] - z * b[2]];
        const bend = 2 * Math.acos(Math.min(1, Math.hypot(q[1], q[3]))) * deg; let roll = 2 * Math.atan2(q[1], q[3]) * deg; roll = Math.abs(roll > 180 ? roll - 360 : roll < -180 ? roll + 360 : roll); if (bend > 165) roll = 0; // folded in half: no roll to tell
        run[i] = bend > 100 || roll > 120 ? run[i] + 1 : 0; g.long = Math.max(g.long, run[i] * dt); g.bend = Math.max(g.bend, bend); if (roll > g.roll) { g.roll = roll; g.at = `${name}, ${'LR'[i]}, ${(k * dt).toFixed(2)} s${begun ? `, rise+${k - begun}` : ''}`; }
        if (was[i]) g.step = Math.max(g.step, 2 * Math.acos(Math.min(1, Math.abs(q.reduce((r, v, c) => r + v * was[i][c], 0)))) * deg); was[i] = q;
      }
    }
    for (const [n, g] of Object.entries(got)) all[n].push(g);
  };
  for (const [n, r, a] of [['front', 0, -1], ['back', 0, 1], ['left', 1, 0], ['right', -1, 0]] as const) { const x = a * Math.sin(0.4) + r * Math.cos(0.4), z = a * Math.cos(0.4) - r * Math.sin(0.4);
    for (const power of [1.8, 2.4, 3]) for (let m = 0; m < 4; m++) go(`${n} ${power} m${m}`, (_f, p) => p.shove(x, z, power), m);
    go(`die ${n}`, f => f.die(x, z), 0, true); }
  for (const m of [0, 2]) go(`Die m${m}`, f => f.die(), m, true);
  console.log(who); const med = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1];
  for (const [n, a] of Object.entries(all)) { const top = a.reduce((x, y) => (y.roll > x.roll ? y : x)); console.log(`  ${n.padEnd(11)} broken ${a.filter(g => g.long > 0).length} of ${a.length}, longer than 0.1 s ${a.filter(g => g.long > 0.1).length}, for ${Math.max(...a.map(g => g.long)).toFixed(2)} s | bend median ${med(a.map(g => g.bend)).toFixed(0)} most ${Math.max(...a.map(g => g.bend)).toFixed(0)} | roll median ${med(a.map(g => g.roll)).toFixed(0)} most ${top.roll.toFixed(0)} (${top.at}) | step most ${Math.max(...a.map(g => g.step)).toFixed(0)}`); }
}
