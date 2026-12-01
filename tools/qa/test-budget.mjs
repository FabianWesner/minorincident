// Wall-time budget for a test command (docs/qa/test-strategy.md). There is no case or file cap: the time budget is
// what controls cost, and checks may be split into as many named cases as readability needs.
// Usage: node tools/qa/test-budget.mjs [--name test] [--max-seconds 240] -- <command...>
// Runs the command in its own process group (tools/browser-job.py forwards TERM/INT/HUP and reaps descendants at the
// deadline), fails when it exits non-zero or takes longer than --max-seconds, and writes
// test-results/timings/<name>.json.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, dirname } from 'node:path';
import { performance } from 'node:perf_hooks';

const argv = process.argv.slice(2);
const split = argv.indexOf('--');
const options = split < 0 ? argv : argv.slice(0, split);
const command = split < 0 ? [] : argv.slice(split + 1);
const option = (name, fallback) => {
  const i = options.indexOf(`--${name}`);
  return i < 0 ? fallback : options[i + 1];
};
const name = option('name', 'test');
const maxSeconds = Number(option('max-seconds', '240'));
if (!Number.isFinite(maxSeconds) || maxSeconds <= 0) throw new Error('--max-seconds must be finite and positive');
if (!command.length) throw new Error('test-budget needs a command after --');

const started = performance.now();
let cancelled;
const executable = command[0] === 'node' ? process.execPath : command[0];
const env = {
  ...process.env,
  PATH: [dirname(process.execPath), process.env.PATH].filter(Boolean).join(delimiter),
  MI_TEST_BUDGET_PROCESS_PID: String(process.pid),
};
const child = spawn(
  'python3',
  ['tools/browser-job.py', '--seconds', String(Math.ceil(maxSeconds)), '--', executable, ...command.slice(1)],
  {
    stdio: 'inherit',
    env,
  },
);
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'])
  process.on(signal, () => {
    cancelled ??= signal;
    child.kill(signal);
  });
const result = await new Promise(resolve => {
  child.once('error', error => resolve({ status: null, error }));
  child.once('close', (status, signal) => resolve({ status, signal }));
});

const seconds = (performance.now() - started) / 1000;
const failures = [];
if (result.error) failures.push(result.error.message);
if (result.status !== 0) failures.push(`${name} failed (exit ${result.status ?? result.signal})`);
if (seconds > maxSeconds) failures.push(`${name} took ${seconds.toFixed(1)} s, over the ${maxSeconds} s budget`);
console.log(`[test-budget] ${name}: ${seconds.toFixed(1)} s (budget ${maxSeconds} s)`);
mkdirSync('test-results/timings', { recursive: true });
writeFileSync(
  `test-results/timings/${name}.json`,
  JSON.stringify(
    {
      name,
      command,
      seconds,
      limits: { seconds: maxSeconds },
      exitCode: result.status,
      signal: result.signal,
      failures,
      at: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n',
);
for (const failure of failures) console.error(`[test-budget] FAIL: ${failure}`);
process.exitCode = cancelled ? 128 + { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 }[cancelled] : failures.length ? 1 : 0;
