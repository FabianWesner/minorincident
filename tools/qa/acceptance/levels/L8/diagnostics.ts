/** Owns the level's diagnostic cases, fixture defaults and capture settings. */
import { l8Of } from '../../../../../src/levels/L8/access';
import { ordinaryDiagnostics } from '../diagnostics';
export const diagnostics: typeof ordinaryDiagnostics = {
  ...ordinaryDiagnostics,
  nativeSummary: world => {
    const mission = world.systems.missions;
    const state = mission?.state as unknown as { l8?: { arenas?: Record<string, { phase: number }> } };
    return {
      l8Arenas: l8Of(mission) ? Object.fromEntries(Object.entries(state.l8?.arenas ?? {}).map(([k, v]) => [k, v.phase])) : undefined,
    };
  },
  assetTemporaryPrefix: 'l8-monkeys-',
};
