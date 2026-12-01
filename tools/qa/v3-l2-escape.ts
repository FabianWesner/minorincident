/** v3 L2 tour: ordinary complete-bot route (god mode for observation), photographs at native milestones, both tiers. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../scenelab/session';
import { provenance } from './accept/probe';
import type { Game } from '../../src/Game';
const out = process.env.L2_TOUR_OUT ?? 'test-results/v3/l2-tour';
const zoom = Number(process.env.TOUR_ZOOM ?? 1.5);
const tiers = (process.env.TOUR_TIERS ?? 'high,low').split(',') as ('high' | 'low')[];
mkdirSync(`${out}/captures`, { recursive: true });
const runs = [];
try {
  for (const tier of tiers) {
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
        },
        { tier, zoom },
      );
      await session.page.addStyleTag({ content: '.story-bubble{visibility:visible!important}' });
      const frames = [],
        samples = [];
      const captured = new Set<string>();
      for (let i = 0; i < 20000; i++) {
        const sample = await session.page.evaluate(() => {
          const a = window.__SS__!,
            game = (window.__SCENE__ as unknown as { game: Game }).game,
            w = game.world,
            l = w.missions!.state.l2!,
            p = w.entities.get(1)!;
          const living = w.infected!.active.filter(e => e.health.current > 0 && !e.hidden && !e.pendingAdmission);
          const figures = a.crowdFigures(),
            drawn = living.filter(e => figures.find(f => f.id === e.id)?.drawn);
          return {
            tick: w.tick,
            phase: l.phase,
            missionPhase: w.missions!.state.phase,
            alarmAt: l.alarmAt,
            departAt: l.departAt,
            arrivedAt: l.arrivedAt,
            crewExitAt: l.crewExitAt,
            atDoorsAt: l.atDoorsAt,
            doorsOpenAt: l.doorsOpenAt,
            radioAt: l.radioAt,
            crossedAt: l.crossedAt,
            gateClosedAt: l.gateClosedAt,
            player: { ...p.transform },
            hp: p.health.current,
            living: living.length,
            drawn: drawn.length,
            groups: (() => {
              const seen = new Set<number>();
              let g4 = 0;
              const pos = living.map(e => ({ id: e.id, x: e.transform.x, z: e.transform.z }));
              for (const a of pos) {
                if (seen.has(a.id)) continue;
                const st = [a];
                seen.add(a.id);
                let n = 0;
                while (st.length) {
                  const c = st.pop()!;
                  n++;
                  for (const b of pos)
                    if (!seen.has(b.id) && Math.hypot(b.x - c.x, b.z - c.z) <= 4) {
                      seen.add(b.id);
                      st.push(b);
                    }
                }
                if (n >= 4) g4++;
              }
              return g4;
            })(),
            chasing: living.filter(e => (e as unknown as { infected?: { human?: { mode?: string } } }).infected?.human?.mode === 'chase')
              .length,
            nearest: Math.min(...living.map(e => Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z)), 999),
            hud: Array.from(document.querySelectorAll('#hud,.hud'))
              .map(n => (n as HTMLElement).innerText)
              .join(' | ')
              .slice(0, 300),
          };
        });
        samples.push(sample);
        const keys: string[] = [];

        if (sample.radioAt) keys.push('radio');
        if (sample.phase === 'escape') for (let x = -60; x <= 80; x += 8) if (sample.player.x >= x) keys.push(`escape-x${x}`);
        if (sample.crossedAt) {
          keys.push('crossed');
          if (sample.tick >= sample.crossedAt + 60) keys.push('crossed+1s');
        }
        if (sample.gateClosedAt) keys.push('gateClosed');
        const fresh = keys.filter(k => !captured.has(k));
        if (fresh.length) {
          fresh.forEach(k => captured.add(k));
          await session.page.evaluate(async () => window.__SS__!.screenshotReady());
          const file = `${out}/captures/${tier}-t${sample.tick}-${fresh[0]}.png`;
          await session.page.screenshot({ path: file });
          frames.push({ file, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), keys: fresh, sample });
        }
        if (sample.phase === 'done' || sample.missionPhase === 'progression' || sample.missionPhase === 'result') break;
        await session.page.evaluate(async fast => window.__SS__!.step(fast ? 60 : 10), sample.phase !== 'escape');
      }
      runs.push({
        tier,
        zoom,
        method: 'Complete-bot native InputFrames from fresh L2, courier damage suppressed for observation; no relocation/skips.',
        frames,
        samples,
      });
      assert.deepEqual(session.errors, []);
      console.log(tier, frames.length, samples.at(-1)?.phase, samples.at(-1)?.tick);
    } finally {
      await session.close();
    }
  }
} finally {
  stopServer();
  writeFileSync(`${out}/receipt.json`, JSON.stringify({ ...provenance(), runs }, null, 2) + '\n');
}
