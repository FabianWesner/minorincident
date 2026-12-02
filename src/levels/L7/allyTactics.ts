/** The evacuation detail puts rescue of grabbed, following evacuees ahead of ordinary Alpha priority. */
import type { AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { l7EncountersOf } from './services';
export const evacuationRescue: AllyCombatStrategy = {
  rankTarget(world, _ally, target, rank) {
    const brain = target.infected?.human;
    return brain?.mode === 'bite' && l7EncountersOf(world)?.state.roster.some(r => r.status === 'following' && r.id === brain.biteTargetId)
      ? 4
      : rank;
  },
};
