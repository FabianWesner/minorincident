/** Defines native threat stage scheduling and execution; each level supplies its special jobs and windows. */
import type { LevelId } from '../../../../src/sim/level/level';
import { startCampaign } from '../../../../src/sim/progression/Campaign';
import type { LevelRunHooks } from '../../../sim-runner/load';
import type { StageJob, StageResult } from '../../threat/stageJobs';
export interface StagePolicy {
  passiveSeconds: number | undefined;
  kiting: boolean;
  measured: Record<string, number>;
  jobs(): StageJob[];
  hooks(job: StageJob): LevelRunHooks;
  execute(job: StageJob, result: StageResult): Promise<boolean>;
}
export function campaignFor(level: LevelId, seed: number) {
  const campaign = startCampaign(level, seed);
  campaign.settings.quality = 'low';
  return campaign;
}
export function stageJob(level: LevelId, passive: boolean, seed = 1, kind: StageJob['kind'] = 'native'): StageJob {
  return { id: `${level}/${passive ? 'passive' : 'skilled'}/${seed}`, level, passive, seed, kind };
}
export function stagePolicy(level: LevelId, overrides: Partial<StagePolicy> = {}): StagePolicy {
  return {
    passiveSeconds: undefined,
    kiting: true,
    measured: {},
    jobs: () => [stageJob(level, false), stageJob(level, true)],
    hooks: () => ({}),
    execute: async () => false,
    ...overrides,
  };
}
