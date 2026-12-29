// How a round belly goes on when its owner stops: node --import tsx tools/filmmotion/life/belly.ts bloated resident-a
import { readFileSync } from 'node:fs';
import { steer } from '../cases';
import { load, make } from '../load';
import { find } from '../recipes';
import { Life } from './life';
import { World } from '../core/world';
for (const who of process.argv.slice(2)) {
  load(who); const raw = readFileSync(find(who).file), spec = JSON.parse(JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()).scenes[0].extras.life), f = make(who, new World()), life = new Life(f, who, spec);
  const own = spec.blobs.filter((b: { name: string }) => /belly|lap$|flankL$/.test(b.name)), rows: Record<string, number[][]> = {};
  for (let k = 0; k < 11 * 60; k++) {
    const t = k / 60, v = t < 1 ? 0 : t < 4 ? 0.9 : t < 7 ? 0 : t < 8.5 ? f.sheet.speed.run : 0;
    steer(f, 1 / 60, 0, v, 0); f.tick(1 / 60); life.tick(1 / 60);
    for (const b of own) (rows[b.name] ??= []).push(Array.from(life.parts.move.subarray(b.joint * 3, b.joint * 3 + 3)));
  }
  for (const b of own) {
    const r = rows[b.name], rest = [0, 1, 2].map(c => r.slice(-6).reduce((n, v) => n + v[c], 0) / 6), off = r.map(v => Math.hypot(...v.map((x, c) => x - rest[c])) * 100), span = (a: number, z: number) => [0, 1, 2].map(c => { const s = r.slice(a * 60, z * 60).map(v => v[c] * 100); return (Math.max(...s) - Math.min(...s)).toFixed(1); }).join('/');
    const calm = (from: number, to: number) => { let last = from * 60; for (let k = last; k < to * 60; k++) if (off[k] > 0.8) last = k; return (last / 60 - from).toFixed(2); };
    const turns = r.slice(240, 420).map(v => v[2] - rest[2]).filter((v, i, l) => i && Math.sign(v) !== Math.sign(l[i - 1])).length;
    console.log(`${who} ${b.name}: walking side/up/ahead ${span(2, 4)} cm, running ${span(7.5, 8.5)} cm; after the stop at most ${Math.max(...off.slice(240, 420)).toFixed(1)} cm off, below 0.8 cm after ${calm(4, 7)} s (${turns} turns), after the run ${Math.max(...off.slice(510)).toFixed(1)} cm, ${calm(8.5, 11)} s`);
  }
}
