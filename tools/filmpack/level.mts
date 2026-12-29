// The real game with film figures (?film), against itself without them: a plain build of the game, no module swapped.
//   GPU=short node --import tsx tools/filmpack/level.mts BUILD MODELS OUT LEVEL SECONDS [who=heroine,resident-a,resident-a-infected] [plain] [film] [gl] [strip] [play=SECONDS] [frames=SECONDS]
// BUILD: `vite build` with VITE_QA_HOOKS=1; MODELS: packed figures in the size of the street (sized.mts makes them). Everything not in BUILD (public/) comes from [live=FOLDER].
// `from=FILE`: starts at a moment saved by the simulation (saveResume). `after=LEVEL`: another level is loaded before it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { loadavg } from 'node:os';
import { extname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { browser } from '../filmlab/serve';
import { pixar } from '../filmlab/root';
import { thingFile } from '../filmmotion/crowd/street/size';
import { find } from '../filmmotion/recipes';
import { her } from './her';

const [build, models, out, level, seconds, ...more] = process.argv.slice(2), set = (k: string) => more.find(a => a.startsWith(k + '='))?.slice(k.length + 1);
const live = set('live') ?? join(pixar, 'crowd/live'), whos = (set('who') ?? 'heroine,resident-a,resident-a-infected').split(',');
mkdirSync(out, { recursive: true });
/** Whether it is ill, by its recipe, or by the one that is taken from. */
const sick = (who: string): boolean => { const r = JSON.parse(readFileSync(`tools/filmfig/figures/${who}.json`, 'utf8')); return !!(r.infected ?? (r.from && sick(r.from))); };
const cast = JSON.stringify(Object.fromEntries(whos.map(w => [w, { motion: w === 'heroine' && her ? { ...find(w).motion, weapons: her.weapons } : find(w).motion, ill: sick(w), light: w !== 'heroine' }])));
const plain = (f: string) => { const d = readFileSync(f); return d[0] === 0x1f ? gunzipSync(d) : d; };
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const asked: string[] = [];
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url!.split('?')[0]), name = path.split('/').at(-1)!.replace(/^heroine(?=\.)/, her?.file ?? 'heroine');
  asked.push(path);
  for (const [h, v] of [['cross-origin-opener-policy', 'same-origin'], ['cross-origin-embedder-policy', 'require-corp']]) res.setHeader(h, v);
  if (path === '/film/cast.json') return void res.setHeader('content-type', types['.json']).end(cast);
  const file = path.startsWith('/film/') ? thingFile(name) ?? join(name.endsWith('.webp') ? join(pixar, 'shared') : models, name)
    : path.startsWith('/light/') ? join(models, name.includes('.lod2') ? name : name.replace('.glb', '.lod1.glb'))
    : [join(build, path === '/' ? 'index.html' : path), join(live, path)].find(f => existsSync(f)) ?? '';
  res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
  if (!existsSync(file) || !extname(file)) return void res.writeHead(404).end();
  res.end(path.endsWith('.glb') ? plain(file) : readFileSync(file));
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const from = set('from') ? (JSON.parse(readFileSync(set('from')!, 'utf8')) as unknown) : undefined;
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
type Entity = { id: number; transform: { x: number; z: number }; health: { current: number }; hidden?: boolean };
type Page = Window & { film?: { all: Map<number, { who: string; down: boolean; laid: number; d: { figure: { mode: string; skin: { hip: number[] }; body: { asleep: boolean } } } }>; tell?(): unknown }; __SS__: { ready: Promise<void>; loadLevel(l: string, o: object): Promise<void>; cheats: { god(on: boolean): void }; camera: { zoom(z: number): void }; input: { project(p: { x: number; z: number }): { x: number; y: number } }; pause(): void; resume(): void; step(n: number): Promise<void>; screenshotReady(): Promise<void>; world?: { entities: { iterate(): Iterable<Entity>; get(id: number): Entity | undefined }; tick: number }; tick(): number; getState(): unknown } };
const b = await browser(['--disable-frame-rate-limit', '--disable-gpu-vsync']);
try {
  for (const how of ['plain', 'film'].filter(h => more.includes(h) || !(more.includes('plain') || more.includes('film')))) {
    const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(), errors = new Map<string, number>();
    const wrong = (t: string) => errors.set(t.slice(0, 500), (errors.get(t.slice(0, 500)) ?? 0) + 1);
    page.on('pageerror', e => wrong(String(e.stack ?? e)));
    page.on('console', m => { if (m.type() === 'error' || /WGSL|Invalid|validation|not packed|\[film\]/i.test(m.text())) wrong(m.text()); });
    await page.addInitScript('globalThis.__name = f => f');
    asked.length = 0;
    await page.goto(`${origin}/?test=1&renderer=${more.includes('gl') ? 'webgl' : 'webgpu'}&quality=high&audio=muted&dpr=1${how === 'film' ? '&film' : ''}`);
    await page.waitForFunction(() => !!(window as unknown as Page).__SS__, undefined, { timeout: 120_000 });
    await page.evaluate(async ([l, r, z, first]) => { const s = (window as unknown as Page).__SS__; await s.ready; if (first) await s.loadLevel(first, { seed: 1 }); await s.loadLevel(l, { seed: 1, progression: `${l}-default`, ...(r ? { resume: r } : {}) }); s.cheats.god(true); s.camera.zoom(z); s.pause(); }, [level, from, Number(set('zoom') ?? 1.5), set('after')] as const);
    const tag = `${set('name') ?? ''}${level}-${how}${more.includes('gl') ? '-gl' : ''}`;
    // Tick by tick with a picture each: that is how the film's bodies are moved in play.
    const go = (n: number) => page.evaluate(async n => { for (let k = 0; k < n; k++) await (window as unknown as Page).__SS__.step(1); await (window as unknown as Page).__SS__.screenshotReady(); }, n);
    await go(Math.round(Number(seconds) * 60));
    await page.waitForTimeout(500);
    writeFileSync(join(out, tag + '.png'), await page.screenshot());
    const state = await page.evaluate(() => { const s = (window as unknown as Page).__SS__; let h = 2166136261; for (const c of JSON.stringify({ ...(s.getState() as object), render: 0, perf: 0 })) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return `${s.tick()} ${(h >>> 0).toString(16)}`; });
    if (set('states')) writeFileSync(join(set('states')!, tag + (more.includes('twice') ? '-again' : '') + '.json'), await page.evaluate(() => JSON.stringify((window as unknown as Page).__SS__.getState())));
    // A strip of a fight: eight pictures, a sixth of a second apart, around the middle.
    if (more.includes('strip')) for (let k = 0; k < 8; k++) {
      writeFileSync(join(out, `${tag}-strip${k}.png`), await page.screenshot({ clip: { x: 640, y: 250, width: 640, height: 540 } }));
      await go(10);
    }
    const shown = await page.evaluate(() => { const f = (window as unknown as Page).film; return f ? [...f.all].map(([id, o]) => `${id} ${o.who}${o.down ? ' down' : ''} at ${[...o.d.figure.skin.hip].slice(0, 3).map(x => x.toFixed(2)).join()} ${JSON.stringify((window as unknown as Page).__SS__.input.project({ x: o.d.figure.skin.hip[0], z: o.d.figure.skin.hip[2] }))} ${o.d.figure.mode}${o.d.figure.body.asleep ? ' asleep' : ''}${o.laid ? ' being laid' : ''}`) : null; });
    // Real time with real clicks: she strikes at whoever is nearest. A picture every few seconds, and everything that takes long.
    const played: string[] = [];
    if (set('play')) {
      await page.evaluate(() => {
        const w = window as unknown as Page & { long: number[] };
        w.long = [];
        w.__SS__.resume();
        let last = performance.now();
        const next = (n: number) => { w.long.push(n - last); last = n; requestAnimationFrame(next); };
        requestAnimationFrame(next);
      });
      for (let k = 0, end = Date.now() + Number(set('play')) * 1000; Date.now() < end; k++) {
        const at = await page.evaluate(() => {
          const s = (window as unknown as Page).__SS__, all = (s.getState() as { entities: (Entity & { infected?: object })[] }).entities, me = all.find(e => e.id === 1)!.transform;
          const far = (e: Entity) => Math.hypot(e.transform.x - me.x, e.transform.z - me.z), [near] = all.filter(e => e.infected && e.health.current > 0 && !e.hidden).sort((a, b) => far(a) - far(b));
          return near && far(near) < 9 ? s.input.project({ x: near.transform.x, z: near.transform.z }) : null;
        });
        if (at) { const { x, y } = at; if (x > 0 && x < 1920 && y > 0 && y < 1080) await page.mouse.click(x, y, { delay: 60 }); }
        await page.waitForTimeout(250);
        if (k % 12 === 6) writeFileSync(join(out, `${tag}-play${Math.floor(k / 12)}.png`), await page.screenshot());
      }
      played.push(await page.evaluate(() => { const l = (window as unknown as { long: number[] }).long.slice(5), s = [...l].sort((a, b) => b - a); return `${l.length} pictures, middle ${s[s.length >> 1].toFixed(1)}, slowest twentieth ${s[Math.floor(s.length / 20)].toFixed(1)}, longest ${s.slice(0, 6).map(x => x.toFixed(0)).join(' ')} ms`; }));
    }
    const frames = Number(set('frames') ?? 0), time = !frames ? undefined : await page.evaluate(async s => {
      (window as unknown as Page).__SS__.resume();
      const t: number[] = [], end = performance.now() + s * 1000;
      for (let last = performance.now(); last < end;) { const n = await new Promise<number>(r => requestAnimationFrame(r)); t.push(n - last); last = n; }
      t.sort((a, c) => a - c);
      return { middle: +t[t.length >> 1].toFixed(1), slow: +t[Math.floor(t.length * 0.95)].toFixed(1), pictures: t.length };
    }, frames);
    console.log(JSON.stringify({ tag, state, shown, played, time, load: loadavg()[0].toFixed(0), film: asked.filter(p => /^\/(film|light)\/|filmFigures|given|moves\.worker/.test(p)), asked: asked.length, errors: [...errors] }));
    await page.context().close();
  }
} finally {
  await b.close();
  server.close();
}
