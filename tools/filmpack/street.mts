// The film street with whole bodies on the graphics card only for those near (near.ts), against the same street with all of them:
// what lies on the card, the longest pictures while the camera goes close, and pictures of the same moment.
//   GPU=short node --import tsx tools/filmpack/street.mts OUT STREET LIVE MOMENT.json [near=0,10] [gl]
// STREET: a build of crowd/street/config.ts, LIVE: the live build beside it, MOMENT: from census.ts, with its `resume`.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { heights, resize, scaleOf } from '../filmmotion/crowd/street/size';
import { browser } from '../filmlab/serve';
import { pixar } from '../filmlab/root';

const [out, street, live, momentFile, ...more] = process.argv.slice(2), set = (k: string) => more.find(a => a.startsWith(k + '='))?.slice(k.length + 1), figures = join(pixar, 'figures');
mkdirSync(join(out, 'models'), { recursive: true });
mkdirSync(join(out, 'sized'), { recursive: true });
const plain = (f: string) => { const d = readFileSync(f); return d[0] === 0x1f ? gunzipSync(d) : d; };
// In the size of the street first, then packed.
const todo: string[] = [];
for (const who of ['heroine', ...Object.keys(heights)]) for (const v of ['', '.lod1', '.lod2']) {
  const from = join(figures, who, `${who}${v}.glb`), to = join(out, 'sized', `${who}${v}.glb`);
  if (!existsSync(from) || existsSync(join(out, 'models', `${who}${v}.glb`))) continue;
  const k = scaleOf(who, plain(join(figures, who, `${who}.glb`)));
  writeFileSync(to, k === 1 ? plain(from) : resize(plain(from), k, heights[who]?.broad));
  todo.push(to);
}
if (todo.length) console.log(execFileSync('node', ['--import', 'tsx', 'tools/filmpack/pack.ts', join(out, 'models'), ...todo], { encoding: 'utf8' }).trim().split('\n').length, 'files packed');
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url!.split('?')[0]), name = path.split('/').slice(-1)[0];
  const at = path.startsWith('/film/') ? join(name.endsWith('.webp') ? join(pixar, 'shared') : join(out, 'models'), name) : path.startsWith('/light/') ? join(out, 'models', name.includes('.lod2') ? name : name.replace('.glb', '.lod1.glb')) : join(street, path === '/' ? 'index.html' : path), file = existsSync(at) ? at : join(live, path);
  for (const [h, v] of [['cross-origin-opener-policy', 'same-origin'], ['cross-origin-embedder-policy', 'require-corp']]) res.setHeader(h, v);
  res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
  if (!existsSync(file) || !extname(file)) return void res.writeHead(404).end();
  res.end(path.endsWith('.glb') ? plain(file) : readFileSync(file));
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`, moment = JSON.parse(readFileSync(momentFile, 'utf8')) as { level: string; seed: number }, resume = JSON.parse(readFileSync(momentFile.replace('.json', '.resume.json'), 'utf8')) as object;
/** Counts what is made and given back on the card, pictures and shapes. Runs before the page. */
const count = () => {
  const G = globalThis as unknown as Record<string, unknown> & { onCard: { pictures: number; shapes: number; most: number } }, card = (G.onCard = { pictures: 0, shapes: 0, most: 0 }), sizes = new WeakMap<object, [number, 'pictures' | 'shapes']>();
  const note = (o: object, n: number, k: 'pictures' | 'shapes') => { sizes.set(o, [n, k]); card[k] += n; card.most = Math.max(card.most, card.pictures + card.shapes); };
  const gone = (o: object) => { const s = sizes.get(o); if (s) card[s[1]] -= s[0]; sizes.delete(o); };
  const D = (G.GPUDevice as { prototype: Record<string, (d: object) => object> } | undefined)?.prototype;
  if (!D) return;
  const { createTexture, createBuffer } = D;
  D.createTexture = function (d) {
    const t = createTexture.call(this, d) as unknown as { width: number; height: number; depthOrArrayLayers: number; mipLevelCount: number; format: string; sampleCount: number }, f = t.format;
    const bits = /bc1|etc2-rgb8/.test(f) ? 4 : /bc|astc|etc2/.test(f) ? 8 : /32float/.test(f) ? 32 * (/rgba/.test(f) ? 4 : /rg/.test(f) ? 2 : 1) : /16float/.test(f) ? 16 * (/rgba/.test(f) ? 4 : /rg/.test(f) ? 2 : 1) : /^r8/.test(f) ? 8 : /^rg8/.test(f) ? 16 : 32;
    let n = 0;
    for (let l = 0; l < t.mipLevelCount; l++) n += Math.max(1, t.width >> l) * Math.max(1, t.height >> l) * t.depthOrArrayLayers;
    note(t, (n * bits * t.sampleCount) / 8, 'pictures');
    return t;
  };
  D.createBuffer = function (d) { const b = createBuffer.call(this, d); note(b, (d as { size: number }).size, 'shapes'); return b; };
  // Everything that is made, by its name: a shader made during play is what one waits for.
  const made = ((G as unknown as { made: Record<string, number> }).made = {});
  for (const k of Object.getOwnPropertyNames(D).filter(k => k.startsWith('create'))) {
    const was = D[k];
    D[k] = function (d) { (made as Record<string, number>)[k] = ((made as Record<string, number>)[k] ?? 0) + 1; return was.call(this, d); };
  }
  for (const c of ['GPUTexture', 'GPUBuffer']) {
    const P = (G[c] as { prototype: { destroy(): void } }).prototype, { destroy } = P;
    P.destroy = function () { gone(this); destroy.call(this); };
  }
};
type Page = Window & { made: Record<string, number>; onCard: Record<string, number>; __SS__: { ready: Promise<void>; loadLevel(l: string, o: object): Promise<void>; cheats: { god(on: boolean): void }; camera: { zoom(z: number): void }; screenshotReady(): Promise<void>; resume(): void; pause?(): void; tick(): number }; film: { near?: { here: string[]; came: string; most: number }; all: Map<number, { who: string; d: { full: boolean; asked: number } }> } };
const b = await browser(['--disable-frame-rate-limit', '--disable-gpu-vsync']);
try {
  for (const near of (set('near') ?? '0,10').split(',')) {
    const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: Number(set('dpr') ?? 1) })).newPage(), errors = new Map<string, number>();
    const wrong = (t: string) => errors.set(t.slice(0, 400), (errors.get(t.slice(0, 400)) ?? 0) + 1);
    page.on('pageerror', e => wrong(String(e.stack ?? e)));
    page.on('console', m => { if (m.type() === 'error' || /WGSL|Invalid|validation|not packed/i.test(m.text())) wrong(m.text()); });
    await page.addInitScript('globalThis.__name = f => f');
    await page.addInitScript(count);
    await page.goto(`${origin}/?test=1&renderer=${more.includes('gl') ? 'webgl' : 'webgpu'}&quality=high&audio=muted&dpr=${set('dpr') ?? 1}&near=${near}`);
    await page.waitForFunction(() => '__SS__' in window, undefined, { timeout: 120000 });
    const load = () => page.evaluate(async ({ level, seed, resume }) => {
      const a = (window as unknown as Page).__SS__;
      await a.ready;
      await a.loadLevel(level, { seed, progression: level === 'L1' ? undefined : `${level}-default`, resume });
      a.cheats.god(true);
      a.camera.zoom(1.5);
      await a.screenshotReady();
    }, { ...moment, resume });
    await load();
    if (more.includes('levels')) {
      for (const level of ['L2', moment.level, 'L2', moment.level]) {
        await page.evaluate(async ({ level, seed, resume }) => { const a = (window as unknown as Page).__SS__; await a.loadLevel(level, { seed, progression: `${level}-default`, resume }); a.cheats.god(true); await a.screenshotReady(); }, { ...moment, level, resume: level === moment.level ? resume : undefined });
        await page.waitForTimeout(1500);
        console.log(level, JSON.stringify(await page.evaluate(() => (window as unknown as Page).onCard)), errors.size, 'kinds of errors');
        await page.screenshot({ path: join(out, `level-${level}.png`) });
      }
    }
    // What each corner of each shape gets as its face, as one number for a shape: the same in two builds if the faces are the same.
    if (set('faces')) {
      const all = await page.evaluate(() => {
        type A = { count: number; getX(i: number): number };
        type G = { attributes: Record<string, A | undefined> };
        const { crowd, stocks } = (window as unknown as { film: { crowd: { bends: Uint16Array; corners: number; batches: Record<string, Map<unknown, { geometry: G }>> }; stocks: Map<string, { model: { meshes: { name: string; geometry: G }[] } }> } }).film, size = 17 * 8, out: string[] = [];
        const sum = (g: G) => {
          const a = g.attributes._shape;
          let h = 2166136261, on = 0, beyond = 0;
          if (a) for (let i = 0; i < a.count; i++) {
            const v = a.getX(i);
            h = Math.imul(h ^ (v < 0 ? 1 : 2), 16777619);
            if (v < 0) continue;
            on++;
            if (v >= crowd.corners) beyond++;
            for (let k = v * size; k < (v + 1) * size; k++) h = Math.imul(h ^ crowd.bends[k], 16777619);
          }
          return `${a?.count ?? 0} ${on} ${beyond} ${h >>> 0}`;
        };
        for (const [who, { model }] of stocks) model.meshes.forEach((m, i) => out.push(`${who} ${i} ${m.name} ${sum(m.geometry)}`));
        for (const [way, all] of Object.entries(crowd.batches)) for (const { geometry } of all.values()) if (geometry.attributes._shape) out.push(`batch ${way} ${sum(geometry)}`);
        return { rows: crowd.corners, room: crowd.bends.byteLength, out: out.sort() };
      });
      writeFileSync(join(out, `faces-${set('faces')}.txt`), all.out.join('\n') + '\n');
      console.log(set('faces'), all.rows, 'rows,', (all.room / 1e6).toFixed(1), 'MB,', all.out.length, 'shapes');
    }
    // One moment, standing still: the whole bodies, and what is seen until they are there. Needs near=.
    if (more.includes('held')) {
      await page.evaluate(async () => { const a = (window as unknown as Page & { __SS__: { step(n: number): Promise<void> } }).__SS__; a.pause?.(); a.camera.zoom(0.5); for (let k = 0; k < 60; k++) await a.step(1); });
      for (const [i, most] of [30, 0, 30].entries()) {
        const here = await page.evaluate(async most => {
          const w = window as unknown as Page;
          w.film.near!.most = most;
          for (let k = 0; k < 90; k++) await new Promise(requestAnimationFrame);
          await w.__SS__.screenshotReady();
          return w.film.near!.here;
        }, most);
        console.log(most, 'places:', here.join(' ') || 'nobody');
        await page.screenshot({ path: join(out, `held-${i}.png`) });
      }
      for (const [t, n] of errors) console.log(n, 'x', t);
      await page.context().close();
      continue;
    }
    // One moment, standing still, drawn with two layouts of the shapes, and the first once more to see what changes by itself. Needs a build with `slim`.
    if (more.includes('slim')) {
      await page.evaluate(async () => { const a = (window as unknown as Page & { __SS__: { step(n: number): Promise<void> } }).__SS__; a.pause?.(); a.camera.zoom(0.5); for (let k = 0; k < 60; k++) await a.step(1); });
      for (const [i, [slim, zoom, only]] of ([[false, 0.5, 0], [true, 0.5, 0], [false, 0.5, 0], [false, 1.5, 0], [true, 1.5, 0], [false, 0.5, 1], [true, 0.5, 1]] as const).entries()) {
        const card = await page.evaluate(async ({ slim, zoom, only }) => {
          const w = window as unknown as Page & { film: { crowd: { slim: boolean; batches: Record<string, Map<unknown, { geometry: { dispose(): void }; mesh: { removeFromParent(): void } }>> } } }, { crowd } = w.film;
          crowd.slim = slim;
          w.__SS__.camera.zoom(zoom);
          // The heroine alone, with nobody in front of her.
          const c = crowd as unknown as { add(m: { geometry: unknown }, ...rest: unknown[]): void }, hers = new Set((w.film as unknown as { stocks: Map<string, { model: { meshes: { geometry: unknown }[] } }> }).stocks.get('heroine')!.model.meshes.map(m => m.geometry));
          if (only && !Object.hasOwn(c, 'add')) { const { add } = c; c.add = function (m, ...rest) { if (hers.has(m.geometry)) add.call(this, m, ...rest); }; }
          for (const b of crowd.batches.film.values()) b.mesh.removeFromParent();
          crowd.batches.film.clear();
          await w.__SS__.screenshotReady();
          for (let k = 0; k < 20; k++) await new Promise(requestAnimationFrame);
          return { drawn: crowd.batches.film.size, ...w.onCard };
        }, { slim, zoom, only });
        console.log(slim ? 'packed' : 'floats', zoom, only ? 'heroine alone' : 'all', JSON.stringify(card));
        await page.screenshot({ path: join(out, `slim-${set('name') ?? ''}${i}.png`) });
      }
      for (const [t, n] of errors) console.log(n, 'x', t);
      await page.context().close();
      continue;
    }
    // The same ticks each time, for comparing two builds picture by picture.
    if (set('still')) {
      await page.evaluate(() => { const a = (window as unknown as Page).__SS__; a.pause?.(); a.camera.zoom(0.5); });
      for (const [i, n] of set('still')!.split(',').map(Number).entries()) {
        await page.evaluate(async n => { const a = (window as unknown as Page & { __SS__: { step(n: number): Promise<void> } }).__SS__; for (let k = 0; k < n; k += 2) await a.step(2); await a.screenshotReady(); }, n);
        await page.screenshot({ path: join(out, `still-${set('name') ?? near}-${i}.png`) });
      }
      for (const [t, n] of errors) console.log(n, 'x', t);
      await page.context().close();
      continue;
    }
    const pick = async (name: string) => { await page.screenshot({ path: join(out, `${name}-near${near}.png`) }); };
    // Runs so many seconds; at `go` the camera is asked to go to `to`. Rows: time of a picture, who came in it, who is large but only light.
    const run = (seconds: number, to?: number) => page.evaluate(async ({ seconds, to }) => {
      const w = window as unknown as Page, rows: { ms: number; came: string; light: number; made: Record<string, number> }[] = [], card = () => Object.fromEntries(Object.entries(w.onCard).map(([k, n]) => [k, +(n / 1e6).toFixed(1)])), before = card();
      w.__SS__.resume();
      const from = performance.now();
      let last = await new Promise<number>(requestAnimationFrame), sent = false;
      while (performance.now() - from < seconds * 1000) {
        if (to && !sent && performance.now() - from > 1000) { sent = true; w.__SS__.camera.zoom(to); }
        const now = await new Promise<number>(requestAnimationFrame), all = [...w.film.all.values()];
        rows.push({ ms: now - last, came: w.film.near?.came ?? '', light: all.filter(o => !o.d.full && o.d.asked > 300).length, made: w.made });
        w.made = Object.assign(w.made, {});
        rows[rows.length - 1].made = { ...w.made };
        for (const k of Object.keys(w.made)) delete w.made[k];
        last = now;
      }
      w.__SS__.pause?.();
      const ms = rows.map(r => r.ms).sort((x, y) => x - y), at = (f: number) => +ms[Math.min(ms.length - 1, Math.floor(ms.length * f))].toFixed(1), came = rows.filter(r => r.came), max = (l: typeof rows) => +Math.max(0, ...l.map(r => r.ms)).toFixed(1);
      const kinds = new Set([...w.film.all.values()].filter(o => o.d.asked > 300).map(o => o.who));
      return { pictures: rows.length, middle: at(0.5), p95: at(0.95), longest: max(rows), came: came.length, longestWithOneComing: max(came), middleWithOneComing: +(came.map(r => r.ms).sort((x, y) => x - y)[came.length >> 1] ?? 0).toFixed(1), coming: came.map(r => [r.came, +r.ms.toFixed(1), JSON.stringify(r.made)].join(' ')), picturesLargeButLight: rows.filter(r => r.light).length, kindsLarge: kinds.size, here: w.film.near?.here.length, before, after: card() };
    }, { seconds, to });
    const rows: Record<string, unknown> = { 'zoom 1.5': await run(3) };
    await pick('far');
    // What the shapes of the figures are made of, worked out from their lists of numbers.
    if (more.includes('shapes')) console.log(JSON.stringify(await page.evaluate(() => {
      type A = { array?: ArrayBufferView; data?: { array: ArrayBufferView }; itemSize: number };
      type G = { attributes: Record<string, A>; index: { array: ArrayBufferView } };
      const film = (window as unknown as { film: { crowd: { batches: Record<string, Map<unknown, { geometry: G; mesh: { name: string } }>>; bends: Uint16Array; corners: number; bones: { value: { image: { data: ArrayBufferView } } } }; stocks: Map<string, { model: { meshes: { geometry: G; name: string }[] } }> } }).film, seen = new Set<unknown>(), out: Record<string, unknown> = {};
      for (const [way, all] of Object.entries(film.crowd.batches)) {
        let corners = 0, index = 0;
        for (const { geometry: g } of all.values()) {
          for (const a of Object.values(g.attributes)) { const x = a.data?.array ?? a.array!; if (!seen.has(x)) { seen.add(x); corners += x.byteLength; } }
          if (!seen.has(g.index.array)) { seen.add(g.index.array); index += g.index.array.byteLength; }
        }
        out[way] = { shapes: all.size, corners: +(corners / 1e6).toFixed(1), index: +(index / 1e6).toFixed(1) };
      }
      out.faces = { room: +(film.crowd.bends.byteLength / 1e6).toFixed(1), corners: film.crowd.corners, each: film.crowd.bends.byteLength / film.crowd.corners };
      const rows = new Set<number>();
      for (const [way, all] of Object.entries(film.crowd.batches)) if (way !== 'shade') for (const { geometry: g } of all.values()) {
        const a = (g.attributes as unknown as Record<string, { count: number; getX(i: number): number } | undefined>)._shape;
        if (a) for (let i = 0; i < a.count; i++) if (a.getX(i) >= 0) rows.add(a.getX(i));
      }
      Object.assign(out.faces as object, { inUse: rows.size });
      out.bones = +(film.crowd.bones.value.image.data.byteLength / 1e6).toFixed(1);
      for (const [who, { model }] of film.stocks) out[who] = model.meshes.map(m => { const c = m.geometry.attributes.position; return `${m.name} ${(m.geometry as unknown as { attributes: { position: { count: number } } }).attributes.position.count} corners ${Object.entries(m.geometry.attributes).map(([k, a]) => k + a.itemSize).join(' ')} ${c.itemSize ? '' : ''}`; });
      return out;
    }), null, 1));
    rows['1.5 to 0.5 at once'] = await run(4, 0.5);
    await pick('close');
    // Close and back, again and again; in every second trip all are sent away in between, in the others they stay.
    const trips = await page.evaluate(async trips => {
      const w = window as unknown as Page, next = () => new Promise<number>(requestAnimationFrame), all: { away: boolean; came: boolean; ms: number }[] = [];
      w.__SS__.resume();
      for (let i = 0; i < trips; i++) {
        const { near } = w.film, most = near?.most ?? 0;
        w.__SS__.camera.zoom(1.5);
        for (let k = 0; k < 30; k++) await next();
        const away = !!near && i % 2 === 0;
        if (away) near.most = 0;
        for (let k = 0; k < 30; k++) await next();
        if (near) near.most = most;
        let last = await next();
        w.__SS__.camera.zoom(0.5);
        for (let k = 0; k < 25; k++) { const now = await next(); all.push({ away, came: !!near?.came, ms: now - last }); last = now; }
      }
      w.__SS__.pause?.();
      const mid = (l: number[], f = 0.5) => +([...l].sort((x, y) => x - y)[Math.floor(l.length * f)] ?? 0).toFixed(1), tell = (l: typeof all) => ({ n: l.length, middle: mid(l.map(r => r.ms)), p90: mid(l.map(r => r.ms), 0.9), longest: mid(l.map(r => r.ms), 0.9999) });
      return { cameBack: tell(all.filter(r => r.came)), tripsAway: tell(all.filter(r => r.away)), tripsStayed: tell(all.filter(r => !r.away)) };
    }, Number(set('trips') ?? 8));
    rows['close and back, ms'] = trips;
    console.log(`\nnear=${near}`);
    for (const [k, r] of Object.entries(rows)) console.log(k, JSON.stringify(r));
    for (const [t, n] of errors) console.log(n, 'x', t);
    await page.context().close();
  }
} finally {
  await b.close();
  server.close();
}
