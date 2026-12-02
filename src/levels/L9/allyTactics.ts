/** Rescue fire protects evacuees still crossing to the trucks before the guards return to their Alpha targets. */
import type { AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { l9Of } from './access';
export const evacuationRescue: AllyCombatStrategy = {
  orderTarget(world, _ally, target, rank, score) {
    const brain = target.infected?.human;
    return {
      rank: brain?.mode === 'bite' && l9Of(world.systems.missions)?.driving.state.evacuating.includes(brain.biteTargetId) ? 4 : rank,
      score,
    };
  },
};
