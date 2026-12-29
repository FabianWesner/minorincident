/**
 * combat-body receipt: the deterministic complete bot (seed 1) per level, with the share of sim update time spent in the
 * body-damage path (BodyDamage.contact/resolve/char: zone, sever, records) and the counts of what it produced.
 *   npx tsx tools/qa/combat-body-run.ts [--levels L1,L7] [--out test-results/combat-body/run.json]
 * The share is an upper bound on the branch's tick cost (the other hooks are single property reads). Exit 1 when a level
 * is not completed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';
import { runLevel, runnerLevels, type RunnerLevel } from '../sim-runner/levels';
import { BodyDamage } from '../../src/sim/combat/BodyDamage';
import { SimWorld } from '../../src/sim/root/SimWorld';

const { values } = parseArgs({
  options: { levels: { type: 'string', default: runnerLevels.join(',') }, out: { type: 'string', default: 'test-results/combat-body/run.json' } },
});
const clock = { update: 0, body: 0, depth: 0 };
const counts = { resolved: 0, severed: 0, heads: 0, charred: 0, downedRecords: 0, falls: 0, wallContacts: 0, bodyContacts: 0 };
function timed<K extends 'contact' | 'resolve' | 'char' | 'falls'>(key: K): void {
  const original = BodyDamage.prototype[key] as (...args: unknown[]) => unknown;
  (BodyDamage.prototype as unknown as Record<K, (...args: unknown[]) => unknown>)[key] = function (this: BodyDamage, ...args: unknown[]) {
    const t = performance.now();
    try {
      return original.apply(this, args);
    } finally {
      clock.body += performance.now() - t;
    }
  };
}
timed('contact');
timed('resolve');
timed('char');
timed('falls');
const update = SimWorld.prototype.update;
const listened = new WeakSet<SimWorld>();
SimWorld.prototype.update = function (this: SimWorld) {
  if (!listened.has(this)) {
    listened.add(this);
    this.events.on('combat.resolved', e => {
      if (e.type !== 'combat.resolved') return;
      counts.resolved++;
      if (e.headLost) counts.heads++;
      if (e.charred) counts.charred++;
      if (e.outcome === 'downed') counts.downedRecords++;
      if (e.fall) counts.falls++;
      if (e.fall?.contact?.kind === 'wall') counts.wallContacts++;
      if (e.fall?.contact?.kind === 'body') counts.bodyContacts++;
    });
    this.events.on('body.severed', () => void counts.severed++);
  }
  const t = performance.now();
  update.call(this);
  clock.update += performance.now() - t;
};

const rows = [];
let failed = false;
for (const level of values.levels!.split(',') as RunnerLevel[]) {
  clock.update = clock.body = 0;
  for (const k of Object.keys(counts) as (keyof typeof counts)[]) counts[k] = 0;
  const report = await runLevel(level, 'complete', 1);
  const row = {
    level,
    completed: report.completed,
    outcome: report.outcome,
    time: report.time,
    deaths: report.deaths,
    updateMs: Math.round(clock.update),
    bodyMs: Math.round(clock.body * 10) / 10,
    bodyShare: clock.update ? Math.round((clock.body / clock.update) * 10000) / 100 : 0,
    ...counts,
  };
  rows.push(row);
  console.log(JSON.stringify(row));
  if (!report.completed) failed = true;
}
mkdirSync(dirname(values.out!), { recursive: true });
writeFileSync(values.out!, JSON.stringify(rows, null, 2) + '\n');
process.exitCode = failed ? 1 : 0;
