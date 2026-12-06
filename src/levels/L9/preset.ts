import { levelNumber, previousLevelNumber } from '../../sim/level/level';
/** Level 9's campaign preset (`LevelCampaign.preset`). */
import { precedingCampaignEntry } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: the previous level's preset as its exit hands it on (the sanctuary gate took
 *  the heavy weapons). */
export function level9Preset() {
  const save = precedingCampaignEntry('L9', true);
  save.completedLevels = previousLevelNumber(levelNumber('L9'));
  save.unlockedLevel = levelNumber('L9');
  return save;
}
