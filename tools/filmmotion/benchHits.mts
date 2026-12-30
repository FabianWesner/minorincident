// node --import tsx tools/filmmotion/benchHits.mts /path/to/range5
import { prepare } from './crowd/street/cloud';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { FollowThrough } from './crowd/street/followThrough';
import type { Doll, ContactModel } from './crowd/street/meeting';
import type { Touch } from './core/touch';
const path = process.argv[2],
  folder = dirname(path),
  prefix = basename(path);
const models = new Map<string, { s: Doll['figure']['s']; cloth: ContactModel['cloth'] }>();
type Sample = { who: string; local: number[]; hip: number[]; mode: string };
function doll(o: Sample) {
  if (!models.has(o.who)) models.set(o.who, JSON.parse(readFileSync(path + '.' + o.who + '.mesh', 'utf8')));
  const m = models.get(o.who)!;
  const d = {
    figure: { mode: o.mode, skin: { local: new Float64Array(o.local), hip: o.hip }, s: m.s, sheet: {} },
    contactModel: { cloth: m.cloth },
  } as unknown as Doll;
  prepare(d);
  return d;
}
const contacts = readdirSync(folder)
  .filter(f => f.startsWith(prefix + '-') && f.endsWith('.json'))
  .flatMap(file => {
    const cases: { a: Sample; b: Sample; touch: Touch }[] = JSON.parse(readFileSync(join(folder, file), 'utf8'));
    return cases.map(({ a, b, touch }) => {
      const source = doll(a),
        target = doll(b),
        arc = new FollowThrough();
      return () => arc.pose(source, target, touch.from, { ...touch });
    });
  });
if (!contacts.length) throw Error('No contacts');
for (const n of [1, 3]) {
  const times: number[] = [];
  for (let round = -5; round < 20; round++)
    for (let i = 0; i < contacts.length; i++) {
      const start = performance.now();
      for (let j = 0; j < n; j++) contacts[(i + j) % contacts.length]();
      if (round >= 0) times.push(performance.now() - start);
    }
  times.sort((a, b) => a - b);
  console.log(n, 'contacts per picture, ms p50 p95 p99 max', ...[0.5, 0.95, 0.99, 1].map(p => times[Math.ceil(p * times.length) - 1].toFixed(3)));
}
