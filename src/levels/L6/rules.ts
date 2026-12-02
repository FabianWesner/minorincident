/** Level 6 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';

export const level6Rules = levelRules({
  respawn: { retainFocusWithinM: Infinity },
  allies: { columnRetreat: true },
  weather: { fogZones: [{ anchor: 'night-exit', radiusM: 20 }], timeline: [{ tick: 0, kind: 'none' }] },
  perception: { courierPriorityM: -6 },
  followers: { tracking: { companion: 'own', brisk: 'leader-moving', calm: 'leader-moving' } },
  world: { anchorPowerGroups: ['metro-main', 'metro-emergency', 'shelter-camp'], npcTable: npcTable(6) },
  props: { raisedSlots: { 'l6-night-exit': 3.9 }, playerBarricades: true, serviceGate: 'l6.service-gate' },
  infected: {
    alphaMix: ['screamer', 'leaper'],
    sightingKeepsFocus: 'same-target',
    arrivalHold: 'always',
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
  },
});
