/** Level 1 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';

export const level1Rules = levelRules({
  weather: {
    timeline: [
      { tick: 0, kind: 'clear' },
      { tick: 45 * 60, kind: 'clouds', blend: 40 },
    ],
  },
  world: { npcTable: npcTable(1) },
  infected: { infectedOnlyWalls: [], admissionClearanceM: 0.35, ignoresDistantShots: true, retiresFarInfected: true },
});
