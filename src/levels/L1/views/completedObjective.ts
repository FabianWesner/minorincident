import type { Mission } from '../../../sim/missions/Mission';
import type { ObjectiveDef } from '../../../sim/missions/types';

/** The last completed lesson remains on screen while the next objective is pending. */
export function completedObjective(mission: Mission | null | undefined): ObjectiveDef | undefined {
  if (!mission || mission.def.steps.some(step => mission.state.steps[step.id].status === 'active')) return undefined;
  return [...mission.def.steps].reverse().find(step => mission.state.steps[step.id].status === 'completed');
}
