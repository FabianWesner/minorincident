/**
 * npm run test:changed [-- options]: run only the tests a lane's change can reach, in isolation, without waiting.
 *   (no option)        plan vs main, then run the chosen Vitest files locally (--maxWorkers=1) if the Mac has headroom
 *   --plan             print the plan only (paste its "For the TEST phase" block into the lane README)
 *   --json             print the plan as JSON (used by tools/qa/test-phase.sh)
 *   --remote           run the chosen and deferred Vitest files in ONE tools/remote/run.sh job instead (rules: at most one
 *                      remote job per lane per ~4 h); also used automatically when the Mac is busy and --remote is given
 *   --base <ref>       compare against <ref> instead of main (merge-base is used)
 *   --branch <ref>     plan for <ref>'s commits (main...ref) instead of this worktree's diff (no run, implies --plan)
 *   --budget <s>       estimated runner seconds that may run now (default 120); the rest is deferred to the TEST phase
 *   --record-timings <vitest-json>   refresh tools/qa/changed/timings.json from a Vitest JSON report
 * Exit codes: Vitest's exit code when it ran; 0 for --plan; 75 when the run was deferred (Mac busy, no --remote).
 * Selection rules: tools/qa/changed/plan.ts. Usage: docs/reports/g-test-flow/README.md.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { matchesGlob } from 'node:path';
import { parseArgs } from 'node:util';
import { buildGraph } from './changed/graph';
import { planTests, type Plan, type Project } from './changed/plan';
import { vitestEntry } from './changed/vitestEntry';

const { values } = parseArgs({
  options: {
    plan: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
    remote: { type: 'boolean', default: false },
    base: { type: 'string', default: 'main' },
    branch: { type: 'string' },
    budget: { type: 'string', default: '120' },
    'record-timings': { type: 'string' },
  },
});

const timingsPath = 'tools/qa/changed/timings.json';
const macOk = process.env.MAC_OK ?? '/private/tmp/claude-501/s/703325048040/scratchpad/mac-ok.sh';
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 << 20 });
const lines = (text: string) => text.split('\n').filter(Boolean);

if (values['record-timings']) {
  const report = JSON.parse(readFileSync(values['record-timings'], 'utf8')) as {
    testResults: { name: string; startTime: number; endTime: number }[];
  };
  const current = JSON.parse(readFileSync(timingsPath, 'utf8')) as { source: string; seconds: Record<string, number> };
  const root = process.cwd() + '/';
  for (const result of report.testResults)
    current.seconds[result.name.replace(root, '').replace(/^.*?\/(?=tests\/)/, '')] =
      Math.round((result.endTime - result.startTime) / 100) / 10;
  current.source = `${values['record-timings']} (${new Date().toISOString().slice(0, 10)}); runner seconds per file`;
  current.seconds = Object.fromEntries(Object.entries(current.seconds).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(timingsPath, JSON.stringify(current, null, 1) + '\n');
  console.log(`[test:changed] recorded ${report.testResults.length} file timings into ${timingsPath}`);
  process.exit(0);
}

const base = git('merge-base', values.branch ?? 'HEAD', values.base).trim();
const head = values.branch ?? 'HEAD';
const changed = [
  ...new Set([
    ...lines(git('diff', '--name-only', base, head)),
    ...(values.branch ? [] : [...lines(git('diff', '--name-only', 'HEAD')), ...lines(git('ls-files', '-o', '--exclude-standard'))]),
  ]),
].sort();
const importDiff = values.branch
  ? git('diff', '-U0', base, head, '--', '*.ts', '*.mts', '*.js', '*.mjs')
  : git('diff', '-U0', base, '--', '*.ts', '*.mts', '*.js', '*.mjs');
const importLinesChanged =
  /^[+-]\s*(import|export[^=]*from)\s/m.test(importDiff) ||
  changed.some(file => /\.(ts|mts)$/.test(file) && !lines(git('ls-files', '--', file)).length);

// Sources of the tree the plan is for (this worktree; with --branch, that branch's tree).
const sources = new Map<string, string>();
const scanned = ['src', 'tools', 'tests'];
if (values.branch) {
  for (const file of lines(git('ls-tree', '-r', '--name-only', head, '--', ...scanned))) {
    sources.set(file, /\.(ts|tsx|mts|js|mjs)$/.test(file) ? git('show', `${head}:${file}`) : '');
  }
} else {
  for (const file of [
    ...lines(git('ls-files', '--', ...scanned)),
    ...lines(git('ls-files', '-o', '--exclude-standard', '--', ...scanned)),
  ]) {
    if (!existsSync(file)) continue;
    sources.set(file, /\.(ts|tsx|mts|js|mjs)$/.test(file) ? readFileSync(file, 'utf8') : '');
  }
}

const config = (await import('../../vitest.config')).default as {
  test: { projects: { test: { name: string; include?: string[]; exclude?: string[] } }[] };
};
const projects: Project[] = config.test.projects.map(p => ({
  name: p.test.name,
  include: p.test.include ?? [],
  exclude: p.test.exclude ?? [],
}));
const testProjects = new Map<string, string>();
for (const file of sources.keys()) {
  if (!file.endsWith('.test.ts')) continue;
  const project = projects.find(p => p.include.some(g => matchesGlob(file, g)) && !p.exclude.some(g => matchesGlob(file, g)));
  testProjects.set(file, project?.name ?? 'none');
}
const levels = [
  ...new Set([...sources.keys()].map(file => /^src\/levels\/(L\d+)\/index\.ts$/.exec(file)?.[1]).filter((l): l is string => !!l)),
].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
const timings = (JSON.parse(readFileSync(timingsPath, 'utf8')) as { seconds: Record<string, number> }).seconds;

const plan = planTests({
  base,
  changed,
  graph: buildGraph(sources),
  sources,
  testProjects,
  timings,
  levels,
  importLinesChanged,
  budgetSeconds: Number(values.budget),
});

function testPhaseBlock(p: Plan): string {
  const fp = p.fingerprintLevels.map(row => row.level);
  return [
    'For the TEST phase (from `npm run test:changed -- --plan`):',
    `- Vitest deferred: ${p.deferred.length ? p.deferred.map(t => t.file).join(', ') : 'none'}`,
    `- Full suite needed: ${p.fullSuite.needed ? `yes (${p.fullSuite.reason})` : 'no'}`,
    `- Architecture guards: ${p.architecture.needed ? 'yes' : 'no'} (${p.architecture.reason})`,
    `- Fingerprint levels: ${fp.length ? fp.join(',') : 'none'}`,
    `- Acceptance: ${fp.length ? `levels among ${fp.join(',')} whose fingerprints change` : 'none'}`,
  ].join('\n');
}

if (values.json) {
  console.log(JSON.stringify(plan, null, 1));
  process.exit(0);
}
const est = (rows: { seconds: number }[]) => Math.round(rows.reduce((sum, row) => sum + row.seconds, 0));
console.log(`[test:changed] ${changed.length} changed file(s) vs ${values.base} (${base.slice(0, 8)})`);
for (const file of changed) console.log(`  ${file}`);
console.log(`[test:changed] run now (${plan.run.length} files, ~${est(plan.run)} runner-s):`);
for (const t of plan.run) console.log(`  ${t.file} [${t.project}, ~${t.seconds} s] — ${t.reason}`);
console.log(`[test:changed] deferred to the TEST phase (${plan.deferred.length} files, ~${est(plan.deferred)} runner-s):`);
for (const t of plan.deferred) console.log(`  ${t.file} [${t.project}, ~${t.seconds} s] — ${t.reason}`);
console.log(`[test:changed] fingerprints: ${plan.fingerprintLevels.length ? '' : 'none'}`);
for (const row of plan.fingerprintLevels) console.log(`  ${row.level} — ${row.reason}`);
for (const note of plan.notes) console.log(`[test:changed] note: ${note}`);
console.log('\n' + testPhaseBlock(plan));
if (values.plan || values.branch) process.exit(0);

// Locally Vitest comes from wherever this worktree resolves it (often the main checkout's node_modules); the runner
// installs node_modules inside its job dir.
const vitest = (files: string[], workers: number, entry = vitestEntry(process.cwd())) => [
  'node',
  entry,
  'run',
  ...[...new Set(files.map(file => testProjects.get(file)!))].flatMap(project => ['--project', project]),
  '--configLoader',
  'runner',
  `--maxWorkers=${workers}`,
  ...files,
];
const local = plan.run.map(t => t.file);
if (!local.length && !values.remote) {
  console.log('[test:changed] nothing to run now');
  process.exit(0);
}
const kind = local.length > 1 || est(plan.run) > 30 ? 'heavy' : 'light';
const headroom =
  !existsSync(macOk) || spawnSync('sh', [macOk, kind], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }).status === 0;
if (values.remote || !headroom) {
  if (!values.remote) {
    console.log(`[test:changed] deferred: the Mac has no headroom for ${kind} work now. Keep coding and rerun later, or add --remote.`);
    process.exit(75);
  }
  const files = [...local, ...plan.deferred.filter(t => !t.project.startsWith('architecture')).map(t => t.file)];
  console.log(`[test:changed] remote: ${files.length} files in one run.sh job`);
  const run = spawnSync(
    'sh',
    [
      'tools/remote/run.sh',
      process.cwd(),
      '--env',
      'NODE_OPTIONS=--max-old-space-size=4096',
      '--',
      ...vitest(files, 1, 'node_modules/vitest/vitest.mjs'),
    ],
    { stdio: 'inherit' },
  );
  process.exit(run.status ?? 1);
}
console.log(`[test:changed] local (${kind}, Mac ok): ${local.length} files, --maxWorkers=1`);
const t0 = Date.now();
const run = spawnSync(vitest(local, 1)[0], vitest(local, 1).slice(1), { stdio: 'inherit' });
console.log(`[test:changed] local run: exit ${run.status} in ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(run.status ?? 1);
