/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  hiss: { fire: false, spawn: true },
  qualityCheckpoint: 'turn',
  vehicleModes: [
    { id: 'l4-parked', level: 'L4', frames: 1200, captureFrom: '120', order: 2, fixture: 'l4-parked' },
    { id: 'l4-tank', level: 'L4', frames: 1380, captureFrom: '120', order: 3, fixture: 'l4-tank' },
  ],
};
