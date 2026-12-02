/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  gearCases: [{ level: 'L3', save: 'L4-default', expectTier: 2 }],
};
