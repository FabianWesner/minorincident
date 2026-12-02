/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  hiss: { fire: false, spawn: true },
  staticBakeDistricts: ['D-GROVE'],
  crowdScenes: [{ order: 2, name: 'l1-street' }],
};
