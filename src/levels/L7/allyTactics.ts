/** The evacuation detail puts rescue of grabbed, following evacuees ahead of ordinary Alpha priority. */
import { protectEscorted, type AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { l7EncountersOf } from './services';
export const evacuationRescue: AllyCombatStrategy = {
  orderTarget(world, ally, target, order) {
    const roster =
      l7EncountersOf(world)
        ?.state.roster.filter(r => r.status === 'following')
        .map(r => r.id) ?? [];
    return protectEscorted(ally, target, order, roster);
  },
};
