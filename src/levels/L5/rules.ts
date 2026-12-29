/** Level 5 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';
import { l5 } from './data';

export const level5Rules = levelRules({
  weather: {
    timeline: [
      { tick: 0, kind: 'ash' },
      { tick: 60 * 60, kind: 'fog', blend: 60, preset: { flakes: 0.35, wind: 0.04, clouds: 0.2 } },
    ],
  },
  perception: { concealedSightM: Infinity, openSightM: Infinity, hearingM: 12, shotRushM: 12 },
  civilians: { survivorPickupM: 2 },
  companion: { brakeResponse: { acceleration: 24, jerk: 300, omega: 22 } },
  followers: {
    speedClamp: { ms: l5.follow.runMs },
    startDelayScale: 0.3,
    swayM: 0.18,
    briskSwayM: 0,
  },
  world: { npcTable: npcTable(5) },
  infected: { focusRetention: 'never',
    alphaMix: ['brute', 'thrower', 'leaper'],
    ignoresDistantShots: true,
    alphaAuthoredSight: true,
  },
});
