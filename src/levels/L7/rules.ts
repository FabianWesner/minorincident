/** Level 7 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { l7Departure } from './data';

export const level7Rules = levelRules({
  world: { reservesCarriedIds: true, playerSupportWhenDisabled: true, districtWallThicknessM: 0.35 },
  followers: {
    tracking: 'companion-only',
    brakeTracking: false,
    speedClamp: { ms: l7Departure.followMs, catchUp: 'courier-pace' },
    groupNature: false,
    rejectedMomentumStep: 'departure',
    routeFollowers: 'companion-and-followers',
  },
  companion: { clearRestingSpot: true },
});
