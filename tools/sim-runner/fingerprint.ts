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
import { emptyInput } from '../../src/core/InputFrame';
import { createHash } from 'node:crypto';
import { canonicalJson, stateHash } from '../../src/sim/world/stateHash';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { runLevel, type RunnerLevel } from './levels';
import { loadLevel } from './load';
import { firstLevel, levelNumber } from '../../src/sim/level/level';

type Row = { tick: number; hash: string; full?: string };
type Input = 'empty' | 'complete' | 'retry';
type Case = { level: RunnerLevel; tier: 'high' | 'low'; input: Input; rows: Row[]; outcome?: string };

const { values } = parseArgs({
  options: {
    levels: { type: 'string', default: 'L1,L2,L3,L4,L5,L6,L7,L8,L9,L10' },
    tiers: { type: 'string', default: 'high,low' },
    inputs: { type: 'string', default: 'empty,complete,retry' },
    'retry-at': { type: 'string', default: '3000' },
    ticks: { type: 'string', default: '1800' },
    seconds: { type: 'string', default: '240' },
    every: { type: 'string', default: '120' },
    seed: { type: 'string', default: '1' },
    out: { type: 'string' },
    compare: { type: 'string' },
    'strict-full': { type: 'boolean', default: false },
    'tiers-equal': { type: 'boolean', default: false },
  },
});

const every = Number(values.every),
  seed = Number(values.seed);
const expectedFirstPosition = 1 + Number(process.env.LEVEL_POSITION_OFFSET ?? 0) + Number(process.env.LEVEL_ORDER_PAD === '1');
if (levelNumber(firstLevel()) !== expectedFirstPosition)
  throw new Error(`Campaign perturbations did not reach the shared order: first level number is ${levelNumber(firstLevel())}, expected ${expectedFirstPosition}`);
/** stateHash covers the core state; `full` digests every getState() key (level controllers, AI, pursuit) as well. */
const row = (world: SimWorld): Row => {
  const state = world.getState();
  return { tick: world.tick, hash: stateHash(state), full: createHash('sha256').update(canonicalJson(state)).digest('hex').slice(0, 16) };
};
const sample = (world: SimWorld, rows: Row[]) => {
  if (world.tick % every === 0) rows.push(row(world));
};

async function runCase(level: RunnerLevel, tier: 'high' | 'low', input: Input): Promise<Case> {
  const rows: Row[] = [];
  if (input === 'empty') {
    const world = await loadLevel(level, seed, undefined, 0, { quality: tier });
    try {
      rows.push(row(world));
      for (let i = 0; i < Number(values.ticks); i++) {
        world.applyInput(emptyInput(), 'keyboard');
        world.update();
        sample(world, rows);
      }
    } finally {
      world.dispose();
    }
    return { level, tier, input, rows };
  }
  const report = await runLevel(level, 'complete', seed, Number(values.seconds), undefined, undefined, undefined, 0, {
    quality: tier,
    beforeBegin(world) {
      const update = world.update.bind(world);
      // retry: the courier dies once at --retry-at, so checkpoint restore / respawn paths are covered.
      const retryAt = input === 'retry' ? Number(values['retry-at']) : -1;
      world.update = (...args) => {
        update(...args);
        if (world.tick === retryAt) {
          const player = world.entities.get(1);
          if (player) player.health.current = 0;
        }
        sample(world, rows);
      };
    },
  });
  return { level, tier, input, rows, outcome: report.outcome };
}

const cases: Case[] = [];
for (const level of values.levels!.split(',') as RunnerLevel[])
  for (const tier of values.tiers!.split(',') as ('high' | 'low')[])
    for (const input of values.inputs!.split(',') as Input[]) {
      const started = Date.now();
      const c = await runCase(level, tier, input);
      cases.push(c);
      console.log(
        `[fingerprint] ${level} ${tier} ${input}: ${c.rows.length} samples, last tick ${c.rows.at(-1)?.tick}${c.outcome ? `, ${c.outcome}` : ''} (${((Date.now() - started) / 1000).toFixed(1)} s)`,
      );
    }

if (values.out) {
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(
    values.out,
    JSON.stringify({
      seed,
      every,
      ticks: Number(values.ticks),
      seconds: Number(values.seconds),
      platform: { node: process.version, arch: process.arch, os: process.platform },
      cases,
    }) + '\n',
  );
  console.log(`[fingerprint] wrote ${values.out}`);
}

if (values.compare) {
  const base = JSON.parse(readFileSync(values.compare, 'utf8')) as { cases: Case[] };
  let diverged = 0,
    compared = 0;
  const fullOnly: string[] = [];
  for (const c of cases) {
    const b = base.cases.find(x => x.level === c.level && x.tier === c.tier && x.input === c.input);
    if (!b) {
      console.log(`[fingerprint] ${c.level} ${c.tier} ${c.input}: no baseline case`);
      diverged++;
      continue;
    }
    compared++;
    const expected = new Map(b.rows.map(r => [r.tick, r.hash]));
    const expectedFull = new Map(b.rows.map(r => [r.tick, r.full]));
    const first = c.rows.find(r => expected.has(r.tick) && expected.get(r.tick) !== r.hash);
    const firstFull = c.rows.find(r => expectedFull.get(r.tick) !== undefined && expectedFull.get(r.tick) !== r.full);
    if (!first && firstFull) fullOnly.push(`${c.level} ${c.tier} ${c.input}@${firstFull.tick}`);
    const lengthDiff = b.rows.length !== c.rows.length;
    if (first || lengthDiff) {
      diverged++;
      console.log(
        `[fingerprint] DIVERGED ${c.level} ${c.tier} ${c.input}: first tick ${first?.tick ?? 'length'} (${b.rows.length} vs ${c.rows.length} samples)`,
      );
    }
  }
  console.log(`[fingerprint] ${compared - diverged}/${cases.length} cases identical`);
  // The full digest also covers controller/AI snapshot shape; a schema-only change (field removed) moves it without
  // moving the simulation. Report it separately; it fails only with --strict-full.
  if (fullOnly.length) console.log(`[fingerprint] full-state digest differs (core identical): ${fullOnly.join(', ')}`);
  if (fullOnly.length && values['strict-full']) process.exitCode = 1;
  if (diverged) process.exitCode = 1;
}

// --tiers-equal: LOW and HIGH must run the same gameplay simulation (tier unification, lane J): every (level, input, tick)
// core hash of the low case equals the high case.
if (values['tiers-equal']) {
  let unequal = 0;
  for (const low of cases.filter(c => c.tier === 'low')) {
    const high = cases.find(c => c.tier === 'high' && c.level === low.level && c.input === low.input);
    if (!high) continue;
    const byTick = new Map(high.rows.map(r => [r.tick, r.hash]));
    const first = low.rows.find(r => byTick.has(r.tick) && byTick.get(r.tick) !== r.hash);
    if (first || low.rows.length !== high.rows.length) {
      unequal++;
      console.log(`[fingerprint] TIERS DIFFER ${low.level} ${low.input}: first tick ${first?.tick ?? 'length'}`);
    }
  }
  console.log(`[fingerprint] tiers-equal: ${unequal ? `${unequal} case(s) differ` : 'all cases equal'}`);
  if (unequal) process.exitCode = 1;
}
