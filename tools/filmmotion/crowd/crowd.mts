// Frame time of a crowd as large as in today's levels, new figures and live game side by side. On a quiet machine only:
//   GPU=short GPU_NAME="crowd" sh -c 'node --import tsx tools/filmmotion/crowd/crowd.mts BUILD MOMENT.json [new] [live=FOLDER] [street=FOLDER] [without=life,ao] [zoom=1.5] [seconds=15] [profile] [worker] [pair=need]'
// BUILD: a built playground (its models are used), or mi-pixar/figures itself. The light bodies come from mi-pixar/figures, or from the folder in LIGHT. MOMENT: from census.ts; the live game starts from its `resume`; FOLDER is a build of it with VITE_QA_HOOKS=1. `street`: a build of street/config.ts beside it, the film figures in the game; with `street only` the live game is left out. `dry`: builds, opens nothing. `serve`: opens nothing either, but serves both games until it is stopped.
// `pair=SWITCH`: one sheet, the same four moments with (above) and without what the switch turns off (below), as large as on screen.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { loadavg } from 'node:os';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { browser, open } from '../../filmlab/serve';
import { find } from '../recipes';
import { heightOf, heights, resize, scaleOf, thingFile } from './street/size';

const [folder, momentFile, ...more] = process.argv.slice(2), here = dirname(fileURLToPath(import.meta.url)), repo = resolve(here, '../../..');
const set = (k: string) => more.find(a => a.startsWith(k + '='))?.slice(k.length + 1), zoom = set('zoom') ?? '1.5', seconds = Number(set('seconds') ?? 15);
const moment = JSON.parse(readFileSync(momentFile, 'utf8')) as { level: string; seed: number; top: Record<string, { tick: number; bodies: unknown[] }> };
const direct = !existsSync(folder + '/models'), full = (who: string) => (direct ? `${folder}/${who}/${who}.glb` : `${folder}/models/${who}.glb`);
/** A figure, or a picture that a built playground keeps beside its figures. */
const film = (name: string) => thingFile(name) ?? (name.endsWith('.glb') ? full(name.slice(0, -4)) : direct ? `/Users/wesner/Workspace/mi-pixar/shared/${name}` : `${folder}/models/${name}`);
const light = (who: string) => { const name = who.replace(/\.lod2$/, ''), file = `${name}.lod${name === who ? 1 : 2}.glb`; return process.env.LIGHT ? `${process.env.LIGHT}/${file}` : `${direct ? folder : '/Users/wesner/Workspace/mi-pixar/figures'}/${name}/${file}`; };
const top = moment.top[`screen ${zoom}`] ?? moment.top['screen 1'], whos = direct ? ['heroine', ...Object.keys(heights)].filter(w => existsSync(full(w))) : readdirSync(folder + '/models').filter(f => f.endsWith('.glb') && !f.startsWith('wpn')).map(f => f.slice(0, -4));
const { outputFiles } = await build({
  entryPoints: [here + '/main.ts'], bundle: true, format: 'esm', target: 'es2022', outdir: '/', write: false, logLevel: 'error', absWorkingDir: repo,
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true', 'import.meta.env.BASE_URL': '"/"', MOTION: JSON.stringify(Object.fromEntries(whos.map(w => [w, find(w).motion]))), MOMENT: JSON.stringify(top.bodies), LIGHT: JSON.stringify(whos.filter(w => w !== 'heroine' && existsSync(light(w)))) },
});
console.log(moment.level, 'tick', top.tick, top.bodies.length, 'bodies,', whos.length, 'figures:', whos.join(' '), (outputFiles[0].contents.length / 1e6).toFixed(1), 'MB');
if (more.includes('dry')) process.exit(0);
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const plain = (file: string) => { const data = readFileSync(file); return data[0] === 0x1f ? gunzipSync(data) : data; };
const serve = async (root: string, index: string, own?: Uint8Array) => {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url!.split('?')[0]), at = path === '/' ? index : path.startsWith('/light/') ? light(path.slice(7, -4)) : path.startsWith('/film/') ? film(path.slice(6)) : root + path,
      file = existsSync(at) || !set('live') ? at : set('live') + path;
    // Alone in its process a page gets a clock of 5 instead of 100 microseconds.
    for (const [h, v] of [['cross-origin-opener-policy', 'same-origin'], ['cross-origin-embedder-policy', 'require-corp']]) res.setHeader(h, v);
    res.setHeader('content-type', types[extname(path) || '.html'] ?? 'application/octet-stream');
    if (own && path === '/main.js') return void res.end(own);
    if (!existsSync(file)) return void res.writeHead(404).end();
    if (!path.endsWith('.glb')) return void res.end(readFileSync(file));
    // In the street a figure has the height the game gives it.
    const data = plain(file), who = path.match(/^\/(?:film|light)\/(.+?)(?:\.lod2)?\.glb$/)?.[1], k = !own && who && existsSync(full(who)) ? scaleOf(who, plain(full(who))) : 1;
    res.end(k === 1 ? data : resize(data, k, heightOf(who!)?.broad));
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  return { at: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => server.close() };
};
const lab = await serve(folder, here + '/index.html', outputFiles[0].contents), live = set('live') ? await serve(set('live')!, set('live') + '/index.html') : undefined, street = set('street') ? await serve(set('street')!, set('street') + '/index.html') : undefined;
const out = '/Users/wesner/Workspace/mi-pixar/crowd/', size = { width: 1920, height: 1080 };
if (more.includes('serve')) {
  const q = '/?test=1&renderer=webgpu&quality=high&audio=muted&dpr=1';
  console.log('street', street?.at + q, '\nlive', live?.at + q, '\nstops with this process');
  await new Promise(() => {});
}
const b = await browser(['--disable-frame-rate-limit', '--disable-gpu-vsync']), rows: Record<string, unknown>[] = [];
const note = (r: Record<string, unknown>) => (rows.push({ level: moment.level, zoom, ...r, load: +loadavg()[0].toFixed(1) }), console.log(JSON.stringify(rows.at(-1))));
try {
  const page = async () => (await b.newContext({ viewport: size, deviceScaleFactor: 1 })).newPage();
  // `new` with several lists, split by /: one after the other, `-` for everything on.
  if (more.includes('new')) for (const without of (set('without') ?? '-').split('/')) {
    const p = await page(), errors = await open(p, `${lab.at}/?zoom=${zoom}&without=${without}`);
    note({ what: 'new', without, ...(await p.evaluate(s => (window as any).lab.run(s), seconds)), still: await p.evaluate(() => (window as any).lab.still(4)), asleep: await p.evaluate(() => (window as any).lab.asleep()), cast: await p.evaluate(() => (window as any).lab.cast), errors: [...new Set(errors)].length });
    if (more.includes('profile')) {
      // Own time of the busiest functions, milliseconds a picture.
      const cdp = await p.context().newCDPSession(p);
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
      await cdp.send('Profiler.start');
      const { frames } = await p.evaluate(() => (window as any).lab.run(6)), { profile } = await cdp.send('Profiler.stop'), own = new Map<string, number>(), at = new Map(profile.nodes.map(n => [n.id, n.callFrame]));
      profile.samples!.forEach((id, i) => { const c = at.get(id)!, k = `${c.functionName || '?'}:${c.lineNumber + 1}`; own.set(k, (own.get(k) ?? 0) + profile.timeDeltas![i] / 1000 / frames); });
      console.log([...own].sort((a, b) => b[1] - a[1]).slice(0, 32).map(([k, ms]) => `${ms.toFixed(2)} ${k}`).join('  '));
    }
    await p.screenshot({ path: `${out}${moment.level}-new${without === '-' ? '' : '-' + without}.png` });
    await p.context().close();
  }
  const pair = set('pair');
  if (pair) {
    const parts: string[] = [], base = set('without') ? set('without') + ',' : '';
    for (const [row, without] of [base, base + pair].entries()) {
      const p = await page(), errors = await open(p, `${lab.at}/?zoom=${zoom}&without=${without}`);
      for (let k = 0; k < 4; k++) {
        await p.evaluate(() => { const { lab } = window as any; for (let i = 0; i < 50; i++) lab.tick(); lab.draw(1); });
        const clip = { x: [560, 960][k % 2], y: [230, 600][k >> 1], width: 400, height: 400 };
        parts.push(`<img src="data:image/png;base64,${(await p.screenshot({ clip })).toString('base64')}" style="position:absolute;left:${k * 400}px;top:${row * 404}px">`);
      }
      if (errors.length) console.log(errors);
      await p.context().close();
    }
    const p = await page();
    await p.setContent(`<body style="background:#fff">${parts.join('')}`);
    await p.screenshot({ path: `${out}${moment.level}-pair-${pair}.png`, clip: { x: 0, y: 0, width: 1600, height: 804 } });
    await p.context().close();
  }
  if (live || street) {
    // The same moment twice, the second time with everybody but the player there but not drawn: the difference is what drawing the figures costs.
    for (const what of [...(street ? ['street', ...(more.includes('worker') ? ['street worker'] : [])] : []), ...(live && !more.includes('street only') ? ['live', 'live unseen'] : [])]) {
      const p = await page(), resume = JSON.parse(readFileSync(momentFile.replace('.json', '.resume.json'), 'utf8')) as { current: { entities: { id: number; hidden?: boolean; infected?: object; civilian?: object }[] } };
      if (what === 'live unseen') for (const e of resume.current.entities) if (e.id !== 1 && (e.infected || e.civilian)) e.hidden = true;
      const errors = new Map<string, number>(), wrong = (t: string) => errors.set(t.slice(0, 700), (errors.get(t.slice(0, 700)) ?? 0) + 1);
      p.on('pageerror', e => wrong(String(e.stack ?? e)));
      p.on('console', m => { if (m.type() === 'error' || /WGSL|Invalid|validation/i.test(m.text())) wrong(m.text()); });
      await p.addInitScript('globalThis.__name = f => f');
      // How long the graphics card is busy: from the hand-over of each piece of work (or the end of the one before) to its end.
      await p.addInitScript(() => {
        const Q = (globalThis as any).GPUQueue?.prototype, submit = Q?.submit, card = ((globalThis as any).card = { busy: 0, end: 0 });
        if (Q) Q.submit = function (this: any, ...a: unknown[]) {
          const from = performance.now();
          submit.apply(this, a);
          void this.onSubmittedWorkDone().then(() => { const now = performance.now(); card.busy += now - Math.max(from, card.end); card.end = now; });
        };
      });
      await p.goto(`${(what.startsWith('street') ? street : live)!.at}/?test=1&renderer=webgpu&quality=high&audio=muted&dpr=1&profile${what === 'street worker' ? '&worker=1' : ''}`);
      await p.waitForFunction(() => '__SS__' in window, undefined, { timeout: 120000 });
      const r = await p.evaluate(async ({ level, seed, resume, seconds, zoom }) => {
        const a = (window as any).__SS__;
        await a.ready;
        await a.loadLevel(level, { seed, progression: level === 'L1' ? undefined : `${level}-default`, resume });
        a.cheats.god(true);
        a.camera.zoom(zoom);
        await a.screenshotReady();
        a.resume();
        const rows: number[][] = [], card = (window as any).card;
        let last = 0, busy = 0;
        const begin = performance.now(), from = a.tick();
        while (performance.now() - begin < (seconds + 2) * 1000) {
          const now = await new Promise<number>(requestAnimationFrame), f = a.perf();
          // Two seconds to come up to speed.
          if (last && now - begin > 2000) rows.push([now - last, f.simMs, f.updateCpuMs, f.renderCpuMs, card.busy - busy]);
          last = now; busy = card.busy;
        }
        const mid = (k: number, f: number) => +rows.map(x => x[k]).sort((x, y) => x - y)[Math.min(rows.length - 1, Math.floor(rows.length * f))].toFixed(2), both = (k: number) => [mid(k, 0.5), mid(k, 0.95)], f = a.perf();
        return { frames: rows.length, median: mid(0, 0.5), p95: mid(0, 0.95), worst: mid(0, 1), sim: both(1), figuresAndWorldMoved: both(2), drawing: both(3), card: both(4), cardMean: +(rows.reduce((n, x) => n + x[4], 0) / rows.length).toFixed(2), ticks: a.tick() - from, triangles: f.triangles, draws: f.drawCalls, backend: f.backend, infected: f.infected, profile: f.profile };
      }, { level: moment.level, seed: moment.seed, resume, seconds, zoom: Number(zoom) });
      note({ what, ...r, ...(what.startsWith('street') ? { film: await p.evaluate(() => { const { film: f } = window as any, c = f.cost; return { figures: f.all.size, out: [...f.all.values()].filter((o: any) => o.out).length, bodies: f.bodies, by: Object.fromEntries(Object.entries(f.by).map(([k, v]: any) => [k, `${(v / c.ticks).toFixed(2)} ms ${((f.count[k.replace(' life', '')] ?? 0) / c.ticks).toFixed(1)}`])), old: +(c.old / c.frames).toFixed(2), motion: +(c.motion / c.ticks).toFixed(2), life: +(c.life / c.ticks).toFixed(2), place: +(c.place / c.frames).toFixed(2), shadows: +(c.shadows / c.frames).toFixed(2), ...(f.beside ? { beside: +(c.beside / c.frames).toFixed(2), late: f.beside.late, told: f.beside.told } : {}) }; }).catch(String) } : {}) });
      for (const [t, n] of [...errors].slice(0, 6)) console.log(n, 'x', t);
      await p.screenshot({ path: `${out}${moment.level}-${what.replace(' ', '-')}.png` });
      await p.context().close();
    }
  }
} finally {
  await b.close();
  lab.close();
  live?.close();
  street?.close();
}
writeFileSync(`${out}${moment.level}-times.json`, JSON.stringify([...(existsSync(`${out}${moment.level}-times.json`) ? JSON.parse(readFileSync(`${out}${moment.level}-times.json`, 'utf8')) as object[] : []), ...rows], null, 1));
