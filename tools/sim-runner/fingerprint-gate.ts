/** Runs campaign checks before parallel strict fingerprint halves, with isolated evidence and explicit exit status. */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'test-results/sim-fingerprint/gate' },
    env: { type: 'string', multiple: true },
    'campaign-tests': { type: 'boolean', default: false },
  },
});
const childEnv = { ...process.env };
for (const assignment of values.env ?? []) {
  const separator = assignment.indexOf('=');
  if (separator <= 0) throw new Error(`Expected --env KEY=VALUE, received ${assignment}`);
  childEnv[assignment.slice(0, separator)] = assignment.slice(separator + 1);
}
mkdirSync(values.out!, { recursive: true });
const out = mkdtempSync(join(values.out!, 'run-'));
const baseline = 'tests/fixtures/sim-fingerprint/base.json';
const halves = ['L1,L2,L3,L4,L5', 'L6,L7,L8,L9,L10'].map((levels, i) => ({
  levels,
  log: join(out, `half-${i + 1}.log`),
  exitCode: null as number | null,
}));
function gitMetadata(args: string[]): string | null {
  try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return null; }
}
const summary = {
  status: 'running' as 'running' | 'complete',
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null as string | null,
  commit: gitMetadata(['rev-parse', 'HEAD']),
  dirty: gitMetadata(['status', '--porcelain']) !== '',
  baseline,
  baselineSha256: createHash('sha256').update(readFileSync(baseline)).digest('hex'),
  environment: Object.fromEntries((values.env ?? []).map(assignment => {
    const [key, ...rest] = assignment.split('=');
    return [key, rest.join('=')];
  })),
  campaignTests: values['campaign-tests'] ? { exitCode: null as number | null, log: join(out, 'campaign-tests.log') } : undefined,
  halves,
};
function publish(): void {
  const path = join(out, 'summary.json');
  writeFileSync(`${path}.tmp`, JSON.stringify(summary, null, 2) + '\n');
  renameSync(`${path}.tmp`, path);
}
// Publish pending evidence before any child can produce a verdict. Each run has new paths,
// including when an earlier run failed or a prerequisite prevented it from starting.
publish();
console.log(`[fingerprint-gate] running; evidence: ${out}/summary.json`);
const fingerprintJobs = (): Promise<void>[] => halves.map(async half => {
    const fd = openSync(half.log, 'wx');
    const code = await new Promise<number>(resolve => {
      const child = spawn(
        process.execPath,
        ['--import', 'tsx', 'tools/sim-runner/fingerprint.ts', '--levels', half.levels, '--strict-full', '--compare', baseline],
        {
          stdio: ['ignore', fd, fd],
          env: childEnv,
        },
      );
      closeSync(fd);
      let launchFailed = false;
      child.once('error', error => {
        launchFailed = true;
        console.error(`[fingerprint-gate] ${half.levels}: ${error.message}`);
      });
      child.once('close', code => resolve(launchFailed ? 127 : (code ?? 1)));
    });
    half.exitCode = code;
    publish();
    console.log(`[fingerprint-gate] ${half.levels}: exit ${code}; ${half.log}`);
  });
if (values['campaign-tests']) await (async () => {
  const { log } = summary.campaignTests!;
  const fd = openSync(log, 'wx');
  const code = await new Promise<number>(resolve => {
    const child = spawn('node', [
      'node_modules/vitest/vitest.mjs', 'run',
      'tests/engine/level-position-offset.test.ts',
      'tests/engine/save-progression.test.ts',
      'tests/engine/campaign-credits.test.ts',
      'tests/engine/campaign-preceding-entry.test.ts',
      'tests/shared/carried-save-artifact.test.ts',
      'tests/shared/campaign-boundary.test.ts',
      '--maxWorkers=2',
    ], { env: childEnv, stdio: ['ignore', fd, fd] });
    closeSync(fd);
    child.once('error', error => { console.error(`[fingerprint-gate] campaign tests: ${error.message}`); resolve(127); });
    child.once('close', result => resolve(result ?? 1));
  });
  summary.campaignTests!.exitCode = code;
  publish();
  console.log(`[fingerprint-gate] campaign/save tests: exit ${code}; ${log}`);
})();
if (!summary.campaignTests || summary.campaignTests.exitCode === 0) await Promise.all(fingerprintJobs());
summary.status = 'complete';
summary.finishedAt = new Date().toISOString();
summary.ok = halves.every(half => half.exitCode === 0) && (summary.campaignTests?.exitCode ?? 0) === 0;
publish();
console.log(`[fingerprint-gate] ${summary.ok ? 'PASS' : 'FAIL'}; evidence: ${out}/summary.json`);
process.exitCode = summary.ok ? 0 : 1;
