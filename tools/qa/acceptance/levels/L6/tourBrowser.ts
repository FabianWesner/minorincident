/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L6',
  async setup({ a, stop, seek }: Parameters<TourBrowserPolicy['setup']>[0]) {
    if (stop.setup === 'l6-gate' || stop.setup === 'l6-finale') {
      a.bot.start('complete');
      await seek(() => {
        const s = a.missions.state()!.l6!;
        return stop.setup === 'l6-gate' ? s.leaderX >= 148 : s.exitAt > 0;
      }, 90000);
      a.bot.stop();
      a.input.clear();
    }
  },
  proof({ state }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l6: state.l6
        ? {
            phase: state.l6.phase,
            leaderX: state.l6.leaderX,
            leaderZ: state.l6.leaderZ,
            platform: state.l6.platform,
            exitAt: state.l6.exitAt,
          }
        : null,
    };
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l6: ReturnType<typeof tourPolicy.proof>['l6'];
  }
}
