/** Compound target priority for the station squad; covered retreat uses authored NPC movement windows. */
import type { AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { dist } from '../../core/maths';
import { l3 } from './data';

export const compoundDefence: AllyCombatStrategy = {
  orderTarget(world, ally, target, order) {
    const breach = ally.civilian!.ally!.role === 'soldier' && target.transform.x >= l3.map.zoneX;
    const a = ally.civilian!.ally!,
      leader = a.follow && world.entities.get(a.follow.targetId);
    const courierThreat =
      a.role === 'officer' && leader && leader.health.current > 0 ? Math.max(0, 10 - dist(target.transform, leader.transform)) * 3 : 0;
    return { ...order, score: order.score - (breach ? l3.soldiers.coverM : 0) - courierThreat };
  },
};
