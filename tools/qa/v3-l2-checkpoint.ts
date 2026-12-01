/** v3 L2 checkpoint: bot to the gate; frames before/at/after the crossing; officer shot sources and gate timing ledger. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../scenelab/session';
import { provenance } from './accept/probe';
import type { Game } from '../../src/Game';
const out = process.env.L2_CP_OUT ?? 'test-results/v3/l2-checkpoint';
mkdirSync(`${out}/captures`, { recursive: true });
const rows = [];
try {
  for (const tier of ['high', 'low'] as const)
    for (const zoom of [1, 1.5]) {
      if (process.env.CP_CELLS && !process.env.CP_CELLS.split(',').includes(`${tier}:${zoom}`)) continue;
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
            const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
            // approach: stop 12 m before the gate (x < 64) so the pre-crossing frame shows the line.
            for (let i = 0; i < 9000 && !(w.entities.get(1)!.transform.x > 62 && w.missions!.state.l2!.phase === 'escape'); i++)
              await a.step(10);
          },
          { tier, zoom },
        );
        const frames = [];
        const shotSources = new Set<number>();
        let crossedSeen = 0,
          closedSeen = 0;
        for (let i = 0; i < 900; i++) {
          const sample = await session.page.evaluate(async () => {
            const a = window.__SS__!,
              game = (window.__SCENE__ as unknown as { game: Game }).game,
              w = game.world,
              l = w.missions!.state.l2!,
              r = a.getState().render;
            await a.step(10);
            return {
              tick: w.tick,
              phase: l.phase,
              crossedAt: l.crossedAt,
              gateClosedAt: l.gateClosedAt,
              officers: l.officerIds.length,
              radioAt: l.radioAt,
              cpWait: (l as unknown as { cpWait?: string[] }).cpWait ?? null,
              clusterReached: (l as unknown as { clusterReached?: boolean }).clusterReached ?? null,
              runKidAt: (l as unknown as { runKidAt?: number }).runKidAt ?? null,
              pz: w.entities.get(1)!.transform.z,
              hp: w.entities.get(1)!.health.current,
              civilians: l.lineIds.length,
              shots: (r.vfx?.shots ?? []).map((s: { sourceId: number }) => s.sourceId),
              px: w.entities.get(1)!.transform.x,
            };
          });
          sample.shots.forEach((s: number) => shotSources.add(s));
          const key = !sample.crossedAt
            ? i % 15 === 0
              ? `approach${i}`
              : ''
            : !crossedSeen
              ? 'crossed'
              : sample.gateClosedAt && !closedSeen
                ? 'closed'
                : '';
          if (sample.crossedAt) crossedSeen = 1;
          if (sample.gateClosedAt) closedSeen = 1;
          if (key) {
            await session.page.evaluate(async () => window.__SS__!.screenshotReady());
            const file = `${out}/captures/${tier}-z${zoom}-t${sample.tick}-${key}.png`;
            await session.page.screenshot({ path: file });
            frames.push({ file, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), sample });
          }
          if (sample.phase === 'done') break;
        }
        const last = frames.at(-1)?.sample;
        rows.push({ tier, zoom, frames, shotSources: [...shotSources], last });
        assert.deepEqual(session.errors, []);
        console.log(
          tier,
          zoom,
          frames.length,
          'shot sources',
          [...shotSources].join(','),
          'crossed',
          last?.crossedAt,
          'closed',
          last?.gateClosedAt,
        );
      } finally {
        await session.close();
      }
    }
} finally {
  stopServer();
  writeFileSync(`${out}/receipt.json`, JSON.stringify({ ...provenance(), rows }, null, 2) + '\n');
}
