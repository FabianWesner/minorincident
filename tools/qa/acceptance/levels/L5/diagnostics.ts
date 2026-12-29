/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
import { adjacentCampaignPreset } from '../../campaignOrder';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  gearCases: [{ level: 'L5', save: adjacentCampaignPreset('L5', 1), expectTier: 4, time: 'night' }],
};
