/** Physical raised-corridor traversal; protected only for geometry/presentation observation. */
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { SceneSession, stopServer } from '../scenelab/session';
import { provenance } from './accept/probe';
import { highwayPoint } from '../../src/content/districts/highwayRamp';
import type { Game } from '../../src/Game';
const out = process.env.RAMP_OUT ?? 'test-results/sweep-a2/ramps-clear';
mkdirSync(out + '/captures', { recursive: true });
const runs: unknown[] = [];
const stopX = Number(process.env.RAMP_STOP_X ?? 216);
try {
  for (const tier of process.env.RAMP_TIER ? [process.env.RAMP_TIER as 'low' | 'high'] : (['low', 'high'] as const)) {
    const s = new SceneSession({ tier, backend: 'webgl2', query: { ui: '1' } });
    const frames: unknown[] = [],
      commands: unknown[] = [];
    try {
      await s.open();
      await s.page.evaluate('window.__name=f=>f');
      await s.page.evaluate(async tier => {
        const a = window.__SS__!;
        a.settings.set({ quality: tier });
        await a.loadLevel('L3', { seed: 1, progression: 'L3-default' });
        a.missions.begin();
        a.pause();
        a.camera.follow();
        a.camera.zoom(1);
        a.cheats.god(true);
        a.bot.start('evade-only', { street: 'auto' });
        const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
        let reached = false;
        for (let i = 0; i < 1400; i++) {
          if (w.entities.get(1)!.transform.x >= 135) {
            reached = true;
            break;
          }
          await a.step(20);
        }
        a.bot.stop();
        a.input.clear();
        if (!reached) throw Error('Ordinary ramp prefix incomplete');
        (window as unknown as { qaRamp: unknown }).qaRamp = { path: [], goal: -1, pathIndex: 0 };
        document.documentElement.setAttribute('data-scene-hud', '');
        document.querySelectorAll('#hud,.hud').forEach(n => n.setAttribute('data-scene-hud', ''));
      }, tier);
      const read = () =>
        s.page.evaluate(() => {
          const g = (window.__SCENE__ as unknown as { game: Game }).game,
            w = g.world,
            p = w.entities.get(1)!;
          return {
            tick: w.tick,
            actualZoom: g.view.view.playerZoom,
            camera: g.view.view.getState(),
            player: { ...p.transform },
            hp: p.health.current,
            crossedAt: w.missions!.state.l3!.crossedAt,
            actors: [...w.entities.values()]
              .filter(e => !!e.infected && e.transform.x >= 130 && e.transform.x <= 212)
              .map(e => ({ id: e.id, hp: e.health.current, hidden: !!e.hidden, at: { ...e.transform }, mode: e.infected?.human?.mode })),
            figures: window
              .__SS__!.crowdFigures()
              .filter(f => f.feet.some(p => p[0] >= 130 && p[0] <= 212))
              .map(f => ({ id: f.id, drawn: f.drawn, feet: f.feet, lod: f.lod, clip: f.clip })),
          };
        });
      const photo = async (label: string) => {
        for (const zoom of [0.5, 1.5]) {
          await s.page.evaluate(async z => {
            window.__SS__!.camera.zoom(z);
            await window.__SS__!.screenshotReady();
          }, zoom);
          const file = `${out}/captures/${tier}-${label}-z${zoom}.png`;
          await s.page.screenshot({ path: file });
          frames.push({ file, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), label, zoom, state: await read() });
        }
        await s.page.evaluate(() => window.__SS__!.camera.zoom(1));
      };
      const ramps = await s.page.evaluate(() => {
        const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
        return w
          .districts!.districts.flatMap(d => d.decay.placements.filter(p => p.assetId === 'kit.highway-onramp'))
          .sort((a, b) => a.position[0] - b.position[0]);
      });
      const route = [
        { x: 139, z: 0 },
        ...ramps.flatMap((p, index) => [
          ...(index
            ? [
                { x: 169, z: 0 },
                { x: 170, z: -1.5 },
                { x: 177, z: -1.5 },
                { x: 179, z: 0 },
              ]
            : []),
          ...Array.from({ length: 25 }, (_, i) => {
            const q = highwayPoint(p, p.yaw > 1 ? 1 - i / 24 : i / 24);
            return { x: q[0], z: q[2] };
          }),
        ]),
        { x: 216, z: 0 },
      ];
      let waypoint = 0;
      await photo('before');
      const marks = [139, 144, 150, 156, 162, 167, 172, 179, 184, 190, 196, 203, 208, 215];
      let mark = 0;
      for (let i = 0; i < 2400; i++) {
        const before = await read();
        if (before.crossedAt || before.player.x >= stopX) break;
        if (mark < marks.length && before.player.x >= marks[mark]) {
          await photo(`x${marks[mark]}`);
          mark++;
        }
        while (waypoint < route.length - 1 && Math.hypot(route[waypoint].x - before.player.x, route[waypoint].z - before.player.z) < 0.45)
          waypoint++;
        const target = route[waypoint],
          azimuth = await s.page.evaluate(() => (window.__SCENE__ as unknown as { game: Game }).game.view.view.azimuth);
        const d = { dx: target.x - before.player.x, dz: target.z - before.player.z, azimuth };
        const norm = Math.hypot(d.dx, d.dz) || 1,
          right = Math.cos(d.azimuth) * d.dx - Math.sin(d.azimuth) * d.dz,
          down = Math.sin(d.azimuth) * d.dx + Math.cos(d.azimuth) * d.dz,
          keys = [];
        if (Math.abs(right) / norm > 0.34) keys.push(right > 0 ? 'KeyD' : 'KeyA');
        if (Math.abs(down) / norm > 0.34) keys.push(down > 0 ? 'KeyS' : 'KeyW');
        for (const k of keys) await s.page.keyboard.down(k);
        try {
          await s.page.evaluate(async n => window.__SS__!.step(n), Math.hypot(d.dx, d.dz) < 1 ? 1 : 3);
        } finally {
          for (const k of keys) await s.page.keyboard.up(k);
        }
        commands.push({ keys, before, after: await read() });
        if (i % 100 === 0) console.log(tier, i, waypoint, (await read()).player);
      }
      await photo('after');
      for (let i = 0; i < 10; i++) {
        await s.page.evaluate(async () => window.__SS__!.step(60));
        commands.push({ observationOnly: true, state: await read() });
        if (i === 4 || i === 9) await photo(`settled-${i + 1}s`);
      }
      runs.push({ tier, frames, commands, final: await read(), errors: s.errors });
      console.log(tier, frames.length, (await read()).player);
    } catch (e) {
      runs.push({ tier, frames, commands, failure: String(e) });
      console.log(tier, String(e));
    } finally {
      writeFileSync(
        out + '/receipt.json',
        JSON.stringify(
          {
            ...provenance(),
            stopX,
            method:
              'Ordinary evade-only InputFrame prefix to x135, then physical keyboard WASD only through raised corridor. Read-only authored ramp centreline and central-span van bypass at z-1.5 choose physical key directions; no static-nav path result is used. Default follow camera1 restored after each .5/1.5 photo. Courier damage suppressed for geometry/presentation, no route readability or mortal difficulty claim. No relocation/spawns/progression skips. Three-tick actor trajectories and ten-second settled observation retained.',
            runs,
          },
          null,
          2,
        ),
      );
      await s.close();
    }
  }
} finally {
  stopServer();
}
