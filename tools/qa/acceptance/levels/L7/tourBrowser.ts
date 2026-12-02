/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
const l7DepartureOf = (w: import('../../../../../src/sim/root/SimWorld').SimWorld) =>
  (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services | undefined)?.departure ?? null;
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L7',
  async setup({ a, g, stop, walkTo }: Parameters<TourBrowserPolicy['setup']>[0]) {
    if (stop.setup?.startsWith('l7-')) {
      const name = stop.setup === 'l7-rocket' ? 'l7-rocket' : stop.setup === 'l7-corridor' ? 'l7-corridor-east' : 'l7-bus-boarding';
      if (stop.setup !== 'l7-rocket')
        for (const [x, z] of [
          [245, 16],
          [215, 16],
          [175, 16],
          [135, 16],
          [88, 16],
          [88, 46],
          [76, 46],
          [-30, 47.5],
        ])
          await walkTo({ x, z }, 2);
      await walkTo(g.world.systems.missions!.def.anchors[name], stop.setup === 'l7-bus' ? 3 : 1.2);
      if (stop.setup === 'l7-rocket') {
        a.input.set({ interact: true });
        await a.step(45);
        a.input.clear();
      }
    }
  },
  proof({ g }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l7: l7DepartureOf(g.world) ? { phase: l7DepartureOf(g.world)!.state.phase, boarded: l7DepartureOf(g.world)!.boarded.length } : null,
    };
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l7: ReturnType<typeof tourPolicy.proof>['l7'];
  }
}
