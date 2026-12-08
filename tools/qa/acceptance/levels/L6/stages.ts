/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy, stageJob } from '../stagePolicy';
export const stages = stagePolicy('L6', {
  tenRunQuality: 'high',
  passiveSeconds: 300,
  jobs: () => [
    ...Array.from({ length: 10 }, (_, i) => stageJob('L6', false, i + 1, 'native', 'high')),
    stageJob('L6', true),
    { id: 'L6/early-close/1', level: 'L6', kind: 'early-close', seed: 1, passive: false },
  ],
  hooks: job => (job.kind === 'early-close' ? { l6Profile: 'early-close' } : {}),
  measured: { 'L6/skilled/1': 32, 'L6/passive/1': 13 },
});
