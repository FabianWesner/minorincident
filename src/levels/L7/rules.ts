/** Level 7 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { l7Departure } from './data';

export const level7Rules = levelRules({
  weather: { timeline: [{ tick: 0, kind: 'ash' }] },
  world: { reservesCarriedIds: true, districtWallThicknessM: 0.35 },
  followers: {
    tracking: { companion: 'shared', brisk: 'own', calm: 'own' },
    speedClamp: { ms: l7Departure.followMs, catchUp: 'courier-pace' },
    routeFollowers: 'companion-and-followers',
    trail: { stepM: 0.4, resetM: 6, cap: 800 },
  },
  companion: { clearRestingSpot: true },
  // Packs answer reports only within 35 m and otherwise hold their authored road lanes.
  infected: {
    alphaMix: ['brute', 'thrower', 'screamer'],
    shotHearingM: 35,
    sightingKeepsFocus: 'always',
    alphaHpScale: 1.5,
  },
});
