/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L4',
  async setup({ a, stop, seek }: Parameters<TourBrowserPolicy['setup']>[0]) {
    if (stop.setup?.startsWith('l4-')) {
      a.missions.completeObjective('quartermaster');
      await a.step(1);
      if (stop.setup === 'l4-alarm') await seek(() => a.missions.state()!.l4!.turnAt > 0, 6000);
      else {
        await seek(() => a.missions.state()!.l4!.tankId > 0, 9000);
        if (stop.setup === 'l4-tank-enter')
          await seek(() => {
            const e = a.getEntity(a.missions.state()!.l4!.tankId);
            return !!e && e.transform.x > -24 && e.transform.z < 39;
          }, 9000);
        if (stop.setup === 'l4-tank-hold') await seek(() => a.missions.state()!.l4!.tankPhase === 'hold', 9000);
      }
    }
  },
  proof({ state }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l4: state.l4 ? { phase: state.l4.phase, turnAt: state.l4.turnAt, tankId: state.l4.tankId, tankPhase: state.l4.tankPhase } : null,
    };
  },
  mutate({ a, g, stopId, enabled, mutations }: Parameters<TourBrowserPolicy['mutate']>[0]) {
    if (enabled('tank') && stopId === 'l4-tank-hold') {
      const id = a.missions.state()!.l4!.tankId!,
        tank = g.world.entities.get(id);
      if (!tank) throw new Error('Mutation requires the actual L4 tank');
      Object.assign(tank.transform, { x: -13, z: 23 });
      mutations.push({ kind: 'tank', id, at: { ...tank.transform } });
    }
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l4: ReturnType<typeof tourPolicy.proof>['l4'];
  }
}
