/** Level 9's campaign preset (`LevelCampaign.preset`). */
import { dropSanctuaryHeavy, preset } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: the previous level's preset after the sanctuary gate took the heavy weapons. */
export function level9Preset() {
  const save = preset('L8-default');
  save.completedLevels = 8;
  save.unlockedLevel = 9;
  dropSanctuaryHeavy(save);
  return save;
}
