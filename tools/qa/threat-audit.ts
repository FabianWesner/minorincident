import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { runnerLevels, type RunnerLevel } from '../sim-runner/levels';
import { proveThreatAudit, provePassiveFrom } from './threat/proof';
import { renderReport } from './threat/report';
import { runStages, type StageResult } from './threat/stageJobs';
import { provenance } from './accept/probe';
import { levelReceipts, type AuditReceipt, type LevelReceipt } from './threat/verdict';
export type { LevelReceipt, AuditReceipt } from './threat/verdict';

const { values } = parseArgs({
  options: {
    maxWorkers: { type: 'string', default: '4' },
    levels: { type: 'string' },
    out: { type: 'string', default: 'test-results/qa-threat' },
    report: { type: 'string' },
    proof: { type: 'boolean' },
    'passive-from': { type: 'string' },
    /** `i/n`: run only shard i (1-based) of n; writes shard-i.json instead of receipts. */
    shard: { type: 'string' },
    /** Comma-separated shard output directories whose stage results replace running the simulation. */
    merge: { type: 'string' },
  },
});
const maxWorkers = Number(values.maxWorkers);
if (!Number.isInteger(maxWorkers) || maxWorkers < 1 || maxWorkers > 4) throw new Error('--maxWorkers must be 1–4');
if (values.proof) {
  await proveThreatAudit();
  process.exit(0);
}
if (values['passive-from']) {
  await provePassiveFrom(values['passive-from'], values.out!, values.report);
  process.exit(0);
}
const selected = values.levels ? (values.levels.split(',') as RunnerLevel[]) : [...runnerLevels];
if (selected.some(level => !runnerLevels.includes(level)) || new Set(selected).size !== selected.length)
  throw new Error('--levels must be comma-separated unique L1–L10 IDs');
const git = (...args: string[]): string | null => {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  } // run.sh uses a commit-less manifest repo; its caller supplies provenance.
};
const revision = process.env.QA_THREAT_REVISION ?? git('rev-parse', 'HEAD') ?? 'manifest-only';
const mainRevision = process.env.QA_THREAT_MAIN_REVISION ?? git('rev-parse', 'refs/heads/main') ?? 'not-supplied';
const sourceMatchesMain =
  process.env.QA_THREAT_SOURCE_MATCHES_MAIN !== undefined
    ? process.env.QA_THREAT_SOURCE_MATCHES_MAIN === 'true'
    : mainRevision === 'not-supplied'
      ? null
      : git('diff', mainRevision, '--', 'src', 'public') === '' &&
        git('ls-files', '--others', '--exclude-standard', '--', 'src', 'public') === '';
const started = performance.now();
await mkdir(values.out!, { recursive: true });
const shardMatch = values.shard?.match(/^([1-9]\d*)\/([1-9]\d*)$/);
if (values.shard && (!shardMatch || Number(shardMatch[1]) > Number(shardMatch[2]))) throw new Error('--shard must be i/n with 1 <= i <= n');
if (shardMatch && values.merge) throw new Error('--shard and --merge are exclusive');
let stages: Map<string, StageResult>,
  shardWall = 0;
if (values.merge) {
  stages = new Map();
  for (const dir of values.merge.split(',')) {
    const part = JSON.parse(await readFile(join(dir, 'shard.json'), 'utf8')) as { seconds: number; results: StageResult[] };
    shardWall = Math.max(shardWall, part.seconds);
    for (const row of part.results) {
      if (stages.has(row.job.id)) throw new Error(`Stage ${row.job.id} appears in two shards`);
      stages.set(row.job.id, row);
    }
  }
} else
  stages = await runStages(
    selected,
    maxWorkers,
    shardMatch ? { index: Number(shardMatch[1]) - 1, count: Number(shardMatch[2]) } : undefined,
  );
if (shardMatch) {
  const seconds = (performance.now() - started) / 1000;
  await writeFile(join(values.out!, 'shard.json'), JSON.stringify({ seconds, results: [...stages.values()] }) + '\n');
  console.log(`[qa:threat] shard ${values.shard}: ${stages.size} stages in ${seconds.toFixed(1)}s`);
  process.exit([...stages.values()].some(row => row.error) ? 1 : 0);
}
await writeFile(
  join(values.out!, 'stages.json'),
  JSON.stringify(
    [...stages.values()].map(({ job, seconds, startedAt, endedAt, error, split }) => ({
      ...job,
      seconds,
      startedAt,
      endedAt,
      ...(split ? { split } : {}),
      ...(error ? { error } : {}),
    })),
    null,
    2,
  ) + '\n',
);
const levels: LevelReceipt[] = await levelReceipts(stages, selected, values.out!);
const seconds = values.merge ? shardWall : (performance.now() - started) / 1000;
const flags = levels.flatMap(level => level.passiveFlags.map(flag => `${level.level}/${flag}`));
if (values.report && sourceMatchesMain !== true) flags.push('BASELINE_MAIN_SOURCE_NOT_VERIFIED');
const receipt: AuditReceipt = {
  ...provenance(revision),
  mainRevision,
  sourceMatchesMain,
  seed: 1,
  policy: 'kiting + passive',
  tier: 'low',
  workers: maxWorkers,
  seconds,
  flags,
  levels,
};
await writeFile(join(values.out!, 'audit.json'), JSON.stringify(receipt, null, 2) + '\n');
const reportPath = values.report ?? join(values.out!, 'README.md');
await mkdir(dirname(reportPath), { recursive: true });
await writeFile(reportPath, renderReport(receipt, !!values.report));
if (values.report) await writeFile(join(dirname(reportPath), 'baseline.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(`[qa:threat] ${seconds.toFixed(1)}s; ${flags.length} fail flags; ${reportPath}`);
process.exitCode = flags.length ? 1 : 0;
