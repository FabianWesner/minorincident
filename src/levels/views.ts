import { streetViews } from '../render/game/streetViews';
import { debugTools as tools8 } from './L8/views/debugTools';
import { debugTools as tools10 } from './L10/views/debugTools';
import { debugTools as tools5 } from './L5/views/debugTools';
import { debugTools as tools4 } from './L4/views/debugTools';
import { debugTools as tools1 } from './L1/views/debugTools';
import { debugTools as tools9 } from './L9/views/debugTools';
import { registerLevelBrowserTools } from '../render/levelTools';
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
import { fairStageArt, afterSiege } from './L5/views/stageDressing';
import { zooArt } from './L8/views/art';
import { parkArt } from './L2/views/art';
import { levelOneViews } from './L1/views';
import { levelTwoViews } from './L2/views';
import { corridorArt } from './L3/views/art';
import { levelThreeViews } from './L3/views';
import { harbourSquare } from './L4/views/harbourSquare';
import { civicSquare } from './L4/views/art';
import { levelFourViews } from './L4/views';
import { levelFiveViews } from './L5/views';
import { levelSixViews } from './L6/views';
import { levelSevenViews } from './L7/views';
import { levelEightViews } from './L8/views';
import { levelNineViews } from './L9/views';
import { levelTenViews } from './L10/views';

export const levelViews: LevelViewRegistry = {
  L1: levelOneViews,
  L2: streetViews(levelTwoViews, 'noon'),
  L3: streetViews(levelThreeViews, 'smoke'),
  L4: streetViews(levelFourViews, 'clear'),
  L5: streetViews(levelFiveViews(harbourSquare), 'sunset'),
  L6: streetViews(levelSixViews, 'own'),
  L7: streetViews(levelSevenViews, 'fires'),
  L8: streetViews(levelEightViews, 'moonlight'),
  L9: streetViews(levelNineViews, 'own'),
  L10: streetViews(levelTenViews, ['moonlight', 'clear', 'sunset']),
};

/** District art in priority order: the first art whose district the world loads and that answers draws the night accents. */
registerDistrictArt([
  ['D-FAIR', nightExitArt],
  ['D-CROSSING', crossingArt],
  ['D-CURE', cureArt],
  ['D-SUBWAY', subwayArt],
  ['D-GROVE', groveArt],
  ['D-CORRIDOR', corridorArt],
  ['D-FAIR', civicSquare(fairStageArt, afterSiege)],
  ['D-ZOO', zooArt],
  ['D-PARK', parkArt],
]);

if (typeof __QA_HOOKS__ === 'undefined' || __QA_HOOKS__) registerLevelBrowserTools([tools1, tools4, tools5, tools8, tools9, tools10]);
