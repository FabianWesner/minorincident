/** Owns the level's recorded ordinary-input prefix for live screenshot sessions. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { LivePrefix } from '../livePrefix';
export const livePrefix: LivePrefix = {
  order: 1,
  async run({ page, screenOnly, level, step }) {
    if (process.argv.includes('--l1-pickup-prefix')) {
      if (!screenOnly || level !== 'L1' || !process.env.LUNA_RUN_DIR)
        throw Error('Pickup prefix requires a recorded screenshot-only L1 session');
      const prefix = await page.evaluate(async () => {
        const a = window.__SS__!;
        const deliver = () =>
          (a.missions.state() as unknown as { steps?: Record<string, { status?: string }> }).steps?.deliver?.status === 'active';
        a.pause();
        a.bot.start('complete');
        try {
          for (let i = 0; i < 1800 && !deliver(); i++) await a.step(5);
        } finally {
          a.bot.stop();
          a.input.clear();
        }
        if (!deliver()) throw Error('Native pickup prefix did not reach the delivery objective');
        a.camera.follow();
        a.camera.zoom(1);
        return {
          tick: a.getState().tick,
          marker: a.missions.state()!.marker,
          method:
            'Ordinary native complete InputFrames through the depot pickup; no relocation, actor protection, objective skips or onward route assist.',
        };
      });
      mkdirSync(process.env.LUNA_RUN_DIR, { recursive: true });
      writeFileSync(resolve(process.env.LUNA_RUN_DIR, 'prefix.json'), JSON.stringify(prefix, null, 2) + '\n');
      if (!step) await page.evaluate(() => window.__SS__!.resume());
    }
  },
};
