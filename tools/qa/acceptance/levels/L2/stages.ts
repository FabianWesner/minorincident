/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy } from '../stagePolicy';
export const stages = stagePolicy('L2', {
  measured: { 'L2/passive/1': 92, 'L2/skilled/1': 72 },
});
