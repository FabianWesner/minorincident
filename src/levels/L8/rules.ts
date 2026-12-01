/** Level 8 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { primateClimbTree } from './data/bosses';

export const level8Rules = levelRules({
  world: { actorEpoch: 352, reservesCarriedIds: true, safeCompanionCast: 'carried' },
  perception: { shotAwareness: { rangeM: 30, los: false } },
  followers: {
    tracking: 'always',
    routeFollowers: 'companion-and-followers',
    companionFlowWaypoint: true,
    sweptEscapeStep: true,
    corpsePathSearch: true,
  },
  companion: { leadMovingS: 0.8, minPaceMs: 4.8, farRouteBudget: 16000, clearRestingSpot: true },
  outbreak: { animalActivities: { climbWaypoint: 2, climbFacing: primateClimbTree } },
  infected: {
    gatePress: true,
    sightingKeepsFocus: 'same-target',
    answersCourierShots: true,
    arrivalHold: 'gate-press',
    pressHoldsTarget: true,
  },
});
