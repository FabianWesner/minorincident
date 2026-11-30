/**
 * Simulation fingerprint for behaviour-neutral refactors (cleanup program phases 1-2).
 *
 * Runs every level natively on both quality tiers with two inputs (empty input for a fixed tick count, and the
 * deterministic complete bot for a bounded time) and records the full state hash every `--every` ticks.
 *   record:  npx tsx tools/sim-runner/fingerprint.ts --out test-results/sim-fingerprint/base.json
 *   compare: npx tsx tools/sim-runner/fingerprint.ts --compare test-results/sim-fingerprint/base.json
 * Compare exits 1 and names the first diverging (level, tier, input, tick) for each case.
 * Options: --levels L1,L4  --tiers high,low  --inputs empty,complete  --ticks 1800  --seconds 240  --every 120
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { emptyInput } from '../../src/input/InputFrame';
import { stateHash } from '../../src/sim/world/stateHash';
import type { SimWorld } from '../../src/sim/world/SimWorld';
import { loadLevel, runLevel, type RunnerLevel } from './levels';

type Row = { tick: number; hash: string };
type Case = { level: RunnerLevel; tier: 'high' | 'low'; input: 'empty' | 'complete'; rows: Row[]; outcome?: string };

const { values } = parseArgs({ options: {
  levels: { type: 'string', default: 'L1,L2,L3,L4,L5,L6,L7,L8,L9,L10' },
  tiers: { type: 'string', default: 'high,low' },
  inputs: { type: 'string', default: 'empty,complete' },
  ticks: { type: 'string', default: '1800' },
  seconds: { type: 'string', default: '240' },
  every: { type: 'string', default: '120' },
  seed: { type: 'string', default: '1' },
  out: { type: 'string' },
  compare: { type: 'string' },
} });

const every = Number(values.every), seed = Number(values.seed);
const sample = (world: SimWorld, rows: Row[]) => { if (world.tick % every === 0) rows.push({ tick: world.tick, hash: stateHash(world.getState()) }); };

async function runCase(level: RunnerLevel, tier: 'high' | 'low', input: 'empty' | 'complete'): Promise<Case> {
  const rows: Row[] = [];
  if (input === 'empty') {
    const world = await loadLevel(level, seed, undefined, 0, { quality: tier });
    try {
      rows.push({ tick: world.tick, hash: stateHash(world.getState()) });
      for (let i = 0; i < Number(values.ticks); i++) { world.applyInput(emptyInput(), 'keyboard'); world.update(); sample(world, rows); }
    } finally { world.dispose(); }
    return { level, tier, input, rows };
  }
  const report = await runLevel(level, 'complete', seed, Number(values.seconds), undefined, undefined, undefined, 0, {
    quality: tier,
    beforeBegin(world) {
      const update = world.update.bind(world);
      world.update = (...args) => { update(...args); sample(world, rows); };
    },
  });
  return { level, tier, input, rows, outcome: report.outcome };
}

const cases: Case[] = [];
for (const level of values.levels!.split(',') as RunnerLevel[])
  for (const tier of values.tiers!.split(',') as ('high' | 'low')[])
    for (const input of values.inputs!.split(',') as ('empty' | 'complete')[]) {
      const started = Date.now();
      const c = await runCase(level, tier, input);
      cases.push(c);
      console.log(`[fingerprint] ${level} ${tier} ${input}: ${c.rows.length} samples, last tick ${c.rows.at(-1)?.tick}${c.outcome ? `, ${c.outcome}` : ''} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    }

if (values.out) {
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, JSON.stringify({ seed, every, ticks: Number(values.ticks), seconds: Number(values.seconds), cases }) + '\n');
  console.log(`[fingerprint] wrote ${values.out}`);
}

if (values.compare) {
  const base = JSON.parse(readFileSync(values.compare, 'utf8')) as { cases: Case[] };
  let diverged = 0, compared = 0;
  for (const c of cases) {
    const b = base.cases.find(x => x.level === c.level && x.tier === c.tier && x.input === c.input);
    if (!b) { console.log(`[fingerprint] ${c.level} ${c.tier} ${c.input}: no baseline case`); diverged++; continue; }
    compared++;
    const expected = new Map(b.rows.map(r => [r.tick, r.hash]));
    const first = c.rows.find(r => expected.has(r.tick) && expected.get(r.tick) !== r.hash);
    const lengthDiff = b.rows.length !== c.rows.length;
    if (first || lengthDiff) { diverged++; console.log(`[fingerprint] DIVERGED ${c.level} ${c.tier} ${c.input}: first tick ${first?.tick ?? 'length'} (${b.rows.length} vs ${c.rows.length} samples)`); }
  }
  console.log(`[fingerprint] ${compared - diverged}/${cases.length} cases identical`);
  if (diverged) process.exitCode = 1;
}
