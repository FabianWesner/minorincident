/**
 * In-play pipeline builds for figures that first appear after the level loaded (fal-integration): the first textured
 * corpse (an infected killed by a blast) and the first dog/hound spawned next to the courier. Reports the renderer's
 * `drawBuilds` delta and the new build-log entries after each event; 0 means the level warm-up covered it.
 *
 *   E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/perf/first-draw-probe.ts <origin> [level=L1] [quality=high] [backend=webgpu]
 */
import { launchBrowser } from '../browser-pool/client';

const [origin = 'http://127.0.0.1:4361', level = 'L1', quality = 'high', backend = 'webgpu'] = process.argv.slice(2);
const browser = await launchBrowser({
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', ...(backend === 'webgpu' ? ['--enable-unsafe-webgpu'] : [])],
});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.setDefaultTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript('window.__name = fn => fn;');
  await page.goto(`${origin}/?testApi=1&audio=muted&dpr=1&quality=${quality}${backend === 'webgl2' ? '&renderer=webgl' : ''}`);
  await page.waitForFunction('!!window.__SS__');
  await page.evaluate(async l => {
    const api = (window as unknown as { __SS__: { ready: Promise<void>; loadLevel(id: string): Promise<void>; resume(): void } }).__SS__;
    await api.ready;
    await api.loadLevel(l);
    api.resume();
  }, level);
  const frames = (n: number) =>
    page.evaluate(async count => {
      for (let i = 0; i < count; i++) await new Promise<void>(r => requestAnimationFrame(() => r()));
    }, n);
  const state = () =>
    page.evaluate(() => {
      const p = (window as unknown as { __SS__: { perf(): { drawBuilds: number; drawBuildLog: string[] } } }).__SS__.perf();
      return { builds: p.drawBuilds, log: [...p.drawBuildLog] };
    });
  await frames(240);
  const report: Record<string, unknown> = { level, quality, backend };
  const step = async (name: string, act: string) => {
    const before = await state();
    report[name + 'Spawned'] = await page.evaluate(act);
    await frames(180);
    const after = await state();
    const delta = after.builds - before.builds;
    // The build log is a bounded ring: the last `delta` entries are this step's builds.
    report[name] = { drawBuilds: delta, newBuilds: delta > 0 ? after.log.slice(-delta) : [] };
  };
  // Idle baseline: frames with nothing new on screen.
  await step('idle', '0');
  await step(
    'corpse',
    `(() => { const api = window.__SS__, p = api.getEntity(1).transform; const ids = ['infected.runner','infected.sprinter','infected.nurse'].map((d, i) => api.spawn(d, { x: p.x + 3 + i * 0.8, z: p.z + 3 })); api.explosions.blast('explosion.grenade', { x: p.x + 3.8, z: p.z + 3 }); return ids; })()`,
  );
  report.corpseHealth = await page.evaluate(
    `(${JSON.stringify(report.corpseSpawned)}).map(id => window.__SS__.getEntity(id)?.health?.current ?? null)`,
  );
  await step(
    'dog',
    `(() => { const api = window.__SS__, p = api.getEntity(1).transform; return ['infected.dog', 'amb.dog'].map((d, i) => { try { return api.spawn(d, { x: p.x - 3 - i, z: p.z - 2 }); } catch (e) { return String(e); } }); })()`,
  );
  report.errors = errors;
  console.log(JSON.stringify(report, null, 1));
} finally {
  await browser.close();
}
