/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = { ...ordinaryDiagnostics, defaultSeedPreset: 'L6-default' };
