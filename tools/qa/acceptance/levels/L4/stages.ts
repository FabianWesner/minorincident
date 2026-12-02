/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy, stageJob } from '../stagePolicy';
import { runL4Census } from './threatStage';
import type { StageJob } from '../../../threat/stageJobs';
export const stages = stagePolicy('L4', {
  passiveSeconds: 250,
  jobs: () => [
    stageJob('L4', false),
    stageJob('L4', true),
    ...(['high-hold', 'low-hold', 'high-stationary', 'low-stationary'] as const).map(kind => ({
      id: `L4/${kind}`,
      level: 'L4' as const,
      kind,
      seed: 1,
      passive: true,
    })),
  ],
  async execute(job: StageJob, result) {
    if (!['high-hold', 'low-hold', 'high-stationary', 'low-stationary'].includes(job.kind)) return false;
    await runL4Census(job, result);
    return true;
  },
  measured: {
    'L4/skilled/1': 154,
    'L4/high-hold': 130,
    'L4/low-hold': 130,
    'L4/high-stationary': 130,
    'L4/low-stationary': 130,
    'L4/passive/1': 107,
  },
});
