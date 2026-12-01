/** Level 2 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';

export const level2Rules = levelRules({
  world: { keepsAftermath: true, npcTableLevel: 2 },
  props: { rejectsDisplacedOnRoads: true, playerBarricades: true },
});
