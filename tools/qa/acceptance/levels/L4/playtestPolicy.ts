/** Owns the complete playtest policy composition and identity for this level. */
import { ordinaryCompanion } from '../../../../playtest/companion-probe';
import { ordinarySearch } from '../../../../playtest/search-policy';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { ordinaryExercisePolicy as exercises4 } from '../../../../playtest/exercise-policy';
import { ordinaryEndingPolicy as ending4 } from '../../../../playtest/ending-policy';
import { lifecyclePolicy as lifecycle4 } from './lifecyclePolicy';
import { navigationPolicy as navigation4 } from './navigationPolicy';
import { combatPolicy as combat4 } from './combatPolicy';
import { createCaptures as l4Captures } from './playtest';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L4',
  companion: ordinaryCompanion,
  search: ordinarySearch,
  exercises: exercises4,
  ending: ending4,
  lifecycle: lifecycle4,
  navigation: navigation4,
  combat: combat4,
  captures: l4Captures,
};
