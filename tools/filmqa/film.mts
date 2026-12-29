// A film of the street or the live game with a fixed input, one picture for each tick, played back at 60 a second: true speed and smooth, but it says nothing about how fast the game runs.
//   GPU=long node --import tsx tools/filmqa/film.mts ROUTE.json OUT.mp4 at=ADDRESS [ticks=1500] [zoom=1] [level=L7]
// ROUTE.json: { at: [x, z], inputs: [[move x, move z, pressed, held], ...] }, one entry a tick.
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { browser } from '../filmlab/serve';

const [route, out, ...more] = process.argv.slice(2), M = '/Users/wesner/Workspace/mi-pixar/';
const set = (k: string, d: string) => more.find(m => m.startsWith(k + '='))?.slice(k.length + 1) ?? d;
const level = set('level', 'L7'), { at, inputs } = JSON.parse(readFileSync(route, 'utf8')), ticks = Number(set('ticks', String(inputs.length)));
const b = await browser([]);
try {
  const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage(), errors = new Set<string>();
  page.on('pageerror', e => errors.add(String(e).slice(0, 300)));
  await page.addInitScript('globalThis.__name = f => f');
  await page.goto(`${set('at', '')}/?test=1&renderer=webgpu&quality=high&audio=muted&dpr=1`);
  await page.waitForFunction(() => '__SS__' in window, undefined, { timeout: 90000 });
  await page.evaluate(async ({ level, resume, zoom, at }) => {
    const g = window as any, a = g.__SS__, frame = () => new Promise(r => requestAnimationFrame(r));
    await a.ready;
    await a.loadLevel(level, { seed: 1, progression: `${level}-default`, resume });
    a.pause();
    a.cheats.god(true); a.camera.zoom(zoom);
    await a.screenshotReady();
    for (let i = 0; i < 5; i++) { await a.step(1); await frame(); }
    a.teleport('player', { x: at[0], z: at[1] });
    for (let i = 0; i < 30; i++) { await a.step(1); await frame(); }
    // From here on the page's clock goes on by one tick a picture, however long the picture takes: effects and smoothing run at the game's speed.
    let now = performance.now();
    const real = requestAnimationFrame.bind(window);
    performance.now = () => (now += 0.0005);
    window.requestAnimationFrame = f => real(() => f(now));
    g.next = async (list: number[][]) => {
      for (const [x, z, pressed, held] of list) {
        a.input.set({ move: { x, z }, left: { pressed: !!pressed, held: !!held, released: false } });
        now += 1000 / 60;
        await a.step(1); await frame();
      }
    };
  }, { level, resume: JSON.parse(readFileSync(`${M}crowd/${level}-1.resume.json`, 'utf8')), zoom: Number(set('zoom', '1')), at });
  const enc = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '60', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-maxrate', '7M', '-bufsize', '14M', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-map_metadata', '-1', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise(r => enc.on('close', r)), t0 = Date.now(), cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < ticks; i++) {
    await page.evaluate(list => (window as any).next(list), [inputs[i]]);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93, optimizeForSpeed: true });
    if (!enc.stdin.write(Buffer.from(data, 'base64'))) await new Promise(r => enc.stdin.once('drain', r));
  }
  enc.stdin.end();
  await done;
  const e = await page.evaluate(() => { const a = (window as any).__SS__, sum = [1, 34, 35, 296, 323, 326, 393].map(i => { const t = a.getEntity(i)?.transform; return t ? [i, +t.x.toFixed(3), +t.z.toFixed(3)] : [i]; }); return { tick: a.tick(), sum }; });
  console.log(JSON.stringify(e), ((Date.now() - t0) / ticks).toFixed(0), 'ms a picture');
  for (const t of errors) console.log('ERROR', t);
} finally { await b.close(); }
console.log('END', out);
