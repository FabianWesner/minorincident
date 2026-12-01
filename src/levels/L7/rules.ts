/** Level 7 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { l7Departure } from './data';

export const level7Rules = levelRules({
  weather: { timeline: [{ tick: 0, kind: 'ash' }] },
  world: { reservesCarriedIds: true, playerSupportWhenDisabled: true, districtWallThicknessM: 0.35 },
  followers: {
    tracking: { companion: 'shared', brisk: 'own', calm: 'own' },
    brakeTracking: false,
    speedClamp: { ms: l7Departure.followMs, catchUp: 'courier-pace' },
    groupNature: false,
    rejectedMomentumStep: 'departure',
    routeFollowers: 'companion-and-followers',
    // The evacuee column joins the connected street route as soon as a member falls out of the 18 m group range.
    flowBeyondM: 18,
  },
  companion: { clearRestingSpot: true },
  // Packs answer reports only within 35 m and otherwise hold their authored road lanes.
  outbreak: { knockedFollowersWait: true },
  allies: { runsWithLeader: true, closeThreatPriority: true },
  infected: {
    alphaMix: ['brute', 'thrower', 'screamer'],
    shotHearingM: 35,
    sightingKeepsFocus: 'always',
    alphaHpScale: 1.5,
    pocketEscape: true,
  },
});
