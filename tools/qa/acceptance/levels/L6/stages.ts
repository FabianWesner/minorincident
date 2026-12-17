/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy, stageJob } from '../stagePolicy';
export const stages = stagePolicy('L6', {
  tenRunQuality: 'high',
  passiveSeconds: 300,
  jobs: () => [
    stageJob('L6', false, 1, 'native', 'high'),
    stageJob('L6', true),
    // Passive seeds 2-3: the l6.breach2 first attack is a mean over seeds 1-3 (verdictPolicy waveFirstAttackSeeds).
    stageJob('L6', true, 2),
    stageJob('L6', true, 3),
    { id: 'L6/early-close/1', level: 'L6', kind: 'early-close', seed: 1, passive: false },
  ],
  hooks: job => (job.kind === 'early-close' ? { l6Profile: 'early-close' } : {}),
  measured: { 'L6/skilled/1': 32, 'L6/passive/1': 13 },
});
