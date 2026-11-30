import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runnerLevels } from '../sim-runner/levels';
import { probeLevel, provenance, type NativeReceipt, type Tier } from './accept/probe';
import { atomicJson, buildLevelReport, isMachineRow, machineVerdict, reportRoot, writeIndexes } from './accept/report';
import { fixtureHash, runFixtures, type FixtureReceipt } from './accept/fixtures';
import { checkpointHash, checkpointProbe, type CheckpointReceipt } from './accept/checkpoints';
import { browserHash, browserProbes } from './accept/browser';

const { values } = parseArgs({
  options: {
    level: { type: 'string' },
    reuse: { type: 'boolean' },
    browser: { type: 'boolean' },
    'skip-browser': { type: 'boolean' },
    tier: { type: 'string', default: 'both' },
    policy: { type: 'string', default: 'both' },
    backend: { type: 'string', default: 'webgl2' },
    zoom: { type: 'string', default: '1.5' },
  },
});
const selected = values.level === 'all' ? [...runnerLevels] : runnerLevels.filter(level => level === values.level);
if (
  !selected.length ||
  !['both', 'low', 'high'].includes(values.tier!) ||
  !['both', 'complete', 'stationary'].includes(values.policy!) ||
  !['webgl2', 'webgpu'].includes(values.backend!) ||
  !['0.5', '1.5'].includes(values.zoom!) ||
  (values.browser && values['skip-browser'])
)
  throw new Error(
    'Usage: npm run qa:accept -- --level L1|all [--reuse] [--skip-browser] [--tier both|low|high] [--policy both|complete|stationary] [--backend webgl2|webgpu] [--zoom 0.5|1.5]',
  );
const tiers: Tier[] = values.tier === 'both' ? ['low', 'high'] : [values.tier as Tier];
const policies: NativeReceipt['policy'][] =
  values.policy === 'both' ? ['complete', 'stationary'] : [values.policy as NativeReceipt['policy']];
const identity = provenance();
let failed = false,
  incomplete = false;
for (const level of selected) {
  // Native, fixture and checkpoint receipts carry the level's sim-layer hash; browser receipts its view-layer hash.
  const sim = provenance(identity.revision, level),
    view = provenance(identity.revision, level, 'view');
  for (const tier of tiers)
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
        !saved.error &&
        saved.run &&
        saved.observation &&
        saved.threat
      ) {
        console.log(`[qa:accept] ${level} ${tier}/${policy}: reuse matching receipt`);
      } else {
        console.log(`[qa:accept] ${level} ${tier}/${policy}: native global and level observation`);
        const receipt = await probeLevel(level, tier, policy, sim);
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
  for (const tier of tiers) {
    const path = join(reportRoot, 'receipts', `${level}-${tier}-fixtures.json`);
    const saved = values.reuse && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as FixtureReceipt) : null;
    const receipt =
      saved?.sourceHash === sim.sourceHash &&
      saved.fixtureHash === fixtureHash() &&
      saved.level === level &&
      saved.tier === tier &&
      !saved.errors.length
        ? saved
        : await runFixtures(level, tier, sim.sourceHash, path);
    atomicJson(path, receipt);
    fixtures.push({ path, receipt });
    console.log(`[qa:accept] ${level} ${tier}/fixtures: ${receipt.checks.length} clauses, ${receipt.errors.length} errors`);
  }
  for (const tier of tiers) {
    const native = receipts.find(item => item.receipt.tier === tier && item.receipt.policy === 'complete')?.receipt;
    if (!native?.nativeStateHash) continue;
    const path = join(reportRoot, 'receipts', `${level}-${tier}-checkpoints.json`);
    const saved = values.reuse && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as CheckpointReceipt) : null;
    const receipt =
      saved?.sourceHash === sim.sourceHash &&
      saved.fixtureHash === fixtureHash() &&
      saved.checkpointHash === checkpointHash() &&
      saved.control.observed === native.nativeStateHash &&
      !saved.errors.length
        ? saved
        : await checkpointProbe(native, path, fixtureHash());
    atomicJson(path, receipt);
    fixtures.push({ path, receipt });
    console.log(
      `[qa:accept] ${level} ${tier}/checkpoints: ${receipt.checks.length} clauses; control ${receipt.control.identical ? 'identical' : 'DIFFERS'}; ${receipt.errors.length} errors`,
    );
  }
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
console.log(`[qa:accept] ${incomplete ? 'review rows remain open (browser/PO checklist)' : 'no open review rows'}`);
process.exitCode = failed ? 1 : 0;
