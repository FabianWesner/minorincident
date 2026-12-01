/** Level 9 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';

export const level9Rules = levelRules({
  followers: { routeFollowers: 'companion' },
  world: { safeCompanionCast: 'restored' },
  props: { keepsUnknownPushables: true },
});
