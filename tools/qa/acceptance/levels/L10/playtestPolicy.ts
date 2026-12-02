/** Owns the complete playtest policy composition and identity for this level. */
import { ordinaryCompanion } from '../../../../playtest/companion-probe';
import { ordinarySearch } from '../../../../playtest/search-policy';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { exercisePolicy as exercises10 } from './exercisePolicy';
import { ordinaryCaptures } from '../../../../playtest/capture-context';
import { endingPolicy as ending10 } from './endingPolicy';
import { lifecyclePolicy as lifecycle10 } from './lifecyclePolicy';
import { navigationPolicy as navigation10 } from './navigationPolicy';
import { combatPolicy as combat10 } from './combatPolicy';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L10',
  companion: ordinaryCompanion,
  search: ordinarySearch,
  exercises: exercises10,
  captures: ordinaryCaptures,
  ending: ending10,
  lifecycle: lifecycle10,
  navigation: navigation10,
  combat: combat10,
};
