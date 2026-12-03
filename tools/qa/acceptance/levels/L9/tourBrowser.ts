/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
import { l9Of } from '../../../../../src/levels/L9/access';
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L9',
  async setup({ a, g, stop, seek, driveRoute }: Parameters<TourBrowserPolicy['setup']>[0]) {
    if (stop.setup?.startsWith('l9-')) {
      if (!driveRoute) throw new Error('L9 requires the authored road route');
      // Match LevelNineBot's pure pursuit policy through the game's public replay input feed.
      // Vehicles interpret these axes in keyboard mode; mouse-driven vehicle mode expects cursor steering.
      let index = 1;
      const started = a.tick(),
        frame = structuredClone(g.world.inputFrame);
      const switchRadius = (i: number) => {
        const [a, b, c] = [driveRoute[i - 1], driveRoute[i], driveRoute[i + 1]];
        if (!c) return 6;
        const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
        return 6 + 10 * Math.min(1, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / (Math.PI / 2));
      };
      g.input.feed = {
        scheme: 'keyboard',
        next: () => {
          if (l9Of(g.world.systems.missions!)!.state.phase !== 'driving') {
            frame.drive = { throttle: 0, steer: 0 };
            return frame;
          }
          const p = a.getEntity(l9Of(g.world.systems.missions!)!.state.carId)!.transform;
          while (index < driveRoute.length - 1 && Math.hypot(driveRoute[index][0] - p.x, driveRoute[index][1] - p.z) < switchRadius(index))
            index++;
          const want = -Math.atan2(driveRoute[index][1] - p.z, driveRoute[index][0] - p.x),
            delta = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
          frame.drive = { throttle: 0.7, steer: Math.max(-1, Math.min(1, delta * 2)) };
          return frame;
        },
      };
      try {
        while (l9Of(g.world.systems.missions!)!.state.phase === 'driving') {
          const p = a.getEntity(l9Of(g.world.systems.missions!)!.state.carId)!.transform;
          if (a.tick() - started > 90000)
            throw new Error(`L9 driving tour did not reach the outskirts: ${JSON.stringify({ car: p, waypoint: index })}`);
          await a.step(60);
        }
      } finally {
        g.input.feed = null;
        a.input.clear();
      }
      if (stop.setup === 'l9-fall') await seek(() => l9Of(g.world.systems.missions!)!.state.phase === 'fall', 2000);
      if (stop.setup === 'l9-crawl') await seek(() => l9Of(g.world.systems.missions!)!.state.phase === 'dazed', 2000);
    }
  },
  proof({ a, g }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l9: l9Of(g.world.systems.missions)
        ? { phase: l9Of(g.world.systems.missions)!.state.phase, car: a.getEntity(l9Of(g.world.systems.missions)!.state.carId)?.transform }
        : null,
    };
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l9: ReturnType<typeof tourPolicy.proof>['l9'];
  }
}
