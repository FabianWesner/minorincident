/** Owns the level's recorded ordinary-input prefix for live screenshot sessions. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { LivePrefix } from '../livePrefix';
export const livePrefix: LivePrefix = {
  order: 0,
  async run({ page, screenOnly, level, step }) {
    if (process.argv.includes('--l3-retreat-prefix')) {
      if (!screenOnly || level !== 'L3' || !process.env.LUNA_RUN_DIR)
        throw Error('Retreat prefix requires a recorded screenshot-only L3 session');
      const prefix = await page.evaluate(async () => {
        const a = window.__SS__!;
        a.pause();
        a.bot.start('complete', { street: 'auto' });
        try {
          for (let i = 0; i < 1800 && !a.missions.state()!.l3!.fallbackAt; i++) await a.step(5);
        } finally {
          a.bot.stop();
          a.input.clear();
        }
        if (!a.missions.state()!.l3!.fallbackAt) throw Error('Native retreat prefix did not reach fallback');
        a.camera.follow();
        a.camera.zoom(1);
        return {
          tick: a.getState().tick,
          marker: a.missions.state()!.marker,
          fallbackAt: a.missions.state()!.l3!.fallbackAt,
          method:
            'Ordinary native complete InputFrames through actual fallback; no relocation, actor protection, objective skips or onward route assist.',
        };
      });
      mkdirSync(process.env.LUNA_RUN_DIR, { recursive: true });
      writeFileSync(resolve(process.env.LUNA_RUN_DIR, 'prefix.json'), JSON.stringify(prefix, null, 2) + '\n');
      if (!step) await page.evaluate(() => window.__SS__!.resume());
    }
  },
};
