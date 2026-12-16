/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { l9Of } from '../../../../../src/levels/L9/access';
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  saveSummary: save => ({ l9Crash: !!save.l9Crash }),
  nativeSummary: world => {
    const level = l9Of(world.systems.missions);
    return {
      l9: level
        ? { phase: level.state.phase, checkpoints: level.state.driving?.checkpoints, railCrossed: level.state.driving?.railCrossed }
        : undefined,
    };
  },
  vehicleModes: [{ id: 'L9', level: 'L9', frames: 9000, captureFrom: '8885', order: 0 }],
};
