/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy } from '../stagePolicy';
export const stages = stagePolicy('L1', {
  measured: { 'L1/skilled/1': 49, 'L1/passive/1': 29 },
});
