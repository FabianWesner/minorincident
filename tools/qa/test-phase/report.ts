/**
 * TEST-phase bookkeeping for tools/qa/test-phase.sh: which levels diverged, which lanes may own a diverged level,
 * which lanes own a failing test, and the one summary report. Pure functions plus a small CLI:
 *   report.ts diverged <fingerprint.log>                    comma list of levels with a DIVERGED case
 *   report.ts candidates <lanes.json> <level>              lane indexes whose plan reaches the level (space separated)
 *   report.ts bisect-levels <lanes.json> <index> <L1,L4>   diverged levels that lane must re-run alone onto main
 *   report.ts needs-main <lanes.json> <out-dir> <L1,L4>     diverged levels to re-run on main itself
 *   report.ts attribute <lanes.json> <out-dir> <L1,L4>      attribution JSON (owners and method per diverged level)
 *   report.ts collect <in-dir> <out-dir> <integration-sha> assembles <out-dir>/result.json from the step outputs (runner)
 *   report.ts summary <in-dir> <out-dir> <worktree>         writes <out-dir>/summary.{json,md} (Mac, after the pull)
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildGraph, importChain, type Graph } from '../changed/graph';
import { levelOf, levelsNamed, withoutCompositionRoots } from '../changed/plan';
import type { AcceptOutcome } from '../accept/outcome';

export type Lane = {
  branch: string;
  head: string;
  merged: boolean;
  conflict?: string;
  changed: string[];
  fingerprintLevels: string[];
};
export type Failure = { file: string; name: string; message: string };
export type Step = { id: string; exit: number; seconds: number };
/** level -> lanes that changed it alone ('main' = the baseline itself; 'interaction' = only the combination). */
export type Attribution = Record<string, { owners: string[]; method: string }>;

export function divergedLevels(log: string): string[] {
  const levels = new Set<string>();
  for (const match of log.matchAll(/^\[fingerprint\] (?:DIVERGED (L\d+) |(L\d+) \S+ \S+: no baseline case)/gm))
    levels.add(match[1] ?? match[2]);
  return [...levels].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}

export const candidates = (lanes: Lane[], level: string): number[] =>
  lanes.flatMap((lane, index) => (lane.merged && lane.fingerprintLevels.includes(level) ? [index] : []));

/** Diverged levels lane `index` must re-run alone: those where it is one of two or more candidates. */
export const bisectLevels = (lanes: Lane[], index: number, diverged: readonly string[]): string[] =>
  diverged.filter(level => {
    const c = candidates(lanes, level);
    return c.length >= 2 && c.includes(index);
  });

/** What a lane-alone (or main) re-run found: levels run, levels diverged, or an apply error. */
export type BisectRun = { levels: string[]; diverged: string[]; error?: string };

/** Levels to check on main itself: no lane reaches them, or every candidate diverged alone (a stale baseline?). */
export function needsMain(lanes: Lane[], runs: ReadonlyMap<string, BisectRun>, diverged: readonly string[]): string[] {
  return diverged.filter(level => {
    const c = candidates(lanes, level);
    if (!c.length) return true;
    return c.length >= 2 && c.every(index => runs.get(String(index))?.diverged.includes(level));
  });
}

export function attribute(lanes: Lane[], runs: ReadonlyMap<string, BisectRun>, diverged: readonly string[]): Attribution {
  const out: Attribution = {};
  const main = runs.get('main');
  for (const level of diverged) {
    const c = candidates(lanes, level);
    const names = (indexes: number[]) => indexes.map(index => lanes[index].branch);
    if (main?.levels.includes(level) && main.diverged.includes(level)) {
      out[level] = { owners: ['main'], method: 'main alone already differs from base.json (stale baseline)' };
    } else if (!c.length) {
      out[level] = { owners: [], method: "no lane's plan reaches this level; it diverges only in the integration (missed reach?)" };
    } else if (c.length === 1) {
      out[level] = { owners: names(c), method: 'only lane that can reach this level (not re-run)' };
    } else {
      const alone = c.filter(index => runs.get(String(index))?.diverged.includes(level));
      const failed = c.filter(index => runs.get(String(index))?.error);
      out[level] = alone.length
        ? { owners: names(alone), method: `re-run with each of ${names(c).join(', ')} applied alone onto main` }
        : {
            owners: ['interaction'],
            method: `no lane alone diverges; only the combination of ${names(c).join(', ')}${failed.length ? ` (patch failed for ${names(failed).join(', ')})` : ''}`,
          };
    }
  }
  return out;
}

/** Re-run results written by the runner: bisect/<name>.levels, .log, .error. */
export function readRuns(dir: string): Map<string, BisectRun> {
  const runs = new Map<string, BisectRun>();
  if (!existsSync(dir)) return runs;
  for (const file of readdirSync(dir)) {
    const name = file.replace(/\.(levels|log|error)$/, '');
    if (runs.has(name)) continue;
    const read = (ext: string) => (existsSync(join(dir, `${name}.${ext}`)) ? readFileSync(join(dir, `${name}.${ext}`), 'utf8') : undefined);
    const error = read('error')?.trim();
    runs.set(name, {
      levels: (read('levels') ?? '').trim().split(',').filter(Boolean),
      diverged: divergedLevels(read('log') ?? ''),
      ...(error ? { error } : {}),
    });
  }
  return runs;
}

/** Failing tests of a Vitest JSON report (repository-relative file, full test name, first message line). */
export function vitestFailures(
  report: {
    testResults?: {
      name: string;
      message?: string;
      assertionResults?: { status: string; fullName: string; failureMessages?: string[] }[];
    }[];
  },
  root: string,
): Failure[] {
  const out: Failure[] = [];
  for (const file of report.testResults ?? []) {
    // Reports come from runner job dirs: keep the repository-relative part (tests/...).
    const rel = (file.name.startsWith(root) ? file.name.slice(root.length).replace(/^\//, '') : file.name).replace(/^.*?\/(?=tests\/)/, '');
    const failed = (file.assertionResults ?? []).filter(row => row.status === 'failed');
    for (const row of failed)
      out.push({ file: rel, name: row.fullName, message: (row.failureMessages?.[0] ?? '').split('\n')[0].slice(0, 200) });
    // A file that failed to load has no assertion results, only a message.
    if (!failed.length && file.message)
      out.push({ file: rel, name: '(file failed to load)', message: file.message.split('\n')[0].slice(0, 200) });
  }
  return out;
}

/** Lanes that changed the test file, a module it imports, or the package of a level it names. */
export function testOwners(
  failure: Failure,
  lanes: Lane[],
  graph: Graph,
  sources: ReadonlyMap<string, string>,
  levels: readonly string[],
): string[] {
  const named = levelsNamed(sources.get(failure.file) ?? '', levels);
  return lanes
    .filter(lane => lane.merged)
    .filter(
      lane =>
        lane.changed.includes(failure.file) ||
        !!importChain(graph, failure.file, new Set(lane.changed)) ||
        lane.changed.some(file => {
          const level = levelOf(file);
          return !!level && named.includes(level);
        }),
    )
    .map(lane => lane.branch);
}

export type PhaseResult = {
  integration: string;
  steps: Step[];
  fingerprintLevels: string[];
  diverged: string[];
  attribution: Attribution;
  acceptanceLevels: string[];
  acceptance?: AcceptOutcome;
  failures: Failure[];
};

export function renderSummary(lanes: Lane[], result: PhaseResult, owners: Map<Failure, string[]>): { json: object; md: string } {
  const perLane = lanes.map(lane => {
    const tests = result.failures.filter(f => owners.get(f)?.includes(lane.branch));
    const fingerprints = Object.entries(result.attribution)
      .filter(([, a]) => a.owners.includes(lane.branch))
      .map(([level]) => level);
    const pass = lane.merged && !tests.length && !fingerprints.length;
    return {
      branch: lane.branch,
      head: lane.head,
      merged: lane.merged,
      conflict: lane.conflict,
      verdict: !lane.merged ? 'CONFLICT' : pass ? 'PASS' : 'CHECK',
      tests,
      fingerprints,
    };
  });
  const unowned = result.failures.filter(f => !owners.get(f)?.length);
  const ok = result.steps.every(step => step.exit === 0);
  const lines = [
    `# TEST phase: ${ok ? 'PASS' : 'FAIL'} — integration ${result.integration.slice(0, 10)}`,
    '',
    '| step | result | wall |',
    '|---|---|---|',
    ...result.steps.map(step => `| ${step.id} | ${step.exit === 0 ? 'pass' : `FAIL (${step.exit})`} | ${step.seconds} s |`),
    '',
    `Fingerprint levels run: ${result.fingerprintLevels.join(',') || 'none'}; diverged: ${result.diverged.join(',') || 'none'}.`,
    `Acceptance levels: ${result.acceptanceLevels.join(',') || 'none'}${
      result.acceptance
        ? ` — machine rows failing: ${result.acceptance.machineFailing.join(', ') || 'none'}; policy errors: ${result.acceptance.policyErrors.length}; threat flags: ${result.acceptance.threatFlags.join(', ') || 'none'}; open review rows (not a gate): ${result.acceptance.reviewRows}`
        : ''
    }.`,
    '',
    '## Per lane',
    '',
    '| lane | head | verdict | failing tests | fingerprints changed |',
    '|---|---|---|---|---|',
    ...perLane.map(
      lane =>
        `| ${lane.branch} | ${lane.head.slice(0, 8)} | ${lane.verdict}${lane.conflict ? ` (${lane.conflict})` : ''} | ${lane.tests.map(t => `${t.file} › ${t.name}`).join('<br>') || '—'} | ${lane.fingerprints.join(', ') || '—'} |`,
    ),
    '',
    '## Fingerprint attribution',
    '',
    ...(Object.keys(result.attribution).length
      ? Object.entries(result.attribution).map(([level, a]) => `- ${level}: ${a.owners.join(', ') || 'nobody'} (${a.method})`)
      : ['- no level diverged']),
    '',
    '## Failing tests',
    '',
    ...(result.failures.length
      ? result.failures.map(
          f => `- ${f.file} › ${f.name} — owner: ${owners.get(f)?.join(', ') || 'none of the lanes (main or interaction)'} — ${f.message}`,
        )
      : ['- none']),
    '',
  ];
  return { json: { ...result, lanes: perLane, unowned }, md: lines.join('\n') };
}

const cli = process.argv[1]?.endsWith('report.ts') ? process.argv.slice(2) : [];
if (cli[0] === 'diverged') console.log(divergedLevels(existsSync(cli[1]) ? readFileSync(cli[1], 'utf8') : '').join(','));
const lanesOf = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Lane[];
const list = (text: string | undefined) => (text ?? '').split(',').filter(Boolean);
if (cli[0] === 'candidates') console.log(candidates(lanesOf(cli[1]), cli[2]).join(' '));
if (cli[0] === 'bisect-levels') console.log(bisectLevels(lanesOf(cli[1]), Number(cli[2]), list(cli[3])).join(','));
if (cli[0] === 'needs-main') console.log(needsMain(lanesOf(cli[1]), readRuns(join(cli[2], 'bisect')), list(cli[3])).join(','));
if (cli[0] === 'attribute')
  console.log(JSON.stringify(attribute(lanesOf(cli[1]), readRuns(join(cli[2], 'bisect')), list(cli[3])), null, 1));
if (cli[0] === 'collect') {
  const [, input, output, integration] = cli;
  const read = <T>(file: string, fallback: T): T =>
    existsSync(join(output, file)) ? (JSON.parse(readFileSync(join(output, file), 'utf8')) as T) : fallback;
  const steps = existsSync(join(output, 'steps.jsonl'))
    ? readFileSync(join(output, 'steps.jsonl'), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(line => JSON.parse(line) as Step)
    : [];
  const root = process.cwd();
  const failures = ['unit.json', 'architecture.json'].flatMap(file => vitestFailures(read(file, {}), root));
  const plan = read<{ fingerprintLevels: string[]; acceptanceLevels: string[] }>('plan.json', {
    fingerprintLevels: [],
    acceptanceLevels: [],
  });
  const result: PhaseResult = {
    integration,
    steps,
    fingerprintLevels: plan.fingerprintLevels,
    diverged: divergedLevels(existsSync(join(output, 'fingerprints.log')) ? readFileSync(join(output, 'fingerprints.log'), 'utf8') : ''),
    attribution: read('attribution.json', {}),
    acceptanceLevels: plan.acceptanceLevels,
    acceptance: read<AcceptOutcome | undefined>('acceptance-outcome.json', undefined),
    failures,
  };
  void input;
  writeFileSync(join(output, 'result.json'), JSON.stringify(result, null, 1) + '\n');
}
if (cli[0] === 'summary') {
  const [, input, output, worktree] = cli;
  const lanes = JSON.parse(readFileSync(join(input, 'lanes.json'), 'utf8')) as Lane[];
  const result = JSON.parse(readFileSync(join(output, 'result.json'), 'utf8')) as PhaseResult;
  const { execFileSync } = await import('node:child_process');
  const files = execFileSync('git', ['-C', worktree, 'ls-files', 'src', 'tools', 'tests'], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  const sources = new Map(
    files.map(file => [
      file,
      /\.(ts|tsx|mts|js|mjs)$/.test(file) && existsSync(join(worktree, file)) ? readFileSync(join(worktree, file), 'utf8') : '',
    ]),
  );
  const levels = [...new Set(files.map(file => /^src\/levels\/(L\d+)\/index\.ts$/.exec(file)?.[1]).filter((l): l is string => !!l))];
  const graph = withoutCompositionRoots(buildGraph(sources));
  const owners = new Map(result.failures.map(f => [f, testOwners(f, lanes, graph, sources, levels)] as const));
  const { json, md } = renderSummary(lanes, result, owners);
  writeFileSync(join(output, 'summary.json'), JSON.stringify(json, null, 1) + '\n');
  writeFileSync(join(output, 'summary.md'), md);
  console.log(md);
}
