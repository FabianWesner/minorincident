/** Owns the complete playtest policy composition and identity for this level. */
import { ordinaryCompanion } from '../../../../playtest/companion-probe';
import { ordinarySearch } from '../../../../playtest/search-policy';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { ordinaryExercisePolicy as exercises2 } from '../../../../playtest/exercise-policy';
import { ordinaryCaptures } from '../../../../playtest/capture-context';
import { ordinaryEndingPolicy as ending2 } from '../../../../playtest/ending-policy';
import { lifecyclePolicy as lifecycle2 } from './lifecyclePolicy';
import { navigationPolicy as navigation2 } from './navigationPolicy';
import { combatPolicy as combat2 } from './combatPolicy';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L2',
  companion: ordinaryCompanion,
  search: ordinarySearch,
  exercises: exercises2,
  captures: ordinaryCaptures,
  ending: ending2,
  lifecycle: lifecycle2,
  navigation: navigation2,
  combat: combat2,
};
