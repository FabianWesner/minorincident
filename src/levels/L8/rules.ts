import { primateClimbTree } from './data/bosses';
/** Level 8 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';

export const level8Rules = levelRules({
  civilians: { enclosureActivity: { climbWaypoint: 2, climbFacing: primateClimbTree } },
  world: { reservesCarriedIds: true },
  followers: {
    trail: { stepM: 0.5, resetM: 4, cap: 800 },
  },
  companion: { minPaceMs: 4.8, clearRestingSpot: true, leadMovingS: 0.8, farRouteBudget: 16000 },
  infected: {
    pressInterruptM: 1.5,
    retainedFocusBiasM: 30,
    arrivalHold: 'gate-press',
    pressHoldsTarget: true,
  },
});
