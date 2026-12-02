/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L5',
  async setup({ a, g, stop, seek }: Parameters<TourBrowserPolicy['setup']>[0]) {
    if (stop.setup === 'l5-survivor' || stop.setup === 'l5-metro') {
      a.bot.start('complete');
      if (stop.setup === 'l5-survivor') await seek(() => a.missions.state()!.l5!.found > 0, 60000);
      else {
        const at = g.world.systems.missions!.def.anchors['l5-metro-in'];
        await seek(() => {
          const p = a.getState().player!.transform;
          return Math.hypot(p.x - at.x, p.z - at.z) < 7;
        }, 60000);
      }
      a.bot.stop();
      a.input.clear();
    }
  },
  proof({ state }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l5: state.l5 ? { phase: state.l5.phase, found: state.l5.found, metroAt: state.l5.metroAt } : null,
    };
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l5: ReturnType<typeof tourPolicy.proof>['l5'];
  }
}
