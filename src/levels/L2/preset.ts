/** Level 2's campaign preset (`LevelCampaign.preset`). */
import { rewardedRunBefore } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: level 1 rewarded. */
export const level2Preset = () => rewardedRunBefore('L2');
