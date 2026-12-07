/** Level 7 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { motionLimits } from '../../core/MotionResponse';
import { levelRules } from '../../sim/level/levelRules';
import { l7Areas } from './layout';
import { l7Departure } from './data';

export const level7Rules = levelRules({
  weather: { timeline: [{ tick: 0, kind: 'ash' }] },
  allies: { leaderRunFromMs: 0.5 },
  perception: { concealedSightM: Infinity, openSightM: Infinity, shotHearingM: 35 },
  world: { walkableAreas: l7Areas, reservesCarriedIds: true, districtWallThicknessM: 0.35 },
  followers: {
    startDelayScale: 0,
    swayM: 0,
    speedClamp: { ms: l7Departure.followMs },
    trail: { stepM: 0.4, resetM: 6, cap: 800 },
  },
  companion: { clearRestingSpot: true, brakeResponse: motionLimits },
  infected: {
    alphaMix: ['brute', 'thrower', 'screamer'],
    // PO: stronger Alphas in this level, so the rocket launcher leaves a bit of danger.
    alphaHpScale: 1.5,
    focusRetention: 'never',
  },
});
