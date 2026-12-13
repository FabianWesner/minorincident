/**
 * Sharded native acceptance: same rows and verdicts as `qa:accept --skip-browser`, in parallel processes.
 *   node --import tsx/esm tools/qa/accept-sharded.ts --level L1,L4|all [--slots 3] [--root <dir>]
 *   ... --plan                      print the units and the simulated wall time, run nothing
 *   ... --compare <rootA> <rootB>   row-by-row comparison of two acceptance roots (exit 1 on any difference)
 *   ... --record                    write the measured unit seconds into tools/qa/accept/shard-costs.json
 * Writes into --root (default QA_ACCEPT_ROOT or test-results/accept-sharded; emptied first): the usual receipts and
 * reports, plus shards.json (per unit: seconds, exit) and shards/<unit>.log. Exit code = the assembling run's
 * (1 = a machine row failed, a policy errored or a threat flag was raised; review rows never fail).
 * Units and dependencies: tools/qa/accept/shards.ts.
 */
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { assemblyOnly, compareRoots, partitionLevels, unitsOfLevels, planShards, priorities, simulate, type Unit } from './accept/shards';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    level: { type: 'string' },
    slots: { type: 'string', default: '3' },
    root: { type: 'string' },
    plan: { type: 'boolean', default: false },
    compare: { type: 'boolean', default: false },
    record: { type: 'boolean', default: false },
    // Several machines: --groups runner=3,mac=2 --group mac runs only the levels assigned to mac (whole levels), without
    // the assembly; --assemble-from <rootA,rootB> copies their receipts into --root and runs only the assembly.
    groups: { type: 'string' },
    group: { type: 'string' },
    'assemble-from': { type: 'string' },
  },
});
const costsPath = 'tools/qa/accept/shard-costs.json';

if (values.compare) {
  const [a, b] = positionals;
  const diff = compareRoots(a, b, values.level ? values.level.split(',') : undefined);
  for (const line of diff) console.log(`[accept-sharded] DIFF ${line}`);
  console.log(
    `[accept-sharded] compare ${a} vs ${b}: ${diff.length ? `${diff.length} difference(s)` : 'identical rows, globals, policies, threat flags and machine verdicts'}`,
  );
  process.exit(diff.length ? 1 : 0);
}

const { runnerLevels } = await import('../sim-runner/levels');
const { stageJobIds } = await import('./threat/stageJobs');
const { levelQa } = await import('./acceptance/levels/registry');
const { fixtureKeys } = await import('./accept/fixtures');
const levels = values.level === 'all' ? [...runnerLevels] : runnerLevels.filter(level => values.level?.split(',').includes(level));
if (!levels.length) throw new Error('usage: accept-sharded.ts --level L1,L4|all [--slots N] [--root dir] [--plan] [--record]');
const slots = Number(values.slots);
const costs = existsSync(costsPath) ? (JSON.parse(readFileSync(costsPath, 'utf8')) as { seconds: Record<string, number> }).seconds : {};
const stagesOf = new Map(levels.map(level => [level as string, stageJobIds([level])]));
const measured: Record<string, number> = Object.assign({}, ...levels.map(level => levelQa(level).native.stages.measured));
const tenRun = new Set<string>(levels.filter(level => levelQa(level).native.stages.tenRunQuality));
const fixturesOf = new Map(levels.map(level => [level as string, fixtureKeys(level)]));
let units = planShards(
  levels,
  level => stagesOf.get(level) ?? [],
  level => fixturesOf.get(level) ?? [],
  // Ten-run levels build low/complete without seed extras; every level's stationary probe adds seeds 2 and 3.
  level => (tenRun.has(level) ? ['stationary'] : ['complete', 'stationary']),
  costs,
  id => measured[id],
);
const assembleOnly = !!values['assemble-from'];
if (values.groups && values.group) {
  // name=slots[@speed], e.g. runner=3,mac=2@2.5
  const groups = values.groups.split(',').map(g => {
    const [name, spec] = g.split('=');
    const [slotCount, speed] = spec.split('@');
    return { name, slots: Number(slotCount), speed: speed ? Number(speed) : 1 };
  });
  const mine = new Set(partitionLevels(levels, units, groups).get(values.group) ?? []);
  console.log(`[accept-sharded] group ${values.group}: levels ${[...mine].join(',') || 'none'}`);
  // Plan in this machine's seconds: its slots run `speed` times faster than the runner the costs were measured on.
  const speed = groups.find(g => g.name === values.group)?.speed ?? 1;
  units = unitsOfLevels(units, mine).map(u => ({ ...u, cost: u.cost / speed }));
}
if (assembleOnly) units = assemblyOnly(units);
const planned = simulate(units, slots);
console.log(
  `[accept-sharded] ${units.length} units for ${levels.join(',')} on ${slots} slots; planned wall ${Math.round(planned.seconds)} s (sum ${Math.round(units.reduce((s, u) => s + u.cost, 0))} s)`,
);
if (values.plan) {
  for (const row of planned.order)
    console.log(`  slot ${row.slot} @${Math.round(row.start)} s ${row.id} (~${Math.round(units.find(u => u.id === row.id)!.cost)} s)`);
  process.exit(0);
}

const root = values.root ?? process.env.QA_ACCEPT_ROOT ?? 'test-results/accept-sharded';
rmSync(root, { recursive: true, force: true });
mkdirSync(join(root, 'shards'), { recursive: true });
// Receipts measured elsewhere (other machines' groups): the assembly reuses them when their hashes match this source.
for (const from of values['assemble-from']?.split(',').filter(Boolean) ?? [])
  if (existsSync(join(from, 'receipts'))) cpSync(join(from, 'receipts'), join(root, 'receipts'), { recursive: true });
const priority = priorities(units);
const results = new Map<string, { seconds: number; exit: number; start: number }>();
const t0 = Date.now();
await new Promise<void>(resolve => {
  const started = new Set<string>();
  let running = 0;
  const launch = () => {
    const ready = units
      .filter(unit => !started.has(unit.id) && unit.after.every(id => results.has(id)))
      .sort((a, b) => priority.get(b.id)! - priority.get(a.id)! || a.id.localeCompare(b.id));
    while (running < slots && ready.length) {
      const unit = ready.shift()!;
      started.add(unit.id);
      running++;
      start(unit);
    }
    if (!running && started.size === units.length) resolve();
  };
  const start = (unit: Unit) => {
    const began = Date.now();
    const log = openSync(join(root, 'shards', `${unit.id.replaceAll(/[/:]/g, '_')}.log`), 'w');
    console.log(`[accept-sharded] start ${unit.id}`);
    const child = spawn(process.execPath, ['--import', 'tsx/esm', 'tools/qa/accept.ts', ...unit.args], {
      env: { ...process.env, QA_ACCEPT_ROOT: root, QA_ACCEPT_SEED_PARTS: '1' },
      stdio: ['ignore', log, log],
    });
    child.on('exit', code => {
      const seconds = Math.round((Date.now() - began) / 100) / 10;
      results.set(unit.id, { seconds, exit: code ?? 1, start: Math.round((began - t0) / 1000) });
      console.log(`[accept-sharded] ${unit.id}: exit ${code} in ${seconds} s`);
      running--;
      launch();
    });
  };
  launch();
});
const wall = Math.round((Date.now() - t0) / 1000);
const summary = { levels, slots, wall, planned: Math.round(planned.seconds), units: Object.fromEntries(results) };
writeFileSync(join(root, 'shards.json'), JSON.stringify(summary, null, 1) + '\n');
const failedUnits = [...results].filter(([id, r]) => r.exit !== 0 && id !== 'assemble').map(([id]) => id);
console.log(`[accept-sharded] wall ${wall} s (planned ${summary.planned} s); unit failures: ${failedUnits.join(', ') || 'none'}`);
if (values.record) {
  const current = existsSync(costsPath)
    ? (JSON.parse(readFileSync(costsPath, 'utf8')) as { seconds: Record<string, number> })
    : { seconds: {} };
  for (const [id, r] of results) if (r.exit === 0 || id === 'assemble') current.seconds[id] = r.seconds;
  // Per fixture task (grouped units log each task): decides which tasks get their own unit next time.
  for (const file of readdirSync(join(root, 'shards')))
    for (const match of readFileSync(join(root, 'shards', file), 'utf8').matchAll(
      /^\[qa:accept:time\] (L\d+) (low|high)\/fixture (\S+): ([\d.]+) s$/gm,
    ))
      current.seconds[`fixtures:${match[1]}:${match[2]}:${match[3]}`] = Number(match[4]);
  writeFileSync(
    costsPath,
    JSON.stringify(
      {
        source: `accept-sharded ${levels.join(',')} ${new Date().toISOString().slice(0, 10)}, ${slots} slots`,
        seconds: Object.fromEntries(Object.entries(current.seconds).sort()),
      },
      null,
      1,
    ) + '\n',
  );
}
// A failed unit leaves its receipt missing; the assembly then computes that part itself, so its verdicts stay complete.
process.exit(results.has('assemble') ? results.get('assemble')!.exit : failedUnits.length ? 1 : 0);
