/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L3',
  async setup({ a, stop, seek }: Parameters<TourBrowserPolicy['setup']>[0]) {
    if (stop.setup === 'l3-finale') {
      a.bot.start('complete');
      await seek(() => !!a.missions.state()!.l3!.finaleAt, 30000);
      a.bot.stop();
      a.input.clear();
    }
  },
  proof({ state }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l3: state.l3 ? { phase: state.l3.phase, finaleAt: state.l3.finaleAt } : null,
    };
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l3: ReturnType<typeof tourPolicy.proof>['l3'];
  }
}
