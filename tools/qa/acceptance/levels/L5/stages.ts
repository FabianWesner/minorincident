/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy, stageJob } from '../stagePolicy';
export const stages = stagePolicy('L5', {
  jobs: () => [
    stageJob('L5', false),
    stageJob('L5', true),
    ...[false, true].flatMap(passive => [2, 3].map(seed => stageJob('L5', passive, seed, 'follower'))),
  ],
  measured: { 'L5/passive/1': 297, 'L5/passive/2': 277, 'L5/passive/3': 232, 'L5/skilled/1': 77, 'L5/skilled/2': 64, 'L5/skilled/3': 59 },
});
