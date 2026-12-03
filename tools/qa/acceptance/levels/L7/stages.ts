/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy, stageJob } from '../stagePolicy';
export const stages = stagePolicy('L7', {
  jobs: () => [
    stageJob('L7', false),
    stageJob('L7', true),
    ...[false, true].flatMap(passive => [2, 3].map(seed => stageJob('L7', passive, seed, 'follower'))),
  ],
  measured: { 'L7/passive/1': 240, 'L7/passive/2': 227, 'L7/passive/3': 224, 'L7/skilled/1': 49, 'L7/skilled/3': 48, 'L7/skilled/2': 40 },
});
