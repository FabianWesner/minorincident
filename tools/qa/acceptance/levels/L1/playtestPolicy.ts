/** Owns the complete playtest policy composition and identity for this level. */
import { ordinaryCompanion } from '../../../../playtest/companion-probe';
import { ordinarySearch } from '../../../../playtest/search-policy';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { ordinaryExercisePolicy as exercises1 } from '../../../../playtest/exercise-policy';
import { ordinaryEndingPolicy as ending1 } from '../../../../playtest/ending-policy';
import { ordinaryLifecyclePolicy as lifecycle1 } from '../../../../playtest/lifecycle-policy';
import { ordinaryNavigationPolicy as navigation1 } from '../../../../playtest/navigation-policy';
import { combatPolicy as combat1 } from './combatPolicy';
import { createCaptures as l1Captures } from './playtest';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L1',
  companion: ordinaryCompanion,
  search: ordinarySearch,
  exercises: exercises1,
  ending: ending1,
  lifecycle: lifecycle1,
  navigation: navigation1,
  combat: combat1,
  captures: l1Captures,
};
