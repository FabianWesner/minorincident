import { collectMeanRows } from './accept/tenRunRows';
import { levelQa } from './acceptance/levels/registry';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runnerLevels, type RunnerLevel } from '../sim-runner/levels';
import { runStages, stageId } from './threat/stageJobs';
import { levelReceipts, type AuditReceipt } from './threat/verdict';
import { renderReport } from './threat/report';
import { addSeedReceipts, probeLevel, probeRun, provenance, type NativeReceipt, type Tier } from './accept/probe';
import { storeSeed } from './accept/seedParts';
import { buildLevelReport, isMachineRow, machineVerdict, writeIndexes } from './accept/report';
import { atomicJson, reportRoot } from './accept/output';
import { fixtureHash, fixtureKeys, mergeFixtureParts, runFixtures, type FixtureReceipt } from './accept/fixtures';
import { checkpointHash, checkpointProbe, type CheckpointReceipt } from './accept/checkpoints';
import { browserHash, browserProbes } from './accept/browser';
import { relabelTier } from './accept/tierLabel';

const { values } = parseArgs({
  options: {
    level: { type: 'string' },
    reuse: { type: 'boolean' },
    browser: { type: 'boolean' },
    'skip-browser': { type: 'boolean' },
    tier: { type: 'string', default: 'both' },
    // once: native routes and checkpoint probes run on low only and are reported for both tiers (accept/tierLabel.ts).
    'tier-runs': { type: 'string', default: 'once' },
    policy: { type: 'string', default: 'both' },
    backend: { type: 'string', default: 'webgl2' },
    zoom: { type: 'string', default: '1.5' },
    maxWorkers: { type: 'string', default: '4' },
    // Sharding (tools/qa/accept-sharded.ts): run only some parts into a shared QA_ACCEPT_ROOT, then one assembling run
    // with --reuse --stage-cache that recomputes nothing and writes the reports. Parts: stages,native,fixtures,checkpoints,report.
    only: { type: 'string', default: 'all' },
    stages: { type: 'string' },
    // With --only native: run only this extra seed (2 or 3) of each requested tier/policy and store it as a seed part.
    seed: { type: 'string' },
    // With --only fixtures: run just these fixture tasks and write a part receipt (merged by the assembling run).
    fixtures: { type: 'string' },
    'stage-cache': { type: 'boolean' },
    // The assembling run of a sharded acceptance: receipts in this root were measured by its units for this source, so
    // they are reused even when they carry errors (re-running would reproduce the same errors).
    sharded: { type: 'boolean' },
  },
});
const parts = new Set(values.only === 'all' ? ['stages', 'native', 'fixtures', 'checkpoints', 'report'] : values.only!.split(','));
const part = (name: 'stages' | 'native' | 'fixtures' | 'checkpoints' | 'report') => parts.has(name);
const selected = values.level === 'all' ? [...runnerLevels] : runnerLevels.filter(level => values.level?.split(',').includes(level));
if (
  !selected.length ||
  !['both', 'low', 'high'].includes(values.tier!) ||
  !['once', 'each'].includes(values['tier-runs']!) ||
  !['both', 'complete', 'stationary'].includes(values.policy!) ||
  !['webgl2', 'webgpu'].includes(values.backend!) ||
  !['0.5', '1.5'].includes(values.zoom!) ||
  (values.browser && values['skip-browser']) ||
  [...parts].some(name => !['stages', 'native', 'fixtures', 'checkpoints', 'report'].includes(name))
)
  throw new Error(
    'Usage: npm run qa:accept -- --level L1[,L2…]|all [--reuse] [--skip-browser] [--tier both|low|high] [--tier-runs once|each] [--policy both|complete|stationary] [--backend webgl2|webgpu] [--zoom 0.5|1.5]',
  );
const tiers: Tier[] = values.tier === 'both' ? ['low', 'high'] : [values.tier as Tier];
/** The tier whose simulation is reused for `tier` (low for high when both run and --tier-runs once), or null. */
const sharedFrom = (tier: Tier): Tier | null => (values['tier-runs'] === 'once' && tier === 'high' && tiers.includes('low') ? 'low' : null);
const policies: NativeReceipt['policy'][] =
  values.policy === 'both' ? ['complete', 'stationary'] : [values.policy as NativeReceipt['policy']];
const identity = provenance();
/** Wall-time log per acceptance part (`[qa:accept:time] <part>: <s> s`): the input for sharding decisions. */
async function timed<T>(label: string, run: () => Promise<T>): Promise<T> {
  const started = performance.now();
  try {
    return await run();
  } finally {
    console.log(`[qa:accept:time] ${label}: ${((performance.now() - started) / 1000).toFixed(1)} s`);
  }
}
let failed = false,
  incomplete = false;
// One simulation per route and policy: the low/complete acceptance run is the threat view's skilled run. When low and
// complete are requested, the threat stages (skilled, passive, kiting, extra seeds, L4 holds) run once in a worker pool,
// the threat verdicts are written to <root>/threat (the same view `npm run qa:threat` prints) and the acceptance
// low/complete receipts come from the skilled stages.
const shared =
  !values.seed &&
  (part('stages') || part('native') || part('report')) &&
  policies.includes('complete') &&
  (tiers.includes('low') || selected.some(level => levelQa(level).native.stages.tenRunQuality));
const stages = shared
  ? await timed('threat stages', () =>
      runStages(selected, Number(values.maxWorkers), undefined, join(reportRoot, 'receipts'), !!values.reuse, {
        all: !!values['stage-cache'],
        only: values.stages ? new Set(values.stages.split(',')) : undefined,
      }),
    )
  : undefined;
if (stages && part('report')) {
  const out = join(reportRoot, 'threat');
  mkdirSync(out, { recursive: true });
  const levels = await levelReceipts(stages, selected, out);
  const audit: AuditReceipt = {
    ...identity,
    mainRevision: identity.revision,
    sourceMatchesMain: null,
    seed: 1,
    policy: 'kiting + passive',
    tier: 'low',
    workers: Number(values.maxWorkers),
    seconds: 0,
    flags: levels.flatMap(level => level.passiveFlags.map(flag => `${level.level}/${flag}`)),
    levels,
  };
  atomicJson(join(out, 'audit.json'), audit);
  writeFileSync(join(out, 'README.md'), renderReport(audit));
  failed ||= audit.flags.length > 0;
  console.log(`[qa:accept] threat view: ${audit.flags.length} flags; ${join(out, 'README.md')}`);
}
/** The acceptance low/complete receipt taken from the shared threat stage, plus the seed extras probeLevel adds. */
async function sharedReceipt(level: RunnerLevel, tier: Tier): Promise<NativeReceipt | null> {
  const staged = stages?.get(stageId(level, false))?.acceptance;
  if (!staged) return null;
  const base =
    tier === 'low' && levelQa(level).native.stages.tenRunQuality
      ? await probeLevel(level, tier, 'complete', provenance(identity.revision, level))
      : staged;
  const receipt = await levelQa(level).stageReceipt(base, {
    stage: seed => stages!.get(stageId(level, false, seed)),
    acceptance: seed => stages!.get(stageId(level, false, seed))?.acceptance,
  });
  const meanRows = collectMeanRows(
    levelQa(level).native.verdict.meanRows,
    Array.from({ length: 10 }, (_, i) => stages!.get(stageId(level, false, i + 1))?.acceptance).filter(
      (run): run is NativeReceipt => !!run,
    ),
  );
  const tiered: NativeReceipt = { ...receipt, tier, meanRows };
  return levelQa(level).native.stages.tenRunQuality ? tiered : addSeedReceipts(tiered);
}
for (const level of selected) {
  // Native, fixture and checkpoint receipts carry the level's sim-layer hash; browser receipts its view-layer hash.
  const sim = provenance(identity.revision, level),
    view = provenance(identity.revision, level, 'view');
  if (values.seed && part('native')) {
    for (const tier of tiers)
      for (const policy of policies) {
        const extra = await timed(`${level} ${tier}/${policy} seed ${values.seed}`, () =>
          probeRun(
            level,
            tier,
            policy,
            { sourceHash: sim.sourceHash, observerHash: sim.observerHash, revision: sim.revision },
            Number(values.seed),
          ),
        );
        storeSeed(extra);
      }
    continue;
  }
  for (const tier of part('native') ? tiers : [])
    for (const policy of policies) {
      const path = join(reportRoot, 'receipts', `${level}-${tier}-${policy}.json`);
      const saved = values.reuse && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as NativeReceipt) : null;
      if (
        saved?.version === 2 &&
        saved.sourceHash === sim.sourceHash &&
        saved.observerHash === sim.observerHash &&
        saved.level === level &&
        saved.tier === tier &&
        saved.policy === policy &&
        (!saved.error || values.sharded) &&
        saved.run &&
        saved.observation &&
        saved.threat
      ) {
        console.log(`[qa:accept] ${level} ${tier}/${policy}: reuse matching receipt`);
      } else if (sharedFrom(tier) && existsSync(join(reportRoot, 'receipts', `${level}-${sharedFrom(tier)}-${policy}.json`))) {
        const from = sharedFrom(tier)!;
        const measured = JSON.parse(readFileSync(join(reportRoot, 'receipts', `${level}-${from}-${policy}.json`), 'utf8')) as NativeReceipt;
        atomicJson(path, relabelTier(measured, level, from, tier));
        console.log(`[qa:accept] ${level} ${tier}/${policy}: same simulation as ${from} (relabelled; --tier-runs each runs it)`);
      } else {
        console.log(`[qa:accept] ${level} ${tier}/${policy}: native global and level observation`);
        const receipt = await timed(
          `${level} ${tier}/${policy}`,
          async () =>
            (policy === 'complete' && levelQa(level).native.stages.tenRunQuality ? await sharedReceipt(level, tier) : null) ??
            (tier === 'low' && policy === 'complete' ? await sharedReceipt(level, tier) : null) ??
            (await probeLevel(level, tier, policy, sim)),
        );
        atomicJson(path, receipt);
        console.log(
          `[qa:accept] ${level} ${tier}/${policy}: ${receipt.run?.outcome ?? 'error'}${receipt.error ? `; ${receipt.error}` : ''}`,
        );
      }
    }
  const receipts: { path: string; receipt: NativeReceipt }[] = [];
  for (const tier of ['low', 'high'])
    for (const policy of ['complete', 'stationary']) {
      const path = join(reportRoot, 'receipts', `${level}-${tier}-${policy}.json`);
      if (!existsSync(path)) continue;
      const receipt = JSON.parse(readFileSync(path, 'utf8')) as NativeReceipt;
      if (receipt.sourceHash === sim.sourceHash && receipt.observerHash === sim.observerHash) receipts.push({ path, receipt });
    }
  const fixtures: { path: string; receipt: FixtureReceipt }[] = [];
  for (const tier of part('fixtures') ? tiers : []) {
    const path = join(reportRoot, 'receipts', `${level}-${tier}-fixtures.json`);
    const partPath = (key: string) => join(reportRoot, 'receipts', 'fixture-parts', `${level}-${tier}-${key}.json`);
    if (values.fixtures) {
      // A shard: these tasks only, written as part receipts; the assembling run merges them in plan order.
      for (const key of values.fixtures.split(',').filter(key => fixtureKeys(level).includes(key))) {
        const partial = await timed(`${level} ${tier}/fixture ${key}`, () => runFixtures(level, tier, sim.sourceHash, path, [key]));
        atomicJson(partPath(key), partial);
      }
      continue;
    }
    const parts = new Map(
      fixtureKeys(level)
        .filter(key => values.reuse && existsSync(partPath(key)))
        .map(key => [key, JSON.parse(readFileSync(partPath(key), 'utf8')) as FixtureReceipt] as const),
    );
    const merged = mergeFixtureParts(level, tier, parts);
    if (merged && !existsSync(path)) atomicJson(path, merged);
    const saved = values.reuse && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as FixtureReceipt) : null;
    const receipt =
      saved?.sourceHash === sim.sourceHash &&
      saved.fixtureHash === fixtureHash() &&
      saved.level === level &&
      saved.tier === tier &&
      (!saved.errors.length || values.sharded)
        ? saved
        : await timed(`${level} ${tier}/fixtures`, () => runFixtures(level, tier, sim.sourceHash, path));
    atomicJson(path, receipt);
    fixtures.push({ path, receipt });
    console.log(`[qa:accept] ${level} ${tier}/fixtures: ${receipt.checks.length} clauses, ${receipt.errors.length} errors`);
  }
  for (const tier of part('checkpoints') ? tiers : []) {
    const native = receipts.find(item => item.receipt.tier === tier && item.receipt.policy === 'complete')?.receipt;
    if (!native?.nativeStateHash) continue;
    const path = join(reportRoot, 'receipts', `${level}-${tier}-checkpoints.json`);
    const saved = values.reuse && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as CheckpointReceipt) : null;
    const from = sharedFrom(tier);
    const measured =
      from && existsSync(join(reportRoot, 'receipts', `${level}-${from}-checkpoints.json`))
        ? (JSON.parse(readFileSync(join(reportRoot, 'receipts', `${level}-${from}-checkpoints.json`), 'utf8')) as CheckpointReceipt)
        : null;
    const receipt =
      saved?.sourceHash === sim.sourceHash &&
      saved.fixtureHash === fixtureHash() &&
      saved.checkpointHash === checkpointHash() &&
      saved.control.observed === native.nativeStateHash &&
      (!saved.errors.length || values.sharded)
        ? saved
        : measured
          ? relabelTier(measured, level, from!, tier)
          : await timed(`${level} ${tier}/checkpoints`, () => checkpointProbe(native, path, fixtureHash()));
    atomicJson(path, receipt);
    fixtures.push({ path, receipt });
    console.log(
      `[qa:accept] ${level} ${tier}/checkpoints: ${receipt.checks.length} clauses; control ${receipt.control.identical ? 'identical' : 'DIFFERS'}; ${receipt.errors.length} errors`,
    );
  }
  if (!part('report')) continue;
  if (!values['skip-browser'])
    fixtures.push(
      ...(await browserProbes(level, tiers, view.sourceHash, !!values.reuse, {
        backend: values.backend as 'webgl2' | 'webgpu',
        zoom: Number(values.zoom) as 0.5 | 1.5,
      })),
    );
  // Retain every matching backend/zoom result, including when a later native
  // run is requested without a browser. Each receipt states its actual matrix cell.
  for (const file of readdirSync(join(reportRoot, 'receipts')).filter(file =>
    new RegExp(`^${level}-(low|high)(-(webgl2|webgpu)-z(0\\.5|1\\.5))?-browser\\.json$`).test(file),
  )) {
    const path = join(reportRoot, 'receipts', file);
    if (fixtures.some(item => item.path === path)) continue;
    const receipt = JSON.parse(readFileSync(path, 'utf8')) as FixtureReceipt & { browserHash: string };
    if (receipt.sourceHash === view.sourceHash && receipt.browserHash === browserHash()) fixtures.push({ path, receipt });
  }
  const report = buildLevelReport(level, receipts, fixtures, checkpointHash());
  atomicJson(join(reportRoot, `${level}.json`), report);
  failed ||=
    report.policies.some(policy => !!policy.error) ||
    [...report.globals, ...report.rows].some(row => isMachineRow(row) && machineVerdict(row) === 'FAIL');
  incomplete ||= [...report.globals, ...report.rows].some(row => row.status === 'NOT CHECKED');
  writeIndexes({ ...identity, fixtureHash: fixtureHash(), checkpointHash: checkpointHash() });
  console.log(
    `[qa:accept] ${level}: ${report.rows.filter(row => row.currentStatus === 'FAIL').length} fresh failing rows; ${report.rows.filter(row => row.currentStatus === 'NOT CHECKED').length} incomplete rows; ${join(reportRoot, `${level}.json`)}`,
  );
}
// Exit 1 = a machine row fails or a policy errored; review rows (browser/PO checklist) do not decide the exit code.
if (!part('report')) {
  console.log(`[qa:accept] parts ${[...parts].join(',')} done (no report)`);
  process.exit(0);
}
console.log(`[qa:accept] ${incomplete ? 'review rows remain open (browser/PO checklist)' : 'no open review rows'}`);
process.exitCode = failed ? 1 : 0;
