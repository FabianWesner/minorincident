/** Rescue fire protects evacuees still crossing to the trucks before the guards return to their Alpha targets. */
import { protectEscorted, type AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { l9Of } from './access';
export const evacuationRescue: AllyCombatStrategy = {
  orderTarget(world, ally, target, order) {
    return protectEscorted(ally, target, order, l9Of(world.systems.missions)?.driving.state.evacuating ?? []);
  },
};
