/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
import { lookViewpoints } from '../../../../../src/levels/L1/lookViewpoints';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  hiss: { fire: false, spawn: true },
  crowdScenes: [{ order: 2, name: 'l1-street' }],
  reviewSpots: lookViewpoints,
};
