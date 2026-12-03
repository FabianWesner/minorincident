/** Owns the complete playtest policy composition and identity for this level. */
import { readCompanion } from './companionProbe';
import { ordinarySearch } from '../../../../playtest/search-policy';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { ordinaryExercisePolicy as exercises7 } from '../../../../playtest/exercise-policy';
import { ordinaryEndingPolicy as ending7 } from '../../../../playtest/ending-policy';
import { lifecyclePolicy as lifecycle7 } from './lifecyclePolicy';
import { navigationPolicy as navigation7 } from './navigationPolicy';
import { combatPolicy as combat7 } from './combatPolicy';
import { createCaptures as l7Captures } from './playtest';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L7',
  companion: readCompanion,
  search: ordinarySearch,
  exercises: exercises7,
  ending: ending7,
  lifecycle: lifecycle7,
  navigation: navigation7,
  combat: combat7,
  captures: l7Captures,
};
