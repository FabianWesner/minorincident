import { boot, expect, test, testUrl } from './fixtures';

// g-shader-warm guard: no graph may be built synchronously inside a frame after the loading card (Renderer.drawBuilds: node
// builds started inside render(); hidden/async compiles do not count). The case drives the biggest runtime burst found
// (docs/reports/g-shader-warm): a car that enters during play (L2's fire engine built 15 graphs in one frame; L4/L9
// restores and the L9 APC use the same VehicleView path). With that fix reverted this test fails with the 15 fire-engine
// builds. WebGPU high, as players run it; skipped without an adapter off macOS. The L6 gate sharing is covered by
// tests/shared/level-gate-leaf.test.ts.
test.use({
  launchOptions: {
    args:
      process.platform === 'darwin'
        ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-webgpu']
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'],
  },
});

/** Real play for `ms` (the game's own frame loop, god mode keeps the courier alive), then paused again. */
const play = (ms: number) =>
  `(async () => { const a = window.__SS__; a.resume(); await new Promise(r => setTimeout(r, ${ms})); a.pause(); })()`;

test('a car entering during play builds no graph inside a frame @smoke @shader-warm', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  const adapter = await page.evaluate(async () =>
    Boolean(await (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter()),
  );
  test.skip(!adapter && process.platform !== 'darwin', 'No WebGPU adapter in this headless browser');
  await boot(page, testUrl.replace('renderer=webgl', 'renderer=webgpu'));
  /** Draw builds logged since `before` (the log keeps the last 64). */
  const since = async (before: { count: number }) => {
    const perf = await page.evaluate(() => {
      const p = window.__SS__!.perf();
      return { count: p.drawBuilds, log: p.drawBuildLog };
    });
    return perf.log.slice(Math.max(0, perf.log.length - (perf.count - before.count)));
  };
  const count = () => page.evaluate(() => ({ count: window.__SS__!.perf().drawBuilds }));

  // L2: the fire engine is spawned by the story mid-level. Spawn one beside the courier after loading.
  await page.evaluate(async () => {
    const a = window.__SS__!;
    await a.loadLevel('L2', { seed: 1 });
    a.pause();
    a.missions.begin();
    a.cheats.god(true);
    a.camera.follow();
    await a.step(30);
  });
  await page.evaluate(play(1500));
  const before = await count();
  const truck = await page.evaluate(async () => {
    const a = window.__SS__!,
      p = a.getEntity(1)!.transform;
    const id = a.spawn('vehicle.fire-engine', { x: p.x + 6, z: p.z + 2 });
    await a.step(2);
    return id;
  });
  await page.evaluate(play(3000));
  const late = (await since(before)).filter(line => line.includes('[veh.'));
  test.info().annotations.push({ type: 'draw builds after loading', description: JSON.stringify(late) });
  // The car is compiled hidden first; it must still be shown within the 3 s of play (VehicleView records it only then).
  expect(await page.evaluate(() => window.__SS__!.getState().render.vehicles.map(v => v.id)), 'the spawned truck is drawn').toContain(truck);
  expect(late, 'vehicle graphs built inside a frame after loading (material@object<parents [asset])').toEqual([]);
});
