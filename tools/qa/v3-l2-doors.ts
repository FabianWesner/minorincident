/** v3 L2 doors: captures at doorsOpen, +0.25 s, +0.5 s with the follow camera at zoom 0.5 and 1.5; ledger of ambush infected on screen. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../scenelab/session';
import { provenance } from './accept/probe';
import type { Game } from '../../src/Game';
const out = process.env.L2_DOORS_OUT ?? 'test-results/v3/l2-doors';
mkdirSync(`${out}/captures`, { recursive: true });
const rows = [];
try {
  for (const tier of ['high', 'low'] as const)
    for (const zoom of [0.5, 1.5]) {
      const session = new SceneSession({ tier, backend: 'webgpu', query: { ui: '1' } });
      try {
        await session.open();
        await session.page.evaluate('window.__name=f=>f');
        await session.page.evaluate(
          async ({ tier, zoom }) => {
            const a = window.__SS__!;
            a.settings.set({ quality: tier });
            await a.loadLevel('L2', { seed: 1, progression: 'L2-default' });
            a.missions.begin();
            a.pause();
            a.camera.follow();
            a.camera.zoom(zoom);
            a.cheats.god(true);
            a.bot.start('complete');
            document.documentElement.setAttribute('data-scene-hud', '');
            document.querySelectorAll('#hud,.hud').forEach(n => n.setAttribute('data-scene-hud', ''));
            for (let i = 0; i < 6000 && !(window.__SCENE__ as unknown as { game: Game }).game.world.missions!.state.l2!.doorsOpenAt; i++)
              await a.step(1);
          },
          { tier, zoom },
        );
        const frames = [];
        for (const offset of [0, 8, 15, 30, 45]) {
          const sample = await session.page.evaluate(async offset => {
            const a = window.__SS__!,
              game = (window.__SCENE__ as unknown as { game: Game }).game,
              w = game.world,
              l = w.missions!.state.l2!;
            const target = l.doorsOpenAt + offset;
            while (w.tick < target) await a.step(1);
            await a.screenshotReady();
            const figures = a.crowdFigures();
            const inf = w
              .infected!.active.filter(e => e.health.current > 0 && !e.hidden && !e.pendingAdmission)
              .map(e => {
                const q = game.view.project(e.transform.x, e.transform.y + 0.4, e.transform.z),
                  f = figures.find(f => f.id === e.id);
                return {
                  id: e.id,
                  x: e.transform.x,
                  z: e.transform.z,
                  drawn: !!f?.drawn,
                  onScreen: Math.abs(q[0]) < 1 && Math.abs(q[1]) < 1 && Math.abs(q[2]) < 1,
                };
              });
            return {
              tick: w.tick,
              offset: w.tick - l.doorsOpenAt,
              zoom: game.view.view.playerZoom,
              living: inf.length,
              visible: inf.filter(e => e.drawn && e.onScreen).map(e => e.id),
              ambushIds: inf.filter(e => e.onScreen).length,
            };
          }, offset);
          const file = `${out}/captures/${tier}-z${zoom}-d${sample.offset}.png`;
          await session.page.screenshot({ path: file });
          frames.push({ file, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), sample });
        }
        rows.push({ tier, zoom, frames });
        assert.deepEqual(session.errors, []);
        console.log(tier, zoom, frames.map(f => `${f.sample.offset}:${f.sample.visible.length}`).join(' '));
      } finally {
        await session.close();
      }
    }
} finally {
  stopServer();
  writeFileSync(
    `${out}/receipt.json`,
    JSON.stringify(
      {
        ...provenance(),
        method:
          'Complete-bot (god) to doorsOpenAt, then single-tick steps to fixed offsets; follow camera at the stated zoom; visible = drawn crowd figure projected inside the viewport.',
        rows,
      },
      null,
      2,
    ) + '\n',
  );
}
