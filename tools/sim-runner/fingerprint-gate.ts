/** Runs both strict fingerprint halves in parallel with isolated evidence and explicit completion/exit status. */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { out: { type: 'string', default: 'test-results/sim-fingerprint/gate' } } });
mkdirSync(values.out!, { recursive: true });
const out = mkdtempSync(join(values.out!, 'run-'));
const baseline = 'tests/fixtures/sim-fingerprint/base.json';
const halves = ['L1,L2,L3,L4,L5', 'L6,L7,L8,L9,L10'].map((levels, i) => ({
  levels,
  log: join(out, `half-${i + 1}.log`),
  exitCode: null as number | null,
}));
const summary = {
  status: 'running' as 'running' | 'complete',
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null as string | null,
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  dirty: execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() !== '',
  baseline,
  baselineSha256: createHash('sha256').update(readFileSync(baseline)).digest('hex'),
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
await Promise.all(
  halves.map(async half => {
    const fd = openSync(half.log, 'wx');
    const code = await new Promise<number>(resolve => {
      const child = spawn(
        'npx',
        ['tsx', 'tools/sim-runner/fingerprint.ts', '--levels', half.levels, '--strict-full', '--compare', baseline],
        {
          stdio: ['ignore', fd, fd],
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
  }),
);
summary.status = 'complete';
summary.finishedAt = new Date().toISOString();
summary.ok = halves.every(half => half.exitCode === 0);
publish();
console.log(`[fingerprint-gate] ${summary.ok ? 'PASS' : 'FAIL'}; evidence: ${out}/summary.json`);
process.exitCode = summary.ok ? 0 : 1;
