import { l6CastModels } from '../../../../../src/levels/L6/data';
/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = { ...ordinaryDiagnostics, defaultSeedPreset: 'L6-default', civilianModels: l6CastModels };
