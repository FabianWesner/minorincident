/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  boundsMargin: 0.7,
  vehicleModes: [{ id: 'l7-bus', level: 'L7', frames: 1200, captureFrom: '120', order: 1, fixture: 'l7-bus' }],
};
