/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  glassDistrict: 'D-GROVE',
  crowdScenes: [{ order: 0, name: 'l2-fight' }],
};
