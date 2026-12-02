/** Owns the complete playtest policy composition and identity for this level. */
import { ordinaryCompanion } from '../../../../playtest/companion-probe';
import { ordinarySearch } from '../../../../playtest/search-policy';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { ordinaryExercisePolicy as exercises8 } from '../../../../playtest/exercise-policy';
import { ordinaryCaptures } from '../../../../playtest/capture-context';
import { ordinaryEndingPolicy as ending8 } from '../../../../playtest/ending-policy';
import { lifecyclePolicy as lifecycle8 } from './lifecyclePolicy';
import { ordinaryNavigationPolicy as navigation8 } from '../../../../playtest/navigation-policy';
import { combatPolicy as combat8 } from './combatPolicy';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L8',
  companion: ordinaryCompanion,
  search: ordinarySearch,
  exercises: exercises8,
  captures: ordinaryCaptures,
  ending: ending8,
  lifecycle: lifecycle8,
  navigation: navigation8,
  combat: combat8,
};
