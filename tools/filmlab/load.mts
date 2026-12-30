// Use a private, empty DIR and put the served film and light directories beside its index.html.
// SIM_SLOTS=4 NODE_ENV=production BRANCH=qa VITE_QA_HOOKS=1 sh tools/sim-lock.sh node --import tsx tools/filmlab/load.mts --build DIR
// SIM_SLOTS=4 GPU=short GPU_NAME=load1 sh tools/sim-lock.sh node --import tsx tools/filmlab/load.mts DIR L2
// VISITS=1 for cold pairs only, REPEAT=L2,L4 for selected repeats, PLAY=L2 to walk for a minute on the first film visit.
// TRACE=path.json captures Chrome GPU, worker and page intervals during PLAY. Use one level per trace.
// PLAIN=1 watches the plain side instead. SHOTS=DIR saves two film frames. OPEN_ONLY=1 omits screenshot readiness.
// FILM_ONLY=L1,L3 uses prior plain measurements. MODELS supplies the cast except for levels listed in LOCAL_CAST.
// Each side gets a separate cache. ThreadTime is the renderer main thread in ms, excluding workers and the GPU.
// Wall includes screenshot readiness. Open ends at loadLevel. A phase is the union of its intervals, phases can overlap.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { playTrace } from './playTrace';
import { browser } from './serve';
import type { ProgressionPreset, SSTestApi } from '../../src/debug/testApi';

type Probe = Window & {
  __SS__: SSTestApi;
  film?: {
    chosen?: ReadonlySet<string>;
    order?: { first: string[]; later: string[]; ready: Set<string>; substitutions: unknown[] };
    all: ReadonlyMap<number, unknown>;
  };
};
const [dir, ...levels] = process.argv.slice(2);
if (!dir || !levels.length) throw Error('Expected --build DIR or DIR LEVEL ...');
if (dir === '--build') {
  const { build } = await import('vite');
  await build({
    configLoader: 'runner',
    build: { outDir: resolve(levels[0]), emptyOutDir: false },
    plugins: [
      {
        name: 'opening-timers',
        enforce: 'pre',
        transform(code, id) {
          // Only the measurement build gets these timers. Intervals can overlap.
          const span = (label: string, start: string, end: string) => {
            const at = code.indexOf(start),
              last = code.indexOf(end, at);
            if (at < 0 || last < 0) throw Error(id + ' missing timer anchor ' + label);
            const key = 't_' + label.replace('-', '_'),
              until = last + end.length;
            code =
              code.slice(0, at) +
              'const ' +
              key +
              '=performance.now(); ' +
              code.slice(at, until) +
              ';performance.measure("load:' +
              label +
              '",{start:' +
              key +
              '});' +
              code.slice(until);
          };
          if (id.endsWith('/street/film.ts')) {
            span('sync-upload', 'renderer!.initTexture(texture);', 'renderer!.initTexture(texture);');
            span('sync-batch', 'const { mesh, geometry } = this.batch(m, way);', 'scene.add(copy);');
            span('sync-rise', "if (!this.beside || who === 'heroine') rehearseRise(stock.skeleton", 'stock.skeleton, holds);');
            code = code.replace(
              'else await renderer!.compileAsync(scene, eye);',
              'else { const submitted = renderer!.compileAsync(scene, eye); await submitted; }',
            );
            span('sync-compile', 'const submitted = renderer!', 'compileAsync(scene, eye);');
            span('stock', 'const stock = await Doll.stock', 'undefined : nearby, background);');
            code = code.replace(
              'const cuts = Doll.foresee(who, stock, lit, pause, background);',
              'const tCuts=performance.now(); const cuts=Doll.foresee(who,stock,lit,pause,background).then(()=>{performance.measure("load:cuts",{start:tCuts})});',
            );
            span('worker', 'await Promise.all(learnt);', 'await Promise.all(learnt);');
            span('cloud', 'prepare({ figure: { s: stock.skeleton }', 'model: stock.model });');
            span('contacts', 'const hero = this.all.get(1)?.d', 'hip[k] = old[k];');
            span('rehearse', 'if (first) this.rehearse(mid);', 'for (const d of this.extras) d.crowd(1, crowd);');
            code = code.replace('performance.measure("load:rehearse"', 'if (first) performance.measure("load:rehearse"');
            span('cast', 'this.chosen = new Set(cast);', 'this.ready = true;');
          } else if (id.endsWith('/street/cloud.ts')) {
            span('sync-cloud', 'const next = work.next();', 'const next = work.next();');
          } else if (id.endsWith('/filmlab/crowd.ts')) {
            span('sync-pack', 'const next = work.next();', 'const next = work.next();');
            span('sync-join', 'const part = parts.next();', 'const part = parts.next();');
          } else if (id.endsWith('/filmmotion/page/doll.ts')) {
            span('sync-shape', 'const shape = make();', 'const shape = make();');
            span('sync-light', 'few.push(lighten(l, m));', 'few.push(lighten(l, m));');
            span('sync-cut', 'foresee(s.model, limb', 'full?.[limb]);');
            span('sync-far', 'if (light) foresee(light, limb', 'few?.[limb], queue);');
          } else if (id.endsWith('/filmlab/figure.ts')) {
            span('mesh', 'const gltf = await loader', '.loadAsync(url);');
            span('texture', 'const own = small ? pack(model, digest) : undefined;', 'model.userData.fleck = await fleck;');
          } else if (id.endsWith('/filmpack/cache.ts')) {
            code += ';globalThis.filmCache = reuse;';
          } else if (id.endsWith('/game/SceneWarmup.ts')) {
            span('sync-hidden', 'compiling = Promise.all([', '...this.compileCaptures(batch),\n      ]);');
            span('compile', 'if (this.host.postFx) await this.host.postFx.compile(partitions);', 'this.host.postFx ? 2 : 1);');
          } else return;
          return code;
        },
      },
    ],
  });
  process.exit(0);
}
const root = resolve(dir),
  mime: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.webp': 'image/webp',
    '.wasm': 'application/wasm',
    '.png': 'image/png',
  };
let models = process.env.MODELS;
const server = createServer(async (q, r) => {
  try {
    const name = decodeURIComponent(q.url!.split('?')[0]),
      folder = models && /^\/(film|light)\//.test(name) ? resolve(models) : root,
      file = resolve(folder, name === '/' ? 'index.html' : '.' + name);
    if (!file.startsWith(folder + sep)) throw Error();
    const data = await readFile(file);
    r.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'public,max-age=3600' });
    r.end(data);
  } catch {
    r.writeHead(404);
    r.end();
  }
});
await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
let expired = false;
const b = await browser([]),
  start = Date.now(),
  timer = setTimeout(() => {
    expired = true;
    void b.close();
  }, 115000);
try {
  outer: for (const level of levels) {
    models = process.env.LOCAL_CAST?.split(',').includes(level) ? undefined : process.env.MODELS;
    const solo = process.env.FILM_ONLY?.split(',').includes(level);
    const visits = process.env.REPEAT ? (process.env.REPEAT.split(',').includes(level) ? 2 : 1) : Number(process.env.VISITS ?? 2);
    const contexts = await Promise.all([0, 1].map(() => b.newContext({ viewport: { width: 1600, height: 900 } })));
    for (let visit = 1; visit <= visits; visit++)
      for (const film of solo ? [true] : [false, true]) {
        if (Date.now() - start > Number(process.env.LAST ?? 100000)) break outer;
        const context = contexts[Number(film)];
        const page = await context.newPage(),
          cdp = await context.newCDPSession(page);
        await cdp.send('Performance.enable', { timeDomain: 'threadTicks' }).catch(() => cdp.send('Performance.enable'));
        const cpu = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
        page.on('pageerror', e => console.error('ERR', e.message));
        page.on('console', m => {
          if (/substitution|Cut preparation|not packed|\[film\]|validation error/i.test(m.text()))
            console.error('WARN', m.text().slice(0, 200));
        });
        await page.addInitScript('globalThis.__name=f=>f;performance.setResourceTimingBufferSize(8000)');

        await page.goto(base + '/?' + (film ? 'film&' : '') + 'test=1&renderer=webgpu&quality=high&audio=muted&dpr=1');
        await page.waitForFunction(() => !!(window as Probe).__SS__);
        await page.evaluate(async () => {
          await (window as Probe).__SS__.ready;
          performance.clearMeasures();
          performance.clearResourceTimings();
        });
        const a = await cpu();
        const result = await page.evaluate(
          async ({ level, capture }) => {
            const w = window as Probe,
              s = w.__SS__,
              t = performance.now();
            await s.loadLevel(level, { seed: 1, ...(level === 'L1' ? {} : { progression: (level + '-default') as ProgressionPreset }) });
            const opened = performance.now() - t;
            if (capture) await s.screenshotReady();
            s.pause();
            const wall = performance.now() - t,
              measures = performance.getEntriesByType('measure'),
              resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
            const union = (list: PerformanceEntry[]) => {
              let total = 0,
                end = 0;
              for (const m of list.slice().sort((x, y) => x.startTime - y.startTime)) {
                const until = m.startTime + m.duration;
                total += Math.max(0, until - Math.max(end, m.startTime));
                end = Math.max(end, until);
              }
              return Math.round(total);
            };
            const files = resources.filter(e => /\/(film|light)\//.test(e.name));
            const time = Object.fromEntries(
              [...new Set(measures.map(m => m.name))]
                .filter(n => /^(level:|load:|view:)/.test(n))
                .map(n => [n, union(measures.filter(e => e.name === n))]),
            );
            return {
              cache: (window as Window & { filmCache?: unknown }).filmCache,
              wall: Math.round(wall),
              open: Math.round(opened),
              startCount: w.film?.order?.first.length,
              later: w.film?.order?.later,
              count: w.film?.chosen?.size ?? 0,
              drawn: w.film?.all?.size ?? 0,
              download: union(files),
              MB: +(files.reduce((v, r) => v + r.transferSize, 0) / 1e6).toFixed(2),
              time,
            };
          },
          { level, capture: !process.env.OPEN_ONLY },
        );
        const z = await cpu(),
          ms = (key: string) => Math.round((z[key] - a[key]) * 1000);
        if (film && !result.drawn && !process.env.OPEN_ONLY) console.error('ERR no actors', level);
        const row = { level, film, visit, ...result, cpu: ms('ThreadTime'), task: ms('TaskDuration'), elapsed: Date.now() - start };
        console.log('DATA', JSON.stringify(row));
        console.table([{ level, film, visit, open: row.open, wall: row.wall, cpu: row.cpu, download: row.download, ...row.time }]);
        if (film === !process.env.PLAIN && process.env.PLAY === level && visit === 1) {
          const trace = process.env.TRACE;
          const finish = trace ? await playTrace(cdp) : undefined;
          const shots = process.env.SHOTS;
          const albums =
            shots && film
              ? [8000, 38000].map(delay =>
                  setTimeout(() => {
                    void page
                      .screenshot({ path: resolve(shots, level + '-' + delay + '.jpg'), quality: 80 })
                      .catch(e => console.error('ERR shot', e));
                  }, delay),
                )
              : [];
          const run = await page.evaluate(async () => {
            const s = (window as Probe).__SS__;
            s.cheats.god(true);
            s.resume();
            setTimeout(
              () =>
                Array.from(document.querySelectorAll('button'))
                  .find(b => /begin mission/i.test(b.textContent ?? ''))
                  ?.click(),
              1000,
            );
            Array.from(document.querySelectorAll('button'))
              .find(b => /begin mission/i.test(b.textContent ?? ''))
              ?.click();
            performance.clearResourceTimings();
            performance.clearMeasures();
            const tasks: PerformanceEntry[] = [];
            const observer = new PerformanceObserver(entries => tasks.push(...entries.getEntries()));
            observer.observe({ entryTypes: ['longtask', 'long-animation-frame'] });
            performance.mark('walk');
            const t = performance.now(),
              tick = s.tick(),
              frames: number[] = [],
              slow: number[][] = [];
            let last = t,
              leg = -1;
            const walk = [
              [0, -1],
              [1, 0],
              [0, 1],
              [-1, 0],
            ];
            while (performance.now() - t < 60000) {
              await new Promise(requestAnimationFrame);
              const now = performance.now();
              const step = Math.floor((now - t) / 3000);
              if (step !== leg) {
                leg = step;
                const [x, z] = walk[step % walk.length];
                s.input.set({ move: { x, z } });
              }
              frames.push(now - last);
              if (now - last > 33) slow.push([last - t, now - t]);
              last = now;
            }
            s.input.clear();
            observer.disconnect();
            const order = (window as Probe).film?.order;
            const events = performance.getEntries().filter(e => e.entryType === 'resource' || e.entryType === 'measure');
            const sums = frames.map(() => 0);
            let start = t,
              index = 0;
            const sync = events.filter(e => e.name.startsWith('load:sync-') || e.name === 'load:cloud');
            for (const e of sync) {
              while (index < frames.length && start + frames[index] < e.startTime) start += frames[index++];
              if (index < frames.length) sums[index] += e.duration;
            }
            const detail = slow.map(([a, b]) => ({
              at: Math.round(a),
              ms: Math.round(b - a),
              work: [...tasks, ...events]
                .filter(e => e.startTime <= b + t && e.startTime + e.duration >= a + t)
                .map(e => [
                  e.name.split('/').pop(),
                  Math.round(e.duration),
                  (e as PerformanceEntry & { scripts?: { sourceFunctionName: string; duration: number }[] }).scripts?.map(q => [
                    q.sourceFunctionName,
                    Math.round(q.duration),
                  ]),
                ]),
            }));
            const late = performance.getEntries().filter(e => /\/(film|light)\//.test(e.name) || e.name.startsWith('load:'));
            return {
              slow,
              longestSteps: Object.fromEntries(
                [...new Set(sync.map(e => e.name))].map(name => [
                  name,
                  Math.max(...sync.filter(e => e.name === name).map(e => e.duration)),
                ]),
              ),
              maxSampledWork: Math.max(...sums),
              sampledOver3: sums.filter(ms => ms > 3).length,
              substitutions: order?.substitutions,
              pending: order?.later.filter(w => !order.ready.has(w)),
              detail,
              ticks: s.tick() - tick,
              frames: frames.length,
              max: Math.max(...frames),
              over33: slow.length,
              otherDownloads: performance.getEntriesByType('resource').filter(e => !/\/(film|light)\//.test(e.name)).length,
              late: late.map(e => [e.name, e.duration]).slice(0, 20),
              overlap: slow.filter(([a, b]) => late.some(e => e.startTime <= b + t && e.startTime + e.duration >= a + t)).length,
            };
          });
          albums.forEach(clearTimeout);
          const { slow, ...summary } = run;
          if (trace && finish) {
            const result = await finish(slow);
            await writeFile(trace, JSON.stringify(result));
            console.log('TRACE', level, JSON.stringify(result.frames));
          }
          console.log('PLAY', level, JSON.stringify(summary));
          if (!run.ticks) console.error('ERR no ticks', level);
        }
        await page.close();
      }
    await Promise.all(contexts.map(c => c.close()));
  }
} catch (error) {
  if (!expired) throw error;
  console.warn('Short run ended during a measurement. Only completed rows were printed.');
} finally {
  clearTimeout(timer);
  await b.close();
  server.close();
}
