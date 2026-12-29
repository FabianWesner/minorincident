// Plays the film figures in the real street and takes strips out of the running picture, full figures and light ones at the same ticks.
//   GPU=short node --import tsx tools/filmqa/street.mts SCENE.js OUT_FOLDER [both=light,full] [gl=webgpu,webgl] [zoom=1.5] [quality=high] [level=L7] [video] [film=FOLDER/models] at=ADDRESS
// ADDRESS: http://127.0.0.1:PORT of the street or the live game, as printed by crowd.mts ... serve (it gives the figures their heights).
// SCENE.js runs in the page with `a` (the game's test interface), `film` and `qa`:
//   qa.go(ticks)             plays on, one tick for each picture as the game does
//   qa.shot(name, id|{x,y}, size)  a square of the screen as it is, round a figure or a point; same names in both runs come out side by side
//   qa.pair(name, where, w, h) the same picture twice: as it is, and with everybody whole (NAME and NAME-full)
//   qa.full()                everybody whole and with a body, at any distance (the run `full` calls it before the scene)
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { browser } from '../filmlab/serve';

const [scene, out, ...more] = process.argv.slice(2), M = '/Users/wesner/Workspace/mi-pixar/';
const set = (k: string, d: string) => more.find(m => m.startsWith(k + '='))?.slice(k.length + 1) ?? d;
const level = set('level', 'L7'), home = set('at', '');
const resumeAt = `${M}crowd/${level}-1.resume.json`, js = readFileSync(scene, 'utf8');
mkdirSync(out, { recursive: true });
const b = await browser([]);
try {
  for (const gl of set('gl', 'webgpu').split(',')) for (const kind of set('both', 'light').split(',')) {
    const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, ...(more.includes('video') ? { recordVideo: { dir: out, size: { width: 1280, height: 720 } } } : {}) })).newPage(), errors = new Map<string, number>();
    const wrong = (t: string) => errors.set(t.slice(0, 300), (errors.get(t.slice(0, 300)) ?? 0) + 1);
    page.on('pageerror', e => wrong(String(e.stack ?? e)));
    page.on('console', m => { if (m.type() === 'error' || /WGSL|Invalid|validation/i.test(m.text())) wrong(m.text()); });
    page.on('response', r => { if (r.status() === 404) wrong('404 ' + new URL(r.url()).pathname); });
    await page.addInitScript('globalThis.__name = f => f');
    await page.exposeFunction('take', async (name: string, x: number, y: number, w: number, h: number) => {
      await page.screenshot({ path: `${out}/${name}.${gl}.${kind}.jpg`, quality: 90, type: 'jpeg', clip: { x: Math.round(Math.max(0, Math.min(1920 - w, x - w / 2))), y: Math.round(Math.max(0, Math.min(1080 - h, y - h / 2))), width: w, height: h } });
    });
    // The served street gives no pictures of the figures at present: they come from this folder.
    if (set('film', '')) await page.route(/\/film\/.*\.webp$/, r => r.fulfill({ path: set('film', '') + new URL(r.request().url()).pathname.slice(5), contentType: 'image/webp' }));
    await page.goto(`${home}/?test=1&renderer=${gl}&quality=${set('quality', 'high')}&audio=muted&dpr=1`);
    await page.waitForFunction(() => '__SS__' in window, undefined, { timeout: 90000 });
    const resume = existsSync(resumeAt) && !more.includes('fresh') ? JSON.parse(readFileSync(resumeAt, 'utf8')) : undefined;
    const said = await page.evaluate(async ({ level, resume, zoom, js, kind }) => {
      const g = window as any, a = g.__SS__;
      await a.ready;
      await a.loadLevel(level, { seed: 1, progression: level === 'L1' ? undefined : `${level}-default`, resume });
      a.pause();
      a.cheats.god(true); a.camera.zoom(zoom);
      await a.screenshotReady();
      let whole = false;
      const keep = () => { if (whole && g.film) for (const o of g.film.all.values()) if (!o.whole) { o.whole = true; for (const [t, k, v] of [[o.d.figure, 'far', false], [o.d.shown.life, 'level', 0]] as const) Object.defineProperty(t, k, { get: () => v, set() {} }); } };
      const frame = () => new Promise(r => requestAnimationFrame(r));
      const qa = {
        frame,
        full() { whole = true; const c = g.film.crowd; c.whole = c.near = c.speck = 0; keep(); },
        async go(n: number) { for (let i = 0; i < n; i++) { keep(); await a.step(1); await frame(); } },
        async pair(name: string, where?: any, w = 640, h = 480) {
          const c = g.film.crowd, was = [c.whole, c.near, c.speck], p = typeof where === 'number' ? qa.at(where) : where ?? { x: 960, y: 540 };
          await g.take(name, p.x, p.y, w, h);
          c.whole = c.near = c.speck = 0; for (let i = 0; i < 4; i++) { await a.step(0); await frame(); }
          await g.take(name + '-full', p.x, p.y, w, h);
          [c.whole, c.near, c.speck] = was; for (let i = 0; i < 4; i++) { await a.step(0); await frame(); }
        },
        at(id: number) { const e = a.getEntity(id), p = a.camera.project(e.transform.x, (e.transform.y ?? 0) + 0.6, e.transform.z); return { x: (p[0] + 1) * 960, y: (1 - p[1]) * 540 }; },
        async shot(name: string, where: any = { x: 960, y: 540 }, w = 480, h = w) { const p = typeof where === 'number' ? qa.at(where) : where; await g.take(name, p.x, p.y, w, h); return p; },
      };
      if (kind === 'full') qa.full();
      const run = new Function('a', 'film', 'qa', `return (async () => { ${js} })()`);
      return await run(a, g.film, qa);
    }, { level, resume, zoom: Number(set('zoom', '1')), js, kind });
    console.log(gl, kind, JSON.stringify(said));
    for (const [t, n] of [...errors].slice(0, 5)) console.log('ERROR', n, 'x', t);
    await page.context().close();
  }
} finally { await b.close(); }
console.log('END', readdirSync(out).length, 'pictures in', out);
