/**
 * Every level's views by id (src/levels/LN/views). Only the composition root (Game.ts) imports this; it hands the
 * registry to GameView, DistrictView (through GameView) and AudioService.
 */
import type { LevelViewRegistry } from '../render/levelView';
import { levelOneViews } from './L1/views';
import { levelTwoViews } from './L2/views';
import { levelThreeViews } from './L3/views';
import { levelFourViews } from './L4/views';
import { levelFiveViews } from './L5/views';
import { levelSixViews } from './L6/views';
import { levelEightViews } from './L8/views';
import { levelNineViews } from './L9/views';
import { levelTenViews } from './L10/views';

export const levelViews: LevelViewRegistry = {
  L1: levelOneViews,
  L2: levelTwoViews,
  L3: levelThreeViews,
  L4: levelFourViews,
  L5: levelFiveViews,
  L6: levelSixViews,
  L8: levelEightViews,
  L9: levelNineViews,
  L10: levelTenViews,
};
