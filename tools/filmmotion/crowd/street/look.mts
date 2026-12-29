// Chosen figures in the street of the live game, near the player, in one command: builds the street with them, opens a moment of a level and photographs it. For QA.
//   GPU=short GPU_NAME="street, my job" node --import tsx tools/filmmotion/crowd/street/look.mts nadia,sam,brute OUT_FOLDER [zoom=0.6,1] [body=light|full] [moment=L7-1] [keep] [serve]
// `table` instead of names: everybody by src/render/characters/film/figureTable.json. body: all in their light or their full shape, else by their size in the picture.
// FIGURES=FOLDER: takes figures first from there, for a trial build that is not in mi-pixar/figures yet.
// keep: the street that was built last time for OUT_FOLDER. serve: no pictures, it prints the address and stays until stopped (add &body=.. there).
// The pictures: ZOOM.png the whole screen, ZOOM-NAME.png each figure asked for, cut out. ZOOM.json says who stands where and what the page complained of.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pixar } from '../../../filmlab/root';
import { browser } from '../../../filmlab/serve';
import { heightOf, resize, scaleOf, thingFile } from './size';

const [cast, to, ...more] = process.argv.slice(2), set = (k: string, d: string) => more.find(a => a.startsWith(k + '='))?.slice(k.length + 1) ?? d;
if (!cast || !to) throw new Error('look.mts NAME,NAME.. OUT_FOLDER');
const out = resolve(to), built = out + '/street', live = pixar + '/crowd/live', body = set('body', ''), moment = `${pixar}/crowd/${set('moment', 'L7-1')}`;
mkdirSync(out, { recursive: true });
if (!more.includes('keep')) execFileSync('npx', ['vite', 'build', '--config', 'tools/filmmotion/crowd/street/config.ts', '--configLoader', 'runner', '--logLevel', 'warn'], { stdio: 'inherit', env: { ...process.env, VITE_QA_HOOKS: '1', NODE_ENV: 'production', CAST: cast, OUT_DIR: built } });

const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const plain = (file: string) => { const data = readFileSync(file); return data[0] === 0x1f ? gunzipSync(data) : data; };
const folder = process.env.FIGURES ?? pixar + '/figures', full = (who: string) => [folder, pixar + '/figures'].map(f => `${f}/${who}/${who}.glb`).find(existsSync) ?? '';
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url!.split('?')[0]), [, kind, name] = path.match(/^\/(film|light)\/(.+)$/) ?? [], who = name?.replace(/(\.lod2)?\.glb$/, '');
  const thing = kind && thingFile(name), at = thing ? thing : kind === 'light' ? full(who).replace('.glb', name.endsWith('.lod2.glb') ? '.lod2.glb' : '.lod1.glb') : kind ? (existsSync(full(who)) ? full(who) : `${pixar}/shared/${name}`) : built + (path === '/' ? '/index.html' : path), file = existsSync(at) ? at : live + path;
  res.setHeader('content-type', types[extname(path) || '.html'] ?? 'application/octet-stream');
  if (!existsSync(file)) return void res.writeHead(404).end();
  if (!path.endsWith('.glb')) return void res.end(readFileSync(file));
  const k = kind && existsSync(full(who)) ? scaleOf(who, plain(full(who))) : 1;
  res.end(k === 1 ? plain(file) : resize(plain(file), k, heightOf(who)?.broad));
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const address = `http://127.0.0.1:${(server.address() as { port: number }).port}/?test=1&renderer=webgpu&quality=high&audio=muted&dpr=1${body && `&body=${body}`}`;
if (more.includes('serve')) {
  console.log(address);
  await new Promise(() => {});
}
const { level, seed } = JSON.parse(readFileSync(moment + '.json', 'utf8')) as { level: string; seed: number }, resume = JSON.parse(readFileSync(moment + '.resume.json', 'utf8')) as object;
const b = await browser();
try {
  const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage(), said = new Map<string, number>(), note = (t: string) => void said.set(t.slice(0, 500), (said.get(t.slice(0, 500)) ?? 0) + 1);
  p.on('pageerror', e => note(String(e.stack ?? e)));
  p.on('console', m => { if (m.type() === 'error' || /WGSL|Invalid|validation|\[street\]/i.test(m.text())) note(m.text()); });
  await p.addInitScript('globalThis.__name = f => f');
  await p.goto(address);
  await p.waitForFunction(() => '__SS__' in window, undefined, { timeout: 120000 });
  for (const [n, zoom] of set('zoom', '0.6,1').split(',').entries()) {
    const seen = await p.evaluate(async ({ level, seed, resume, zoom, first }) => {
      const w = window as any, a = w.__SS__;
      if (first) {
        await a.ready;
        await a.loadLevel(level, { seed, progression: `${level}-default`, resume });
        a.cheats.god(true);
        const film = w.film, update = film.update.bind(film);
        film.update = (view: any, ...rest: any[]) => { w.camera = view.camera; update(view, ...rest); };
      }
      a.camera.zoom(zoom);
      await a.screenshotReady();
      a.resume();
      const from = a.tick();
      while (a.tick() - from < 90) await new Promise(requestAnimationFrame);
      a.pause?.();
      await a.screenshotReady();
      // Where its hip and its height above and below stand in the picture.
      const m = w.camera.projectionMatrix.clone().multiply(w.camera.matrixWorldInverse).elements, on = ([x, y, z]: number[]) => { const q = [0, 1, 3].map(r => m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12]); return [Math.round((q[0] / q[2] + 1) * 960), Math.round((1 - q[1] / q[2]) * 540)]; };
      return [...w.film.all].map(([id, o]: any) => { const [x, y, z] = o.d.figure.skin.hip, h = o.d.model.height; return { id, who: o.who as string, state: o.state, out: o.out as boolean, size: o.d.size as number, hip: on([x, y, z]), head: on([x, y + h * 0.55, z]) }; });
    }, { level, seed, resume, zoom: Number(zoom), first: !n });
    await p.screenshot({ path: `${out}/${zoom}.png` });
    writeFileSync(`${out}/${zoom}.json`, JSON.stringify({ level, zoom, seen, said: Object.fromEntries(said) }, null, 1));
    if (cast !== 'table') for (const who of cast.split(',')) {
      // Who stands before who lies dead, then the one with the fewest others in front of it.
      const tall = (o: (typeof seen)[number]) => Math.hypot(o.head[0] - o.hip[0], o.head[1] - o.hip[1]), before = (o: (typeof seen)[number]) => seen.filter(q => q !== o && !q.out && q.hip[1] > o.hip[1] - 5 && Math.abs(q.hip[0] - o.hip[0]) < 0.9 * tall(o) && q.hip[1] - o.hip[1] < 2.2 * tall(o)).length;
      const near = seen.filter(o => o.who === who && !o.out && o.hip[0] > 60 && o.hip[0] < 1860 && o.hip[1] > 60 && o.hip[1] < 1020).sort((x, y) => Number(/corpse|dead/.test(String(x.state))) - Number(/corpse|dead/.test(String(y.state))) || before(x) - before(y))[0];
      if (!near) { console.log(zoom, who, 'is not in the picture'); continue; }
      const half = Math.max(60, Math.round(Math.hypot(near.head[0] - near.hip[0], near.head[1] - near.hip[1]) * 1.25)), x = Math.min(1920 - 2 * half, Math.max(0, near.hip[0] - half)), y = Math.min(1080 - 2 * half, Math.max(0, near.hip[1] - half));
      await p.screenshot({ path: `${out}/${zoom}-${who}.png`, clip: { x, y, width: Math.min(1920, 2 * half), height: Math.min(1080, 2 * half) } });
    }
    console.log(zoom, seen.length, 'figures;', Object.entries(seen.filter(o => !o.out).reduce((c, o) => ((c[o.who] = (c[o.who] ?? 0) + 1), c), {} as Record<string, number>)).map(([k, v]) => `${k} ${v}`).join(', '));
  }
  for (const [t, c] of said) console.log(c, 'x', t);
} finally {
  await b.close();
  server.close();
}
