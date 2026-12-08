/** Hash-matched storage for the ten-run skilled stages. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { provenance } from '../accept/probe';
import type { StageJob, StageResult } from './stageJobs';

export function reuseTenRunStages(jobs: StageJob[], results: Map<string, StageResult>, cacheRoot: string | undefined, reuseCached: boolean): void {
  if (cacheRoot && reuseCached) {
    for (let index = jobs.length - 1; index >= 0; index--) {
      const job = jobs[index];
      if (!job.quality || job.passive) continue;
      const path = join(cacheRoot, `${job.level}-ten-run-${job.seed}.json`);
      if (!existsSync(path)) continue;
      const saved = JSON.parse(readFileSync(path, 'utf8')) as { sourceHash: string; observerHash: string; job: StageJob; result: StageResult };
      const identity = provenance(undefined, job.level);
      if (saved.sourceHash !== identity.sourceHash || saved.observerHash !== identity.observerHash || saved.job.id !== job.id || saved.job.quality !== job.quality) continue;
      const endedAt = Date.now();
      results.set(job.id, { ...saved.result, startedAt: endedAt - saved.result.seconds * 1000, endedAt });
      jobs.splice(index, 1);
      console.log(`[qa:threat:stage] ${job.id}: reuse matching ten-run receipt`);
    }
  }
}

export function saveTenRunStage(cacheRoot: string | undefined, job: StageJob, result: StageResult): void {
  if (!cacheRoot || !job.quality || job.passive) return;
  mkdirSync(cacheRoot, { recursive: true });
  const identity = provenance(undefined, job.level);
  writeFileSync(join(cacheRoot, `${job.level}-ten-run-${job.seed}.json`), JSON.stringify({ ...identity, job, result }, null, 2) + '\n');
}
