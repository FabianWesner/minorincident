/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy } from '../stagePolicy';
export const stages = stagePolicy('L8', {
  passiveSeconds: 210,
  measured: { 'L8/skilled/1': 454, 'L8/passive/1': 66 },
});
