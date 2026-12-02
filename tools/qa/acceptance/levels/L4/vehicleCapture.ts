/** Owns the level's vehicle preparation, contact classifications, recovery evidence and coverage rules. */
import type { VehicleCaptureFactory } from '../vehicleCapture';
export const create: VehicleCaptureFactory = ordinary => {
  return {
    ...ordinary,
    level: 'L4',
    async prepare(api, w, fixture) {
      const mission = w.systems.missions!;

      // The same production-controller preparation as Scene Lab's L4
      // parked/tank fixtures, on the full native level and quality budget.
      for (let frames = 0; frames < 3600 && mission.state.l4!.phase === 'convoy'; frames += 60) await api.step(60);
      if (mission.state.l4!.phase === 'convoy') throw new Error('Native L4 convoy did not park');
      if (fixture === 'l4-tank') {
        mission.completeObjective('quartermaster');
        for (let frames = 0; frames < 10800 && mission.state.l4!.tankPhase !== 'hold'; frames += 60) await api.step(60);
        if (mission.state.l4!.tankPhase !== 'hold') throw new Error('Native L4 tank did not reach its post');
      }

      const state = mission.state.l4;
      return fixture === 'l4-tank' ? state?.tankId : state?.convoyIds[0];
    },
    contact(w, e) {
      const l4State = w.systems.missions?.state.l4;
      return {
        l4Group: l4State
          ? {
              emerged: l4State.emergedIds.includes(e.id),
              collapse: l4State.collapseIds.includes(e.id),
              alpha: l4State.alphaIds.includes(e.id),
              origin: l4State.origin[e.id] ?? null,
            }
          : null,
      };
    },
  };
};
export const vehicleCapture = { create, requiredContexts: [], requiredCorrections: [] };
