// Last frame of one level vs the first frame of the next, same camera (lane l9-l10-continuity, PO 2026-12-17 "The start of level 10
// doesn't match the end of level 9 at all").
//   npm run build:qa && npx vite preview --host 127.0.0.1 --port 4886 --strictPort &
//   E2E_PORT=4886 sh tools/e2e-lock.sh npx tsx tools/qa/level-seam.ts http://127.0.0.1:4886 <out dir> \
//     --from L9 --checkpoint outskirts-approach --done crash-finished --to L10 [--quality high|low]
// Loads the first level's default progression, restores the checkpoint, steps until the mission state `--done` is set, shoots that
// frame from the ending's shot (courier/wreck midpoint from +20, 15, -22), then loads the next level from that very campaign save
// (the committed hand-over) and shoots its first frame from the same camera pose and from its own game camera.
// Writes <from>-end-<q>.jpg, <to>-start-<q>.jpg, <to>-start-game-<q>.jpg and seam-<q>.json (wreck/courier/dog poses).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launchProfile } from '../browser-pool/client';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    quality: { type: 'string', default: 'high' },
    from: { type: 'string' },
    checkpoint: { type: 'string' },
    to: { type: 'string' },
    done: { type: 'string', default: 'finished' },
  },
});
const from = values.from!,
  to = values.to!;
const [origin, outArg] = positionals;
const out = resolve(outArg ?? 'test-results/level-seam');
mkdirSync(out, { recursive: true });
const context = await launchProfile(mkdtempSync(`${tmpdir()}/seam-profile-`), {
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
  viewport: { width: 1280, height: 720 },
});
const q = values.quality;
try {
  const page = await context.newPage();
  await page.addInitScript('window.__name = (f) => f');
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  await page.goto(`${origin}/?debug=true&testApi=1&scenelab=1&dpr=1&audio=muted&quality=high`);
  await page.waitForFunction(() => !!window.__SS__, null, { timeout: 180000 });
  const t0 = Date.now();
  const log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`);
  await page.evaluate(async id => {
    const a = window.__SS__!;
    await a.ready;
    await a.loadLevel(id, { seed: 1, progression: `${id}-default` as never });
    a.pause();
  }, from);
  log(`${from} loaded`);
  await page.evaluate(
    async ([id, checkpoint]) => {
      await window.__SS__!.loadLevel(id, { seed: 1, checkpoint });
      window.__SS__!.pause();
    },
    [from, values.checkpoint!] as const,
  );
  const where = () =>
    page.evaluate(() => {
      const a = window.__SS__!,
        p = a.getEntity(1)!.transform,
        st = a.missions.state()!,
        apc = a.query({ archetype: 'vehicle.military-apc' })[0]?.transform;
      return {
        apc: apc && [+apc.x.toFixed(1), +apc.z.toFixed(1), +apc.yaw.toFixed(2)],
        tick: a.tick(),
        x: +p.x.toFixed(1),
        z: +p.z.toFixed(1),
        cp: st.checkpoint,
        states: st.states,
      };
    });
  log(`checkpoint ${JSON.stringify(await where())}`);
  for (let i = 0; i < 40; i++) {
    const done = await page.evaluate(async state => {
      const a = window.__SS__!;
      for (let k = 0; k < 6 && !a.missions.state()?.states[state]; k++) await a.step(10);
      return !!a.missions.state()?.states[state];
    }, values.done!);
    if (done) break;
  }
  const ending = await where();
  log(`ending ${JSON.stringify(ending)}`);
  const ents = () =>
    page.evaluate(() => {
      const a = window.__SS__!;
      const all = a.query({ within: { x: 530, z: 0, r: 120 } });
      const pick = (e: (typeof all)[number]) => ({
        id: e.id,
        kind: e.archetype ?? e.kind,
        x: +e.transform.x.toFixed(2),
        y: +e.transform.y.toFixed(2),
        z: +e.transform.z.toFixed(2),
        yaw: +e.transform.yaw.toFixed(3),
        hidden: !!e.hidden,
      });
      return {
        courier: pick(a.getEntity(1)!),
        corgi: all.filter(e => e.companion).map(pick),
        apc: all.filter(e => String(e.archetype ?? '').includes('apc')).map(e => ({ ...pick(e), health: e.health.current })),
      };
    });
  // The L9 ending's story shot (LevelNineCrash.cameraPose, dazed..leap): courier/wreck midpoint from (+20, 15, -22).
  const cam = await page.evaluate(() => {
    const a = window.__SS__!,
      p = a.getEntity(1)!.transform,
      car = a.query({ within: { x: 530, z: 0, r: 120 } }).find(e => String(e.archetype ?? '').includes('apc'))?.transform ?? p;
    const x = (p.x + car.x) / 2,
      z = (p.z + car.z) / 2;
    return { pose: { position: [x + 20, 15, z - 22], target: [x, 0.5, z] } };
  });
  // The same fixed camera for both frames (the inspection camera: game lighting, geometry and LOD), canvas only.
  const shoot = async (path: string, pose: unknown) => {
    await page.evaluate(
      ([p, tier]) => {
        const a = window.__SS__!;
        // LOW is switched on live: a checkpoint load started at LOW stalls headless (lane l9-l10-continuity).
        (a as unknown as { debug: { renderQuality(t: string): void } }).debug.renderQuality(tier as string);
        a.inspect.enable(true, { courier: 'unchanged' });
        a.inspect.setCamera(p as never);
      },
      [pose, q] as const,
    );
    const hide = await page.addStyleTag({
      content: 'body *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}',
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path, type: 'jpeg', quality: 80 });
    await hide.evaluate(e => (e as Element).remove());
    await page.evaluate(() => window.__SS__!.inspect.enable(false));
  };
  await shoot(`${out}/${from}-end-${q}.jpg`, cam.pose);
  const endEntities = await ents();
  // Hand the campaign to L10 exactly as the game does (the completed save holds the crossing hand-over).
  const opening = await page.evaluate(
    async ([id, camera]) => {
      const a = window.__SS__!;
      const save = a.campaign.state();
      await a.loadLevel(id as string, { seed: 1 });
      a.pause();
      await a.step(1);
      void camera;
      return { handover: !!save?.crossingHandover, anchor: save?.crossingHandover?.anchor };
    },
    [to, cam?.pose ?? null] as const,
  );
  await shoot(`${out}/${to}-start-${q}.jpg`, cam.pose);
  const startEntities = await ents();
  // And L10's own game camera at its first frame.
  await page.evaluate(async () => {
    const a = window.__SS__!;
    a.camera.follow();
    await a.step(1);
  });
  await page.screenshot({ path: `${out}/${to}-start-game-${q}.jpg`, type: 'jpeg', quality: 80 });
  const report = { quality: q, from, to, ending, camera: cam, endEntities, opening, startEntities, errors };
  writeFileSync(`${out}/seam-${q}.json`, JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report).slice(0, 3000));
} finally {
  await context.close();
}
