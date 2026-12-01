/** Level 2's campaign preset (`LevelCampaign.preset`). */
import { rewardedRun } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: level 1 rewarded. */
export const level2Preset = () => rewardedRun(1);
