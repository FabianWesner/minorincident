/**
 * Simulation fingerprint for behaviour-neutral refactors (cleanup program phases 1-2).
 *
 * Runs every level natively with three inputs (empty input for a fixed tick count, the deterministic complete bot for a
 * bounded time, and the bot with one death at --retry-at) and records the full state hash every `--every` ticks.
 *   record:  npx tsx tools/sim-runner/fingerprint.ts --out test-results/sim-fingerprint/base.json
 *   compare: npx tsx tools/sim-runner/fingerprint.ts --compare test-results/sim-fingerprint/base.json
 * Compare exits 1 and names the first diverging (level, tier, input, tick) for each case.
 * Options: --levels L1,L4  --tiers high,low  --inputs empty,complete  --ticks 1800  --seconds 240  --every 120  --jobs 3
 *
 * Tiers are labels only (PO: LOW and HIGH never differ in gameplay; the runner never hands the label to the simulation,
 * guarded by tests/shared/tier-accessor.test.ts). So the simulation runs ONCE per (level, input) and its rows are
 * reported under every requested tier label; the file format and the case order are unchanged. `--each-tier` runs every
 * tier separately as before (with --tiers-equal it proves the labels still produce identical hashes).
 * `--jobs N` runs the (level, input) units in N child processes; the output is identical to a sequential run.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { emptyInput } from '../../src/core/InputFrame';
import { createHash } from 'node:crypto';
import { canonicalJson, stateHash } from '../../src/sim/world/stateHash';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { runLevel, type RunnerLevel } from './levels';
import { loadLevel } from './load';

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
    'each-tier': { type: 'boolean', default: false },
    jobs: { type: 'string', default: '1' },
    // Internal: a --jobs child runs its units and writes their cases here instead of reporting.
    'unit-out': { type: 'string' },
  },
});

const every = Number(values.every),
  seed = Number(values.seed);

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

type Tier = 'high' | 'low';
const levels = values.levels!.split(',') as RunnerLevel[],
  tiers = values.tiers!.split(',') as Tier[],
  inputs = values.inputs!.split(',') as Input[];
/** One simulation run: a (level, input) pair, or a (level, tier, input) case with --each-tier. */
type Unit = { level: RunnerLevel; input: Input; tier?: Tier };
const units: Unit[] = values['each-tier']
  ? levels.flatMap(level => tiers.flatMap(tier => inputs.map(input => ({ level, input, tier }))))
  : levels.flatMap(level => inputs.map(input => ({ level, input })));

/** Runs one unit in this process. Without a tier the run carries the first requested label (labels do not reach the sim). */
async function runUnit(unit: Unit): Promise<Case> {
  const started = Date.now();
  const c = await runCase(unit.level, unit.tier ?? tiers[0], unit.input);
  console.log(
    `[fingerprint] ${unit.level} ${unit.tier ?? tiers.join('+')} ${unit.input}: ${c.rows.length} samples, last tick ${c.rows.at(-1)?.tick}${c.outcome ? `, ${c.outcome}` : ''} (${((Date.now() - started) / 1000).toFixed(1)} s)`,
  );
  return c;
}

/** Runs the units in `jobs` child processes (each child gets one unit at a time); results keyed by unit index. */
async function runParallel(jobs: number): Promise<Case[]> {
  const dir = mkdtempSync(join(tmpdir(), 'mi-fingerprint-'));
  const results: Case[] = new Array(units.length);
  let next = 0,
    failed = 0;
  const worker = async (): Promise<void> => {
    while (next < units.length) {
      const index = next++,
        unit = units[index],
        out = join(dir, `${index}.json`);
      const args = [...process.execArgv, process.argv[1], ...childArgs(unit), '--unit-out', out];
      const code = await new Promise<number>(resolve => {
        const child = spawn(process.execPath, args, { stdio: ['ignore', 'inherit', 'inherit'], env: process.env });
        child.once('error', () => resolve(127));
        child.once('close', code => resolve(code ?? 1));
      });
      if (code !== 0) {
        failed++;
        console.log(`[fingerprint] ${unit.level} ${unit.tier ?? ''} ${unit.input}: child exited ${code}`);
        continue;
      }
      results[index] = (JSON.parse(readFileSync(out, 'utf8')) as Case[])[0];
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(jobs, units.length) }, worker));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (failed) throw new Error(`[fingerprint] ${failed} unit(s) failed`);
  return results;
}
/** The child's options: this unit only, every other option as given to the parent. */
function childArgs(unit: Unit): string[] {
  const own = new Set(['levels', 'tiers', 'inputs', 'out', 'compare', 'jobs', 'unit-out', 'tiers-equal', 'strict-full', 'each-tier']);
  const args = ['--levels', unit.level, '--inputs', unit.input, '--tiers', unit.tier ?? tiers[0]];
  for (const [key, value] of Object.entries(values)) if (!own.has(key) && typeof value === 'string') args.push(`--${key}`, value);
  return args;
}

const jobs = Math.max(1, Number(values.jobs) || 1);
const computed =
  values['unit-out'] || jobs === 1
    ? await (async () => {
        const out: Case[] = [];
        for (const unit of units) out.push(await runUnit(unit));
        return out;
      })()
    : await runParallel(jobs);
if (values['unit-out']) {
  writeFileSync(values['unit-out'], JSON.stringify(computed));
  process.exit(0);
}
// Report in the historical order (level, tier, input). A shared run is the same object under every tier label.
const cases: Case[] = [];
for (const level of levels)
  for (const tier of tiers)
    for (const input of inputs) {
      const c = computed.find(c => c.level === level && c.input === input && (!values['each-tier'] || c.tier === tier))!;
      cases.push(
        values['each-tier'] ? c : { level, tier, input, rows: c.rows, ...(c.outcome === undefined ? {} : { outcome: c.outcome }) },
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
    compared = 0,
    missing = 0;
  const fullOnly: string[] = [];
  for (const c of cases) {
    // Both tiers play the same simulation: a tier without rows of its own is held against the recorded one.
    const same = base.cases.filter(x => x.level === c.level && x.input === c.input),
      b = same.find(x => x.tier === c.tier) ?? same[0];
    if (!b) {
      console.log(`[fingerprint] ${c.level} ${c.tier} ${c.input}: no baseline case`);
      missing++;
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
  console.log(`[fingerprint] ${compared - diverged}/${compared} cases identical${missing ? `, ${missing} without a baseline` : ''}`);
  // The full digest also covers controller/AI snapshot shape; a schema-only change (field removed) moves it without
  // moving the simulation. Report it separately; it fails only with --strict-full.
  if (fullOnly.length) console.log(`[fingerprint] full-state digest differs (core identical): ${fullOnly.join(', ')}`);
  if (fullOnly.length && values['strict-full']) process.exitCode = 1;
  if (diverged || missing) process.exitCode = 1;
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
