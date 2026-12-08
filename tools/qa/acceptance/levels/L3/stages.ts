/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy, stageJob } from '../stagePolicy';
import { runL3Stage } from './threatStage';
export const stages = stagePolicy('L3', {
  tenRunQuality: 'high',
  passiveSeconds: 70,
  jobs: () => [stageJob('L3', false, 1, 'l3', 'high'), stageJob('L3', true), ...Array.from({ length: 9 }, (_, i) => stageJob('L3', false, i + 2, 'l3', 'high'))],
  async execute(job, result) {
    if (job.kind !== 'l3') return false;
    await runL3Stage(job, result);
    return true;
  },
  measured: { 'L3/skilled/2': 108, 'L3/skilled/1': 75, 'L3/skilled/3': 64, 'L3/passive/1': 19 },
});
