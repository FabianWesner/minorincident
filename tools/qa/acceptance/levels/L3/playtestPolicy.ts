/** Owns the complete playtest policy composition and identity for this level. */
import { ordinaryCompanion } from '../../../../playtest/companion-probe';
import { ordinarySearch } from '../../../../playtest/search-policy';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { ordinaryExercisePolicy as exercises3 } from '../../../../playtest/exercise-policy';
import { ordinaryEndingPolicy as ending3 } from '../../../../playtest/ending-policy';
import { lifecyclePolicy as lifecycle3 } from './lifecyclePolicy';
import { ordinaryNavigationPolicy as navigation3 } from '../../../../playtest/navigation-policy';
import { combatPolicy as combat3 } from './combatPolicy';
import { createCaptures as l3Captures } from './playtest';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L3',
  companion: ordinaryCompanion,
  search: ordinarySearch,
  exercises: exercises3,
  ending: ending3,
  lifecycle: lifecycle3,
  navigation: navigation3,
  combat: combat3,
  captures: l3Captures,
};
