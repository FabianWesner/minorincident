/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  gearCases: [{ level: 'L5', save: 'L6-default', expectTier: 4, time: 'night' }],
};
