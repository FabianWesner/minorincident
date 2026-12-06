/** Level 3's campaign preset (`LevelCampaign.preset`). */
import { rewardedRunBefore } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: levels 1-2 rewarded; the default run took the optional fire axe. */
export const level3Preset = () => rewardedRunBefore('L3');
