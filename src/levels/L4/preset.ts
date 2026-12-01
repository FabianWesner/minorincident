/** Level 4's campaign preset (`LevelCampaign.preset`). */
import { rewardedRun } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: levels 1-3 rewarded; the default run took the optional fire axe. */
export const level4Preset = () => rewardedRun(3, 2);
