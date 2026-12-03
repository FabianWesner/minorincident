/** Owns the complete playtest policy composition and identity for this level. */
import { ordinaryCompanion } from '../../../../playtest/companion-probe';
import { ordinarySearch } from '../../../../playtest/search-policy';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { ordinaryExercisePolicy as exercises9 } from '../../../../playtest/exercise-policy';
import { ordinaryCaptures } from '../../../../playtest/capture-context';
import { ordinaryEndingPolicy as ending9 } from '../../../../playtest/ending-policy';
import { lifecyclePolicy as lifecycle9 } from './lifecyclePolicy';
import { navigationPolicy as navigation9 } from './navigationPolicy';
import { combatPolicy as combat9 } from './combatPolicy';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L9',
  companion: ordinaryCompanion,
  search: ordinarySearch,
  exercises: exercises9,
  captures: ordinaryCaptures,
  ending: ending9,
  lifecycle: lifecycle9,
  navigation: navigation9,
  combat: combat9,
};
