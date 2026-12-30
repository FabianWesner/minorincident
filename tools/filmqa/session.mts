// One long visit without a reload: three minutes of every button on every figure, then the same portraits and numbers as at the start.
// node --import tsx tools/filmqa/session.mts [--build DIR] [--backend webgl] [--minutes 3]   Holds the GPU lock for the whole visit: at most 5 minutes.
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { browser } from '../filmlab/serve';

const arg = (n: string, d = '') => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const root = arg('build', '/Users/wesner/Workspace/mi-pixar/qa/round5'), backend = arg('backend', 'webgpu'), minutes = Math.min(3.2, Number(arg('minutes', '3'))), dir = '/Users/wesner/Workspace/mi-pixar/qa/session';
mkdirSync(dir, { recursive: true });
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
const server = createServer((q, r) => {
  const p = decodeURIComponent(q.url!.split('?')[0]), f = root + (p === '/' ? '/index.html' : p);
  if (!existsSync(f) || statSync(f).isDirectory()) return void r.writeHead(404).end();
  r.setHeader('content-type', types[extname(f)] ?? 'application/octet-stream');
  createReadStream(f).pipe(r);
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const b = await browser(), notes: Record<string, unknown>[] = [], errors: string[] = [];
try {
  const page = await b.newPage({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 1 }), cdp = await page.context().newCDPSession(page), pause = (ms: number) => page.waitForTimeout(ms);
  page.on('pageerror', e => errors.push(String(e.stack ?? e).slice(0, 400)));
  page.on('console', m => /error|warning/.test(m.type()) && errors.push(m.text().slice(0, 300)));
  await page.addInitScript('globalThis.__name = f => f');
  await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/${backend === 'webgl' ? '?backend=webgl' : ''}`);
  await page.waitForFunction(() => 'ready' in window, undefined, { timeout: 90000 });
  await page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 60000 });
  await page.evaluate(`{ window.gaps = []; let t = performance.now(); const f = () => { const n = performance.now(); gaps.push(n - t); t = n; requestAnimationFrame(f); }; requestAnimationFrame(f); }`);
  const press = (name: string, title = '') => page.evaluate(([name, title]) => {
    const all = [...document.querySelectorAll('aside button')].filter(x => x.textContent === name && (!title || x.closest('.row')!.previousElementSibling!.textContent === title)) as HTMLElement[];
    if (!all.length) throw Error('no button ' + name);
    all[0].click();
  }, [name, title]);
  const view = (name: string) => page.evaluate(n => ([...document.querySelectorAll('#view button')].find(x => x.textContent === n) as HTMLElement).click(), name);
  const figures = ['Heroine', 'Resident', 'Zombie', 'Alpha'];
  /** The same calm state of each figure: portrait, whole body, and what it consists of. */
  const measure = async (when: string) => {
    for (const w of figures) {
      await press('None', 'Opponent'); await press('Nothing', 'In the hand');
      // Always the same spot, or light and background differ between start and end.
      await page.evaluate(() => Object.assign((window as any).lab.me.figure.intent, { x: 0, z: 0, yaw: 0.6 }));
      await press(w, 'Figure'); await pause(500);
      // What the visitor finds before he touches anything: the face must be its own again.
      const found = await page.evaluate(() => { const { lab } = window as any, f = lab.me.shown.life.face; return { who: lab.me.who, playing: f.playing ?? '', lost: lab.me.lost.length, mode: lab.me.figure.mode, hands: lab.me.figure.actor?.name ?? '' }; });
      await press('Calm', 'Face'); await view('Portrait'); await pause(1700);
      await page.screenshot({ path: `${dir}/${backend}-${when}-${w}-face.jpg`, type: 'jpeg', quality: 84, clip: { x: 60, y: 0, width: 700, height: 700 } });
      await view('Close'); await pause(1100);
      await page.screenshot({ path: `${dir}/${backend}-${when}-${w}-body.jpg`, type: 'jpeg', quality: 84, clip: { x: 60, y: 0, width: 700, height: 700 } });
      const state = await page.evaluate(() => {
        const { lab } = window as any, pupils: number[] = [], glow: number[] = [];
        let shown = 0;
        lab.me.root.traverse((o: any) => { if (o.isMesh && o.visible) shown++; for (const m of [o.material].flat()) { const p = m?.userData?.pupilSize; if (p) pupils.push(+p.value.toFixed(3)); if (m?.emissiveIntensity !== undefined) glow.push(m.emissiveIntensity); } });
        return { pupils, glow: [...new Set(glow)], shown, height: +lab.me.model.bone('head').getWorldPosition(new lab.eye.to.constructor()).y.toFixed(3) };
      });
      notes.push({ when, figure: w, found, ...state });
    }
    await page.evaluate('gaps.length = 0'); await pause(4000);
    await cdp.send('HeapProfiler.collectGarbage');
    const heap = (await cdp.send('Runtime.getHeapUsage')).usedSize, rest = await page.evaluate(() => {
      const { lab } = window as any, r = lab.stage.renderer, g = (window as any).gaps.slice().sort((a: number, b: number) => a - b), size = r.getDrawingBufferSize(new (lab.eye.to.constructor)());
      let objects = 0; lab.stage.scene.traverse(() => objects++);
      return { objects, memory: { ...r.info.memory }, calls: r.info.render.drawCalls ?? r.info.render.calls, triangles: r.info.render.triangles, picture: `${size.x}x${size.y}`, mean: +(g.reduce((a: number, b: number) => a + b, 0) / g.length).toFixed(1), p95: +g[Math.floor(g.length * 0.95)].toFixed(1), worst: +g[g.length - 1].toFixed(1) };
    });
    notes.push({ when, heapMB: +(heap / 1e6).toFixed(1), ...rest });
  };
  await measure('start');
  const from = Date.now(); let round = 0;
  while (Date.now() - from < minutes * 60000) for (const w of figures) {
    if (Date.now() - from > minutes * 60000) break;
    round++;
    await press(w, 'Figure'); await pause(300);
    for (const f of ['Happy', 'Angry', 'Pain']) { await press(f, 'Face'); await pause(350); }
    await press(w === 'Zombie' ? 'Resident' : 'Zombie', 'Opponent'); await pause(400);
    for (const a of ['Forehand', 'Overhead', 'Shoot', 'Throw', 'Claw', 'Slam', 'Roar']) { await press(a, 'Actions'); await pause(600); }
    await press('None', 'Opponent');
    for (const h of ['Front', 'Left']) { await press(h, 'Push from'); await pause(300); }
    for (const s of ['Belly', 'Blast']) { await press(s, 'Shots and falls'); await pause(700); }
    await press('Heal'); await pause(500);
    for (const c of ['Left arm', 'Right arm', 'Right shin', 'Head']) { await press(c, 'Cut off'); await pause(350); }
    await pause(400);
    notes.push({ round, figure: w, second: Math.round((Date.now() - from) / 1000), ...await page.evaluate(() => { const m = (window as any).lab.stage.renderer.info.memory; return { geometries: m.geometries, uniformBuffers: m.uniformBuffers, MB: +(m.total / 1e6).toFixed(1), textures: m.textures }; }) });
    // Every second time the wounded figure is left as it lies, with Pain on its face.
    if (round % 2) { await press('Heal'); await pause(500); await press('Pain', 'Face'); await pause(300); }
  }
  notes.push({ rounds: round, seconds: Math.round((Date.now() - from) / 1000) });
  await measure('end');
} catch (e) { errors.push('STOPPED ' + String(e).slice(0, 400)); } finally { await b.close(); server.close(); }
writeFileSync(`${dir}/${backend}.json`, JSON.stringify({ build: root, notes, errors }, null, 1));
for (const n of notes) console.log(JSON.stringify(n));
console.log(errors.length ? 'MESSAGES ' + [...new Set(errors)].join('\n') : 'no messages');
