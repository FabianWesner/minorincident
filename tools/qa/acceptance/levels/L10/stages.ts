/** Owns threat-stage jobs, observation windows and measured scheduling costs for this level. */
import { stagePolicy } from '../stagePolicy';
export const stages = stagePolicy('L10', {
  measured: { 'L10/skilled/1': 137, 'L10/passive/1': 77 },
});
