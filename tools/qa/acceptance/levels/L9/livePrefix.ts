/** Owns the level's recorded ordinary-input prefix for live screenshot sessions. */
import type { LivePrefix } from '../livePrefix';
export const livePrefix: LivePrefix = {
  order: 2,
  async run({ page, level, step }) {
    if (process.argv.includes('--l9-bay-prefix')) {
      if (level !== 'L9') throw Error('Bay prefix requires L9');
      const prefix = await page.evaluate(
        async stopX => {
          const a = window.__SS__!,
            w = (
              window as unknown as {
                __SCENE__: {
                  game: {
                    world: {
                      vehicles: { cars: Map<number, { entity: { transform: { x: number; z: number } } }> };
                      missions: { controller: { level: { state: { carId: number } } } };
                    };
                  };
                };
              }
            ).__SCENE__.game.world;
          const x = () => w.vehicles.cars.get(w.missions.controller.level.state.carId)!.entity.transform.x;
          a.pause();
          a.bot.start('complete');
          try {
            for (let i = 0; i < 6000 && x() < stopX; i++) {
              a.pause();
              await a.step(5);
            }
          } finally {
            a.bot.stop();
            a.input.clear();
          }
          if (x() < stopX) throw Error('Native prefix did not reach the bridgehead approach');
          a.camera.follow();
          a.camera.zoom(1);
          return {
            tick: a.getState().tick,
            apcX: x(),
            method: 'Ordinary native complete InputFrames to the bridgehead approach; no relocation or objective skips.',
          };
        },
        Number(process.env.L9_PREFIX_X ?? 400),
      );
      console.log(JSON.stringify({ l9BayPrefix: prefix }));
      if (!step) await page.evaluate(() => window.__SS__!.resume());
    }
  },
};
