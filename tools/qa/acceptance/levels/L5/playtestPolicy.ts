/** Owns the complete playtest policy composition and identity for this level. */
import { readCompanion } from './companionProbe';
import type { LevelScript } from '../../../../playtest/playtest-policy';
import { exercisePolicy as exercises5 } from './exercisePolicy';
import { ordinaryEndingPolicy as ending5 } from '../../../../playtest/ending-policy';
import { lifecyclePolicy as lifecycle5 } from './lifecyclePolicy';
import { navigationPolicy as navigation5 } from './navigationPolicy';
import { combatPolicy as combat5 } from './combatPolicy';
import { createSearchController } from './playtest';
import { createCaptures as l5Captures } from './playtest';
export const playtestScript: LevelScript & { readonly id: string } = {
  id: 'L5',
  exercises: exercises5,
  ending: ending5,
  lifecycle: lifecycle5,
  navigation: navigation5,
  combat: combat5,
  companion: readCompanion,
  search: createSearchController,
  captures: l5Captures,
};
