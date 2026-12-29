/**
 * Hash-matched storage for threat stage results: always for the ten-run skilled stages; for every stage when `all` is set
 * (sharded acceptance, tools/qa/accept-sharded.ts: each stage runs in its own process and the assembling run reuses it).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { provenance } from '../accept/probe';
import type { StageJob, StageResult } from './stageJobs';

export function reuseTenRunStages(
  jobs: StageJob[],
  results: Map<string, StageResult>,
  cacheRoot: string | undefined,
  reuseCached: boolean,
  all = false,
): void {
  if (cacheRoot && reuseCached) {
    for (let index = jobs.length - 1; index >= 0; index--) {
      const job = jobs[index];
      if (!all && (!job.quality || job.passive)) continue;
      const path = stagePath(cacheRoot, job, all);
      if (!existsSync(path)) continue;
      const saved = JSON.parse(readFileSync(path, 'utf8')) as {
        sourceHash: string;
        observerHash: string;
        job: StageJob;
        result: StageResult;
      };
      const identity = provenance(undefined, job.level);
      if (
        saved.sourceHash !== identity.sourceHash ||
        saved.observerHash !== identity.observerHash ||
        saved.job.id !== job.id ||
        saved.job.quality !== job.quality
      )
        continue;
      const endedAt = Date.now();
      results.set(job.id, { ...saved.result, startedAt: endedAt - saved.result.seconds * 1000, endedAt });
      jobs.splice(index, 1);
      console.log(`[qa:threat:stage] ${job.id}: reuse matching ${all ? 'stage' : 'ten-run'} receipt`);
    }
  }
}

/** Every-stage caching names files after the (unique) stage id; the ten-run cache keeps its historical name. */
const stagePath = (cacheRoot: string, job: StageJob, all: boolean) =>
  all ? join(cacheRoot, `stage-${job.id.replaceAll('/', '-')}.json`) : join(cacheRoot, `${job.level}-ten-run-${job.seed}.json`);

export function saveTenRunStage(cacheRoot: string | undefined, job: StageJob, result: StageResult, all = false): void {
  if (!cacheRoot || (!all && (!job.quality || job.passive))) return;
  mkdirSync(cacheRoot, { recursive: true });
  const identity = provenance(undefined, job.level);
  writeFileSync(stagePath(cacheRoot, job, all), JSON.stringify({ ...identity, job, result }, null, 2) + '\n');
}
