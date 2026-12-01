/** Level 2 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { npcTable } from '../../data/npcs';

export const level2Rules = levelRules({
  weather: { timeline: [{ tick: 0, kind: 'clear' }] },
  world: { actorEpoch: 102, keepsAftermath: true, npcTable: npcTable(2) },
  props: { rejectsDisplacedOnRoads: true, playerBarricades: true },
  // Panic is contagious among people who can see a runner.
  outbreak: { contagiousPanic: true },
  infected: { infectedOnlyWalls: [], admissionClearanceM: 0.35 },
});
