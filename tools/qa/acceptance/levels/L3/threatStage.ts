/** Owns the shared army-line seed stages and their acceptance receipt. */
import type { StageJob, StageResult } from '../../../threat/stageJobs';
import { campaignFor } from '../stagePolicy';
import { l3SharedSeeds } from './sharedSeeds';
import { provenance } from '../../../accept/probe';
/** L3 skilled seed: the shared runL3 route; seed 1 also carries the acceptance observer (same native state as runLevel). */
export async function runL3Stage(job: StageJob, result: StageResult): Promise<void> {
  // Seed 1 is also the acceptance L3 low/complete run (runL3 and runLevel end in the same native state).
  const withAcceptance = true;
  const tier = job.quality ?? 'low';
  const shared = (await l3SharedSeeds(tier, campaignFor('L3', job.seed), [job.seed], withAcceptance))[0];
  result.l3 = shared;
  if (withAcceptance)
    result.acceptance = {
      version: 2,
      level: 'L3',
      tier,
      policy: 'complete',
      seed: job.seed,
      ...provenance(undefined, 'L3'),
      generatedAt: new Date().toISOString(),
      run: shared.run,
      observation: shared.acceptance ?? null,
      threat: shared.observation,
      nativeStateHash: shared.nativeStateHash,
      error: null,
      threatDefinitions: shared.definitions,
      threatQuality: shared.quality,
    };
}

import type { L3SharedSeed } from './sharedSeeds';
declare module '../../../threat/stageJobs' {
  interface StageResult {
    l3?: L3SharedSeed;
  }
}
