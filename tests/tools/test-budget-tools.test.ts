import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';

// The wall-time wrapper (tools/qa/test-budget.mjs) around npm test, smoke, nightly and qa:threat: it must report the
// command's failure, enforce the deadline, and never leave the command's processes behind.
const root = mkdtempSync(join(tmpdir(), 'mi-budget-fixture-'));
const script = join(root, 'command.cjs');
writeFileSync(
  script,
  `
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const mode = process.env.BUDGET_FIXTURE_MODE;
fs.writeFileSync(process.env.BUDGET_FIXTURE_PID, String(process.pid));
if (mode === 'fail') process.exit(3);
if (mode === 'orphan') {
  const child = spawn(process.execPath, ['-e', "process.on('SIGTERM',()=>{});setInterval(()=>{},1000)", process.env.BUDGET_FIXTURE_PID], { stdio: 'ignore' });
  child.unref();
  fs.writeFileSync(process.env.BUDGET_FIXTURE_ORPHAN_PID, String(child.pid));
  process.exit(0);
}
if (mode === 'hang' || mode === 'kill-parent') {
  process.on('SIGTERM', () => {});
  if (mode === 'kill-parent') process.kill(Number(process.env.MI_TEST_BUDGET_PROCESS_PID), 'SIGTERM');
  setInterval(() => {}, 1000);
}
`,
);
const pidFile = join(root, 'pid'),
  orphanFile = join(root, 'orphan-pid');
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const run = (mode: string, seconds: string) =>
  spawnSync(
    process.execPath,
    [
      process.env.MI_BUDGET_RUNNER ?? resolve('tools/qa/test-budget.mjs'),
      '--name',
      'budget-fixture',
      '--max-seconds',
      seconds,
      '--',
      'node',
      script,
    ],
    {
      env: { ...process.env, BUDGET_FIXTURE_MODE: mode, BUDGET_FIXTURE_PID: pidFile, BUDGET_FIXTURE_ORPHAN_PID: orphanFile },
      encoding: 'utf8',
      timeout: 35_000,
    },
  );

afterAll(() => {
  // Failed assertions must not themselves leave the regression fixture alive.
  for (const file of [pidFile, orphanFile]) {
    if (!existsSync(file)) continue;
    const pid = Number(readFileSync(file, 'utf8'));
    const command = spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).stdout;
    if (command?.includes(root)) process.kill(pid, 'SIGKILL');
  }
  rmSync(root, { recursive: true, force: true });
});

describe('test budget wrapper', () => {
  test('passes a green command and records its timing', () => {
    const result = run('pass', '10');
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('[test-budget] budget-fixture:');
    const receipt = JSON.parse(readFileSync('test-results/timings/budget-fixture.json', 'utf8'));
    expect(receipt.failures).toEqual([]);
    expect(receipt.limits).toEqual({ seconds: 10 });
  });

  test('fails when the command fails', () => {
    const result = run('fail', '10');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('budget-fixture failed (exit 3)');
  });

  test('reaps grandchildren a successful command leaves behind', () => {
    expect(run('orphan', '10').status).toBe(0);
    expect(alive(Number(readFileSync(orphanFile, 'utf8'))), 'successful wrapper must not leave grandchildren').toBe(false);
  });

  test('fails and reaps a command that outlives the budget', () => {
    const hung = run('hang', '1');
    expect(hung.error, 'watchdog must return before the outer fixture timeout').toBeUndefined();
    expect(hung.status).toBe(1);
    expect(alive(Number(readFileSync(pidFile, 'utf8'))), 'timed-out command must be reaped').toBe(false);
  });

  test('forwards TERM to the command, cleans up and keeps the signal status', () => {
    expect(run('kill-parent', '10').status).toBe(143);
    expect(alive(Number(readFileSync(pidFile, 'utf8'))), 'cancelled command must be reaped').toBe(false);
  });
}, 60_000);
