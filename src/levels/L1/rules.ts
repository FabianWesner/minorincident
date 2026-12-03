import type { GameEvent } from '../../sim/world/types';
/** Level 1 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';

const infectedCrowdModels = ['inf.common-worker'];
const noiseEvents: GameEvent['type'][] = ['l1.blast', 'l1.screams'];

export const level1Rules = levelRules({
  companion: { brakeResponse: { acceleration: 6, jerk: 48 } },
  perception: { concealedSightM: Infinity, openSightM: Infinity },
  props: { alarmsArmOn: 'l1.blast' },
  civilians: { infectedCrowdModels, noiseEvents },
  weather: {
    timeline: [
      { tick: 0, kind: 'clear' },
      { tick: 45 * 60, kind: 'clouds', blend: 40 },
    ],
  },
  world: { clearExitAnchor: 'garage-door', npcTable: npcTable(1) },
  infected: { focusRetention: 'never', infectedOnlyWalls: [], admissionClearanceM: 0.35, ignoresDistantShots: true, retirementDistanceM: 30 },
});
