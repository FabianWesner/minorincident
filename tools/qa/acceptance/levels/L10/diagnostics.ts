import { synthesizeFarmAudio } from './audio/synthesis';
/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { resolveSeedAnchor } from '../../../../../src/levels/L10/views/seedAnchor';
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  hiss: { fire: true, spawn: false },
  seedAnchor: resolveSeedAnchor,
  seedAnchorTool: 'pursuit-seed-anchor',
  staticBakeDistricts: ['D-CORRIDOR'],
  audioSynthesis: { 'music-L10-fx': synthesizeFarmAudio },
};
