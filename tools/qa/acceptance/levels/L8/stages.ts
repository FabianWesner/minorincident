/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy, stageJob } from '../stagePolicy';
// G-13 follower pace votes over seeds 1–3 like L5/L7 (orchestrator 12-17, epics-pipeline/queue.md): the seed-1 passive
// front row sat at 0.94–0.95 of the group median, so one seed decided a pass on chaos alone. Floor and reference unchanged.
export const stages = stagePolicy('L8', {
  passiveSeconds: 210,
  jobs: () => [
    stageJob('L8', false),
    stageJob('L8', true),
    ...[false, true].flatMap(passive => [2, 3].map(seed => stageJob('L8', passive, seed, 'follower'))),
  ],
  measured: { 'L8/skilled/1': 454, 'L8/passive/1': 66 },
});
