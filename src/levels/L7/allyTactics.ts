/** The evacuation detail puts rescue of grabbed, following evacuees ahead of ordinary Alpha priority. */
import { protectEscorted, type AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { l7EncountersOf } from './services';
import { dist } from '../../core/maths';
export const evacuationRescue: AllyCombatStrategy = {
  orderTarget(world, ally, target, order) {
    const player = world.entities.get(1);
    if (
      ally.civilian?.ally?.role === 'soldier' &&
      order.rank !== 4 &&
      target.health.current > 0 &&
      (dist(target.transform, ally.transform) <= 2.5 || (!!player && dist(target.transform, player.transform) <= 4))
    )
      order = { ...order, rank: 2 };
    const roster =
      l7EncountersOf(world)
        ?.state.roster.filter(r => r.status === 'following')
        .map(r => r.id) ?? [];
    return protectEscorted(ally, target, order, roster);
  },
};
