/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
import { l8Of } from '../../../../../src/levels/L8/access';
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L8',
  async setup({ a, g, stop, seek }: Parameters<TourBrowserPolicy['setup']>[0]) {
    if (stop.setup?.startsWith('l8-')) {
      await seek(() => l8Of(g.world.systems.missions!)!.state.breachedAt > 0, 6000);
      if (stop.setup !== 'l8-breach') {
        a.bot.start('complete');
        await seek(() => l8Of(g.world.systems.missions!)!.state.escapeCheckpoint, 60000);
        a.bot.stop();
        a.input.clear();
      }
      if (stop.setup === 'l8-departure') {
        a.bot.start('complete');
        await seek(() => g.world.systems.vehicles!.active !== null, 60000);
        a.bot.stop();
        a.input.clear();
      }
    }
  },
  proof({ g }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l8: l8Of(g.world.systems.missions)
        ? {
            breachedAt: l8Of(g.world.systems.missions)!.state.breachedAt,
            escapeCheckpoint: l8Of(g.world.systems.missions)!.state.escapeCheckpoint,
            boarded: g.world.systems.vehicles!.active !== null,
          }
        : null,
    };
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l8: ReturnType<typeof tourPolicy.proof>['l8'];
  }
}
