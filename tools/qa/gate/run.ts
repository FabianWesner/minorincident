/**
 * The deploy gate: `npm run gate [-- --only a,b] [-- --skip a,b] [-- --list]`.
 * Owns the step list, their order, real exit codes, the flake policy (one automatic retry for named transient
 * signatures, nothing else) and the summary (test-results/gate/summary.json plus a one-screen text table).
 * Step details and the flake policy are documented in docs/qa/deploy-gate.md.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = 'test-results/gate';
const port = Number(process.env.GATE_PORT_BASE ?? 4860);
const root = process.cwd();
const publicDist = join(out, 'dist-public');

interface Command {
  label: string;
  cmd: string[];
  env?: Record<string, string>;
}
interface Step {
  id: string;
  what: string;
  /**
   * 0: remote (runner) steps, started at once and running beside the local phases; 1, 2: local phases in order.
   * Steps in the same lane run one after another; different lanes of one phase run in parallel.
   */
  phase: 0 | 1 | 2;
  lane: string;
  commands: () => Command[];
  /** Output signature of a known transient failure; a match earns one automatic retry. */
  flake?: RegExp;
  /** Infrastructure failure of a remote step (no test verdict): rerun the same commands locally once. */
  localFallback?: { when: (log: string, code: number) => boolean; commands: () => Command[] };
  /** Extra verdict over the log for steps whose exit code alone is not enough. */
  verdict?: (log: string) => string | null;
  needs?: string;
}
interface Result {
  id: string;
  what: string;
  status: 'pass' | 'fail' | 'skip';
  exitCode: number | null;
  seconds: number;
  attempts: number;
  log: string;
  note?: string;
}

const remote = (cmd: string[]): string[] => ['sh', 'tools/remote/run.sh', root, '--', ...cmd];
// A remote run that never produced a Vitest verdict (runner timeout, queue or SSH trouble) is not a test failure.
const noVitestVerdict = (log: string, code: number) =>
  code !== 0 && !/(Tests|Test Files)\s+.*failed|AssertionError|FAIL\s+tests\//.test(log);

const steps: Step[] = [
  {
    id: 'typecheck',
    what: 'tsc (tsconfig.json and tsconfig.sim.json)',
    phase: 1,
    lane: 'static',
    commands: () => [
      { label: 'tsc', cmd: ['npx', 'tsc', '--noEmit'] },
      { label: 'tsc sim', cmd: ['npx', 'tsc', '--noEmit', '-p', 'tsconfig.sim.json'] },
    ],
  },
  {
    id: 'lint',
    what: 'eslint (src, tests, tools, functions, configs)',
    phase: 1,
    lane: 'static',
    commands: () => [
      { label: 'eslint', cmd: ['npx', 'tsx', 'tools/qa/lint-ratchet.ts', '--errors-only', '--output', join(out, 'eslint.json')] },
    ],
  },
  {
    id: 'lint-ratchet',
    what: 'per-rule warning counts must not rise (tools/qa/lint-baseline.json)',
    phase: 1,
    lane: 'static',
    needs: 'lint',
    commands: () => [{ label: 'ratchet', cmd: ['npx', 'tsx', 'tools/qa/lint-ratchet.ts', '--input', join(out, 'eslint.json')] }],
  },
  {
    id: 'acceptance-doc',
    what: 'docs/qa/level-acceptance.md rows contain the numbers of tools/qa/acceptance/targets.ts',
    phase: 1,
    lane: 'static',
    commands: () => [{ label: 'check-doc', cmd: ['npx', 'tsx', 'tools/qa/acceptance/check-doc.ts'] }],
  },
  {
    id: 'unit',
    what: 'npm test (remote, local fallback on runner failure)',
    phase: 0,
    lane: 'unit',
    commands: () => [{ label: 'remote npm test', cmd: remote(['npm', 'test']) }],
    localFallback: { when: noVitestVerdict, commands: () => [{ label: 'local npm test', cmd: ['npm', 'test'] }] },
  },
  {
    id: 'interactions',
    what: 'tests/nightly/mission-interactions (remote)',
    phase: 0,
    lane: 'interactions',
    commands: () => [
      {
        label: 'remote interactions',
        cmd: remote(['npx', 'vitest', 'run', 'tests/nightly/mission-interactions.test.ts', '--configLoader', 'runner']),
      },
    ],
  },
  {
    id: 'build',
    what: 'public production build (reused by smoke)',
    phase: 2,
    lane: 'browser',
    commands: () => [{ label: 'build', cmd: ['npm', 'run', 'build'] }],
  },
  {
    id: 'level-position-offset',
    what: 'campaign fingerprints and save tests with campaign positions offset by one',
    phase: 1,
    lane: 'static',
    commands: () => [{ label: 'position-offset-gate', cmd: ['npm', 'run', '-s', 'verify:level-position-offset'] }],
  },
  {
    id: 'level-order-pad',
    what: 'campaign fingerprints and save tests with an inert package prepended to registry order',
    phase: 1,
    lane: 'static',
    commands: () => [{ label: 'order-pad-gate', cmd: ['npm', 'run', '-s', 'verify:level-order-pad'] }],
  },
  {
    id: 'smoke',
    what: 'npm run test:smoke (QA build + the public build above)',
    phase: 2,
    lane: 'browser',
    needs: 'build',
    flake:
      /Target page, context or browser has been closed|browserType\.launch|ECONNREFUSED|took [\d.]+ s, over the \d+ s budget|\(\s*[01]ms\)/,
    commands: () => [
      { label: 'smoke', cmd: ['npm', 'run', 'test:smoke'], env: { SMOKE_PUBLIC_DIST: publicDist, E2E_PORT: String(port + 1) } },
    ],
  },
  {
    id: 'scene',
    what: 'npm run scene:gate (curated Scene Lab rows, then qa:vehicle-motion and the native L9/L7/L4 vehicle motion)',
    phase: 2,
    lane: 'browser',
    flake: /Execution context was destroyed|Target page, context or browser has been closed|ECONNREFUSED/,
    commands: () => [{ label: 'scene:gate', cmd: ['npm', 'run', 'scene:gate'], env: { SCENE_PORT: String(port + 2) } }],
  },
  {
    id: 'threat',
    what: 'qa:threat in two shards + merge; every skilled route completes',
    phase: 2,
    lane: 'threat',
    commands: () => [
      ...[1, 2].map(i => ({
        label: `threat shard ${i}`,
        cmd: ['npm', 'run', 'qa:threat', '--', '--shard', `${i}/2`, '--out', `test-results/threat-shard-${i}`],
      })),
      {
        label: 'threat merge',
        cmd: [
          'npm',
          'run',
          'qa:threat',
          '--',
          '--merge',
          'test-results/threat-shard-1,test-results/threat-shard-2',
          '--out',
          'test-results/qa-threat',
        ],
      },
    ],
    verdict: log => {
      const incomplete = log.split('\n').filter(line => /qa:threat\] L\d+: skilled/.test(line) && !/skilled complete/.test(line));
      return incomplete.length ? `incomplete skilled route: ${incomplete.map(l => l.trim().slice(0, 120)).join(' | ')}` : null;
    },
  },
];

function parseList(flag: string): string[] {
  const i = process.argv.indexOf(flag);
  if (i < 0) return [];
  const ids = (process.argv[i + 1] ?? '').split(',').filter(Boolean);
  const unknown = ids.filter(id => !steps.some(s => s.id === id));
  if (unknown.length) throw new Error(`${flag}: unknown step(s) ${unknown.join(', ')}; steps: ${steps.map(s => s.id).join(', ')}`);
  return ids;
}

function runCommand(c: Command, log: NodeJS.WritableStream): Promise<{ code: number; text: string }> {
  return new Promise(resolve => {
    log.write(`\n$ ${c.cmd.join(' ')}\n`);
    let text = '';
    const child = spawn(c.cmd[0]!, c.cmd.slice(1), { env: { ...process.env, FORCE_COLOR: '0', ...c.env }, shell: false });
    const take = (data: Buffer) => {
      text += data.toString();
      log.write(data);
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', error => {
      text += String(error);
      resolve({ code: 127, text });
    });
    child.on('close', (code, signal) => resolve({ code: code ?? (signal ? 128 : 1), text }));
  });
}

async function runCommands(commands: Command[], logPath: string, append: boolean): Promise<{ code: number; text: string }> {
  const log = createWriteStream(logPath, { flags: append ? 'a' : 'w' });
  let text = '';
  let code = 0;
  try {
    for (const c of commands) {
      const r = await runCommand(c, log);
      text += r.text;
      if (r.code !== 0) {
        code = r.code;
        break;
      }
    }
  } finally {
    await new Promise(resolve => log.end(resolve));
  }
  return { code, text };
}

async function runStep(step: Step, results: Map<string, Result>): Promise<Result> {
  const logPath = join(out, `${step.id}.log`);
  const started = performance.now();
  const base = { id: step.id, what: step.what, log: logPath };
  if (step.needs && results.get(step.needs)?.status !== 'pass') {
    const result: Result = { ...base, status: 'skip', exitCode: null, seconds: 0, attempts: 0, note: `needs ${step.needs}` };
    results.set(step.id, result);
    return result;
  }
  console.log(`[gate] ${step.id}: start`);
  let attempts = 1;
  let note: string | undefined;
  let { code, text } = await runCommands(step.commands(), logPath, false);
  if (code !== 0 && step.localFallback?.when(text, code)) {
    note = `remote runner gave no verdict (exit ${code}); ran locally`;
    attempts++;
    ({ code, text } = await runCommands(step.localFallback.commands(), logPath, true));
  } else if (code !== 0 && step.flake?.test(text)) {
    note = `retried once: ${step.flake.exec(text)![0].trim().slice(0, 80)}`;
    attempts++;
    ({ code, text } = await runCommands(step.commands(), logPath, true));
  }
  const verdict = code === 0 ? step.verdict?.(text) : null;
  if (verdict) note = [note, verdict].filter(Boolean).join('; ');
  const result: Result = {
    ...base,
    status: code === 0 && !verdict ? 'pass' : 'fail',
    exitCode: code,
    seconds: Math.round((performance.now() - started) / 100) / 10,
    attempts,
    ...(note ? { note } : {}),
  };
  if (step.id === 'build' && result.status === 'pass') {
    rmSync(publicDist, { recursive: true, force: true });
    cpSync('dist', publicDist, { recursive: true });
  }
  results.set(step.id, result);
  console.log(`[gate] ${step.id}: ${result.status} (exit ${code}, ${result.seconds} s${note ? `, ${note}` : ''})`);
  return result;
}

async function main(): Promise<number> {
  if (process.argv.includes('--list')) {
    for (const s of steps) console.log(`${s.id.padEnd(13)} ${s.what}`);
    return 0;
  }
  const only = parseList('--only'),
    skip = parseList('--skip');
  const selected = steps.filter(s => (!only.length || only.includes(s.id)) && !skip.includes(s.id));
  mkdirSync(out, { recursive: true });
  const startedAt = new Date().toISOString();
  const started = performance.now();
  const results = new Map<string, Result>();
  const runPhase = (phase: 0 | 1 | 2) => {
    const lanes = new Map<string, Step[]>();
    for (const s of selected.filter(s => s.phase === phase)) lanes.set(s.lane, [...(lanes.get(s.lane) ?? []), s]);
    return Promise.all(
      [...lanes.values()].map(async lane => {
        for (const s of lane) await runStep(s, results);
      }),
    );
  };
  const remoteSteps = runPhase(0);
  await runPhase(1);
  await runPhase(2);
  await remoteSteps;
  const ordered = steps.filter(s => results.has(s.id)).map(s => results.get(s.id)!);
  const ok = ordered.every(r => r.status === 'pass');
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const summary = {
    ok,
    startedAt,
    seconds: Math.round((performance.now() - started) / 1000),
    commit: git('rev-parse', 'HEAD'),
    dirty: git('status', '--porcelain', '--untracked-files=no') !== '',
    skipped: steps.filter(s => !selected.includes(s)).map(s => s.id),
    steps: ordered,
  };
  writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(
    `\nGATE ${ok ? 'PASS' : 'FAIL'}  ${summary.commit.slice(0, 10)}${summary.dirty ? ' (dirty tree)' : ''}  ${summary.seconds} s`,
  );
  for (const r of ordered)
    console.log(
      `  ${r.status.toUpperCase().padEnd(4)} ${r.id.padEnd(13)} ${String(r.seconds).padStart(6)} s  exit ${String(r.exitCode ?? '-').padEnd(3)}${r.attempts > 1 ? ` x${r.attempts}` : '   '}  ${r.note ?? ''}`,
    );
  if (summary.skipped.length) console.log(`  skipped: ${summary.skipped.join(', ')}`);
  console.log(`  logs: ${out}/<step>.log, summary: ${out}/summary.json`);
  if (!existsSync(join(out, 'summary.json'))) return 2;
  return ok ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`[gate] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
