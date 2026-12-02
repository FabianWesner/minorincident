/** Compound defence and covered retreat for the station squad. Weapon handling and escort formation remain shared. */
import type { AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { l3 } from './data';
import { l3Of } from './access';

export const compoundDefence: AllyCombatStrategy = {
  orderTarget(_world, ally, target, order) {
    const breach = ally.civilian!.ally!.role === 'soldier' && target.transform.x >= l3.map.zoneX;
    return { ...order, score: order.score - (breach ? l3.soldiers.coverM : 0) };
  },
  retreat(world, ally, player) {
    if (!l3Of(world.systems.missions) || player.transform.x <= l3.finale.passX || ally.transform.x >= l3.map.zoneX) return;
    const c = ally.civilian!,
      a = c.ally!;
    world.followers.move(ally, a.run!, a.follow!.moveMs, c, 0.5);
  },
};
