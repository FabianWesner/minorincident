/** Level 8 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';

export const level8Rules = levelRules({
  world: { reservesCarriedIds: true, safeCompanionCast: 'carried' },
  perception: { shotAwareness: { rangeM: 30, los: false } },
  followers: {
    tracking: { companion: 'own', brisk: 'shared', calm: 'shared' },
    routeFollowers: 'companion-and-followers',
    trail: { stepM: 0.5, resetM: 4, cap: 800 },
  },
  companion: { leadMovingS: 0.8, minPaceMs: 4.8, farRouteBudget: 16000, clearRestingSpot: true },
  infected: {
    sightingKeepsFocus: 'same-target',
    arrivalHold: 'gate-press',
    pressHoldsTarget: true,
  },
});
