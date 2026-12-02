/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { cure } from '../../../../../src/levels/L10/district';
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  hiss: { fire: true, spawn: false },
  seedAnchor: (checkpoint, anchor) => (checkpoint ? cure.anchors[anchor ?? checkpoint] : undefined),
  staticBakeDistricts: ['D-CORRIDOR'],
};
