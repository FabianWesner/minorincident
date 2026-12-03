/** Level 2 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { l2ScriptClearance } from './data';
import { npcTable } from '../../data/npcs';

export const level2Rules = levelRules({
  companion: { brakeResponse: { acceleration: 6, jerk: 48 } },
  perception: { concealedSightM: Infinity, openSightM: Infinity },
  weather: { timeline: [{ tick: 0, kind: 'clear' }] },
  world: { npcTable: npcTable(2) },
  props: { playerBarricades: true, displacedExclusions: [l2ScriptClearance] },
  infected: { focusRetention: 'never', infectedOnlyWalls: [], admissionClearanceM: 0.35 },
});
