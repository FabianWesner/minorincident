/** Owns the complete playtest policy composition and identity for this level. */
import { readCompanion } from './companionProbe';
import { ordinarySearch } from '../../../../playtest/search-policy';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { exercisePolicy as exercises6 } from './exercisePolicy';
import { ordinaryEndingPolicy as ending6 } from '../../../../playtest/ending-policy';
import { lifecyclePolicy as lifecycle6 } from './lifecyclePolicy';
import { navigationPolicy as navigation6 } from './navigationPolicy';
import { combatPolicy as combat6 } from './combatPolicy';
import { createCaptures as l6Captures } from './playtest';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L6',
  search: ordinarySearch,
  exercises: exercises6,
  ending: ending6,
  lifecycle: lifecycle6,
  navigation: navigation6,
  combat: combat6,
  companion: readCompanion,
  captures: l6Captures,
};
