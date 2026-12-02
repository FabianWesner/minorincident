/** Level 3 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';
import { l3 } from './data';
import { l3BaseCollision } from './collision';

export const level3Rules = levelRules({
  allies: { escortSquad: true, tracksCourierStep: true },
  weather: {
    timeline: [
      { tick: 0, kind: 'haze' },
      { tick: 90 * 60, kind: 'ash', blend: 45, preset: { fog: 0.4, wind: 0.4, clouds: 0.3 } },
    ],
  },
  followers: { routeFollowers: 'companion-and-squad', squadCatchUpCapMs: 1.5, squadAimsWhileFollowing: true },
  companion: { leadUnderThreatS: 0.6 },
  respawn: { threatDelayS: l3.mercy.respawnDelayS },
  world: { npcTable: npcTable(3) },
  infected: {
    sprinterEvery: l3.infected.sprinterEvery,
    retreatLunge: true,
    alphaMix: ['brute', 'brute', 'thrower'],
    infectedOnlyWalls: l3BaseCollision,
    ignoresDistantShots: true,
    sightingKeepsFocus: 'same-target',
    arrivalHold: 'courier-focus',
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
  },
});
