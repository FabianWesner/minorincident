/** Level 6 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { npcTable } from '../../data/npcs';

export const level6Rules = levelRules({
  perception: { playerPriorityM: -6 },
  followers: { tracking: { companion: 'own', brisk: 'leader-moving', calm: 'leader-moving' } },
  respawn: { keepsFocus: true },
  world: { npcTable: npcTable(6), anchorPowerGroups: ['metro-main', 'metro-emergency', 'shelter-camp'] },
  weather: { timeline: [{ tick: 0, kind: 'none' }], fogZones: [{ anchor: 'night-exit', radiusM: 20 }] },
  props: { playerBarricades: true, serviceGate: 'l6.service-gate', raisedSlots: [{ slot: 'l6-night-exit', y: 3.9 }] },
  allies: { column: true },
  infected: {
    alphaMix: ['screamer', 'leaper'],
    sightingKeepsFocus: 'same-target',
    arrivalHold: 'always',
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
  },
});
