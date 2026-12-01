/** Level 6 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';

export const level6Rules = levelRules({
  perception: { playerPriorityM: -6 },
  followers: { tracking: 'leader-moving' },
  respawn: { keepsFocus: true },
  world: { npcTableLevel: 6 },
  weather: { nightExitFog: true },
  props: { playerBarricades: true },
});
