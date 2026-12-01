/** Level 6 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { npcTable } from '../../data/npcs';

export const level6Rules = levelRules({
  perception: { playerPriorityM: -6 },
  followers: { tracking: 'leader-moving' },
  respawn: { keepsFocus: true },
  world: { npcTable: npcTable(6) },
  weather: { fogZones: [{ anchor: 'night-exit', radiusM: 20 }] },
  props: { playerBarricades: true },
  allies: { column: true },
  infected: {
    sightingKeepsFocus: 'same-target',
    arrivalHold: 'always',
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
    gateBreaker: 'l6.service-gate',
  },
});
