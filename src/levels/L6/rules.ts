/** Level 6 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';

export const level6Rules = levelRules({
  companion: { brakeResponse: { acceleration: 6, jerk: 48 } },
  weather: { fogZones: [{ anchor: 'night-exit', radiusM: 20 }], timeline: [{ tick: 0, kind: 'none' }] },
  perception: { concealedSightM: Infinity, openSightM: Infinity, courierPriorityM: -6 },
  world: { anchorPowerGroups: ['metro-main', 'metro-emergency', 'shelter-camp'], npcTable: npcTable(6) },
  props: { raisedSlots: { 'l6-night-exit': 3.9 }, playerBarricades: true, serviceGate: 'l6.service-gate' },
  infected: {
    alphaMix: ['screamer', 'leaper'],
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
    focusRetention: 'never',
  },
});
