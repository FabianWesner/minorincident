/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy } from '../stagePolicy';
export const stages = stagePolicy('L9', {
  kiting: false,
  measured: { 'L9/skilled/1': 238, 'L9/passive/1': 94 },
});
