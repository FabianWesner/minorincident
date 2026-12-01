/** Level 3 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { l3 } from './data';

export const level3Rules = levelRules({
  director: { lowTierCap: l3.density.caps.low },
  squad: { routesSquad: true, catchUpCapMs: 1.5, aimsWhileFollowing: true },
  companion: { leadUnderThreatS: 0.6 },
  respawn: { threatDelayS: l3.mercy.respawnDelayS },
  world: { npcTableLevel: 3 },
});
