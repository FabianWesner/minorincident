/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
import { l3ViewScale } from '../../../../../src/levels/L3/data';
import { adjacentCampaignPreset } from '../../campaignOrder';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  viewScale: l3ViewScale,
  gearCases: [{ level: 'L3', save: adjacentCampaignPreset('L3', 1), expectTier: 2 }],
};
