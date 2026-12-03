/** Level 2 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { l2ScriptClearance } from './data';
import { campaignTuning } from '../../data/campaignTuning';
import { npcTable } from '../../data/npcs';

export const level2Rules = levelRules({
  weather: { timeline: [{ tick: 0, kind: 'clear' }] },
  world: { npcTable: npcTable(2) },
  props: { playerBarricades: true, displacedExclusions: [l2ScriptClearance] },
  civilians: { panicSpreadM: campaignTuning.civilians.noticeRangeM },
  infected: { infectedOnlyWalls: [], admissionClearanceM: 0.35 },
});
