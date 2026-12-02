/** Level 9's campaign preset (`LevelCampaign.preset`). */
import { handedOverFrom } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: the previous level's preset as its exit hands it on (the sanctuary gate took
 *  the heavy weapons). */
export function level9Preset() {
  const save = handedOverFrom('L8');
  save.completedLevels = 8;
  save.unlockedLevel = 9;
  return save;
}
