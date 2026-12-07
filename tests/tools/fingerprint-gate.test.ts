import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { afterEach, expect, test } from 'vitest';

const exec = promisify(execFile);
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'mi-fingerprint-gate-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'tests/fixtures/sim-fingerprint'), { recursive: true });
  writeFileSync(join(dir, 'tests/fixtures/sim-fingerprint/base.json'), '{}');
  execFileSync('git', ['init', '-q', dir]);
  execFileSync('git', [
    '-C',
    dir,
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.test',
    'commit',
    '--allow-empty',
    '-qm',
    'fixture',
  ]);
  // The gate starts tools/sim-runner/fingerprint.ts of its working directory through tsx: stub that file.
  symlinkSync(resolve('node_modules'), join(dir, 'node_modules'));
  mkdirSync(join(dir, 'tools/sim-runner'), { recursive: true });
  writeFileSync(
    join(dir, 'tools/sim-runner/fingerprint.ts'),
    `import { existsSync } from 'node:fs';
const timer = setInterval(() => {
  if (!existsSync(process.env.RELEASE!)) return;
  clearInterval(timer);
  console.log('[fingerprint] fixture verdict');
  const half = process.argv.join(' ').includes('L6,L7') ? '2' : '1';
  process.exit(process.env.FAIL_HALF === half ? 7 : 0);
}, 10);
`,
  );
  const out = join(dir, 'evidence');
  mkdirSync(out);
  const start = (release: string, fail = '') =>
    exec(
      process.execPath,
      ['--import', resolve('node_modules/tsx/dist/loader.mjs'), resolve('tools/sim-runner/fingerprint-gate.ts'), '--out', out],
      {
        cwd: dir,
        env: { ...process.env, RELEASE: release, FAIL_HALF: fail },
        timeout: 15_000,
      },
    );
  return { dir, out, start };
}
function readSummary(path: string) {
  return JSON.parse(readFileSync(path, 'utf8')) as {
    status: string;
    ok: boolean;
    halves: { log: string; exitCode: number | null }[];
  };
}
async function pending(out: string, previous: string[] = []) {
  for (let i = 0; i < 500; i++) {
    const run = readdirSync(out).find(name => name.startsWith('run-') && !previous.includes(name));
    if (run) {
      const path = join(out, run, 'summary.json');
      try {
        return { path, summary: readSummary(path), run };
      } catch {
        // The directory is created immediately before its initial summary.
      }
    }
    await delay(10);
  }
  throw new Error('No current run summary');
}

test('old divergent logs cannot become the verdict of a pending or subsequent fingerprint gate', async () => {
  const { dir, out, start } = fixture();
  const stale = join(out, 'fpA.log');
  writeFileSync(stale, '[fingerprint] DIVERGED L2 high empty: first tick 1440\n');
  const release = join(dir, 'release');
  const finished = start(release);
  const first = await pending(out);
  expect(first.summary.status).toBe('running');
  expect(first.summary.ok).toBe(false);
  expect(first.summary.halves.map(half => half.exitCode)).toEqual([null, null]);
  expect(first.summary.halves.every(half => half.log.startsWith(join(out, first.run)))).toBe(true);
  writeFileSync(release, '');
  await finished;
  expect(readSummary(first.path)).toMatchObject({ status: 'complete', ok: true });
  expect(readFileSync(stale, 'utf8')).toContain('DIVERGED L2');
  const secondFinished = start(release);
  const second = await pending(out, [first.run]);
  await secondFinished;
  expect(second.run).not.toBe(first.run);
  expect(readSummary(second.path)).toMatchObject({ status: 'complete', ok: true });
});

test.each(['1', '2'])('half %s failure makes the whole gate fail regardless of the other half', async fail => {
  const { dir, out, start } = fixture();
  const release = join(dir, 'release');
  writeFileSync(release, '');
  const finished = start(release, fail);
  await expect(finished).rejects.toMatchObject({ code: 1 });
  const { path } = await pending(out);
  const summary = readSummary(path);
  expect(summary).toMatchObject({ status: 'complete', ok: false });
  expect(summary.halves.map(half => half.exitCode)).toEqual(fail === '1' ? [7, 0] : [0, 7]);
});
