/**
 * Every level's views by id (src/levels/LN/views). Only the composition root (Game.ts) imports this; it hands the
 * registry to GameView, DistrictView (through GameView) and AudioService, and registers the packages' district art and
 * (through ./audio) their audio.
 */
import './audio';
import type { LevelViewRegistry } from '../render/levelView';
import { registerDistrictArt } from '../render/districtArt';
import { nightExitArt } from './L7/views/accents';
import { crossingArt } from './L9/views/accents';
import { cureArt } from './L10/views/accents';
import { subwayArt } from './L6/views/accents';
import { groveArt } from './L1/views/art';
import { fairStageArt } from './L5/views/stageDressing';
import { zooArt } from './L8/views/art';
import { parkArt } from './L2/views/art';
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

/** District art in priority order: the first art whose district the world loads and that answers draws the night accents. */
registerDistrictArt([
  ['D-FAIR', nightExitArt],
  ['D-CROSSING', crossingArt],
  ['D-CURE', cureArt],
  ['D-SUBWAY', subwayArt],
  ['D-GROVE', groveArt],
  ['D-FAIR', fairStageArt],
  ['D-ZOO', zooArt],
  ['D-PARK', parkArt],
]);
