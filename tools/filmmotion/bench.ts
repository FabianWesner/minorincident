// What a crowd costs: node --import tsx tools/filmmotion/bench.ts [figures]
import { tools } from './core/actions';
import type { Character } from './cast';
import { Puppet } from './core/puppet';
import { World } from './core/world';
import { make } from './load';

const n = Number(process.argv[2] ?? 40), dt = 1 / 60, kinds: Character[] = ['zombie', 'zombie', 'zombie', 'resident', 'zombie', 'zombie', 'heroine', 'alpha'];
const crowd = (what: string) => Array.from({ length: n }, (_, k) => {
  const w = new World(), who = kinds[k % kinds.length], p = new Puppet(make(who, w, undefined, k + 1));
  if (what !== 'mixed') return { p, what };
  return { p, what: ['walk', 'walk', 'stand', 'strike', 'walk', 'fall', 'walk', 'corpse'][k % 8] };
});
for (const full of process.argv[3] ? [process.argv[3]] : ['stand', 'walk', 'strike', 'fall', 'corpse', 'mixed', 'far walk', 'far stand', 'far strike', 'far mixed']) {
  const far = full.startsWith('far '), what = full.replace('far ', ''), all = crowd(what), times: number[] = [];
  for (const a of all) a.p.f.far = far;
  for (let k = 0; k < 720; k++) {
    for (const [j, { p, what }] of all.entries()) {
      const t = k + j * 13;
      if (what === 'walk' && !p.goal) p.goal = { x: Math.sin(t) * 8, z: Math.cos(t * 1.7) * 8, run: j % 5 === 0 };
      if (what === 'strike' && t % 75 === 0) { p.tool = p.f.sheet.single ? tools.none : tools.bat; p.strike(!p.f.sheet.single ? 'forehand' : p.f.sheet.heavy ? 'slam' : 'claw'); }
      if (what === 'fall' && t % 260 === 0) p.f.fall(Math.sin(t), Math.cos(t));
      if (what === 'corpse' && k === 5) p.f.die(0.4, 0.3);
    }
    const t0 = performance.now();
    for (const { p } of all) p.tick(dt);
    if (k > 240) times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length, q = (x: number) => times[Math.floor(x * (times.length - 1))];
  console.warn(full.padEnd(10), `${n} figures: mean ${mean.toFixed(2)} ms, 95% ${q(0.95).toFixed(2)} ms, worst ${q(1).toFixed(2)} ms, per figure ${(mean / n).toFixed(4)} ms`);
}
