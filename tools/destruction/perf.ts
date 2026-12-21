import scenes from './scenes.json' with { type: 'json' };
import { mkdirSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../scenelab/session';
const backend = process.argv.includes('--webgpu') ? 'webgpu' : 'webgl2';
const session = new SceneSession({
  backend,
  tier: 'high',
  viewport: { width: 1280, height: 720 },
  nativeFrameTiming: process.argv.includes('--native'),
});
mkdirSync('test-results/scenery', { recursive: true });
const rows: unknown[] = [];
try {
  await session.open();
  const debuggerSession = await session.page.context().newCDPSession(session.page);
  await session.page.exposeFunction('heapMiB', async () => (await debuggerSession.send('Runtime.getHeapUsage')).usedSize / 1048576);
  const only = process.argv.find(arg => arg.startsWith('--level='))?.slice(8);
  const collapse = process.argv.includes('--collapse');
  for (const level of scenes.stress.filter(level => !only || level === only)) {
    const row = await session.page.evaluate(
      async ({ level, placement }) => {
        const api = window.__SS__!;
        api.settings.set({ quality: 'high' });
        await api.loadLevel(level, { seed: 1 });
        api.missions.begin();
        api.pause();
        const game = window.__SCENE__!.game;
        const w = game.world,
          district = w.systems.districts!,
          player = w.entities.get(1)!.transform;
        const candidates = district.districts.flatMap(d =>
          d.decay.placements
            .filter(p => (placement ? p.id === placement : p.assetId.startsWith('bld.')))
            .map(p => ({
              id: p.assetId,
              x: p.position[0] + d.origin[0],
              z: p.position[2] + d.origin[1],
            })),
        );
        const target = candidates.sort(
          (a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z),
        )[0];
        const { x, z } = target;
        api.camera.cinematic({ position: [x + 10.87, 12.25, z + 14.87], target: [x, 1.1, z + 4] }, true);
        await api.screenshotReady();
        const feed = w.systems.combat!.scenery;
        const { scenery: view, facades } = game.view.labControls().staging.districts!;
        const stages = [];
        for (const stage of ['baseline', 'mg', 'rockets']) {
          const samples: number[] = [],
            cpu: number[] = [];
          const count = stage === 'mg' ? 600 : stage === 'rockets' ? 20 : 0;
          let last = performance.now(),
            peak = 0,
            collapsePeak = 0,
            collapseUntil = -1;
          const before = facades.collapseCount;
          let built = before;
          for (let i = 0; i < count + 65; i++) {
            const start = performance.now();
            if (i < count) {
              const offset = Math.sin(i * 0.27) * 2;
              if (stage === 'mg') feed.ray('weapon.army-mg', { x: x + offset, y: 1.15, z: z + 10 }, { x: 0, z: -1 }, 16);
              else
                w.systems.explosions!.blast(
                  'explosion.rocket',
                  { x: x + offset, z: z + 3.5 },
                  { actionId: 'weapon.rocket-launcher', height: 1.12, damage: false },
                );
            }
            game.view.frame(i < count ? (stage === 'mg' ? 0.1 : 0.7) : 1 / 60);
            game.view.update(1);
            const elapsed = performance.now() - start;
            await new Promise(resolve => requestAnimationFrame(resolve));
            const end = performance.now();
            if (facades.collapseCount !== built) {
              built = facades.collapseCount;
              collapseUntil = i + 2;
            }
            if (i <= collapseUntil) collapsePeak = Math.max(collapsePeak, end - last);
            if (i < count) peak = Math.max(peak, end - last);
            if (i >= count + 15) {
              samples.push(end - last);
              cpu.push(elapsed);
            }
            last = end;
          }
          const p = api.perf();
          stages.push({
            stage,
            marks: view.stamps.length,
            p95: samples.sort((a, b) => a - b)[47],
            cpu95: cpu.sort((a, b) => a - b)[47],
            peak,
            collapsePeak,
            collapses: built - before,
            damaged: feed.damage?.states.size,
            draws: p.drawCalls,
            heapMiB: await (window as unknown as { heapMiB: () => Promise<number> }).heapMiB(),
            geometries: p.geometries,
            textures: p.textures,
          });
        }
        return { level, backend: api.perf().backend, tier: api.perf().quality.tier, target, stages };
      },
      { level, placement: collapse ? scenes.collapse[level as keyof typeof scenes.collapse] : undefined },
    );
    console.log(JSON.stringify(row));
    rows.push(row);
    writeFileSync(
      'test-results/scenery/' + (collapse ? 'collapse-' : 'perf-') + backend + '.json',
      JSON.stringify({ rows, errors: session.errors }, null, 2),
    );
    if ((backend === 'webgpu') !== (row.backend === 'webgpu')) throw Error('Backend fallback');
  }
  if (session.errors.length) throw Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
