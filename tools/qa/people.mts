/**
 * Follows every person of a level from the first to the last step while the game is played by its bot as a player has it:
 * normal view, own time, no stepping, with another level opened before in the same page (that is how the L1 Annex got the doors
 * of L2). What it notes is explained in src/debug/peopleWatch.ts. A picture of each kind of finding, and one of each step of a
 * scene (look-*), for a person to look at.
 *   GPU=short GPU_NAME=people node --import tsx tools/qa/people.mts --dist DIR[,DIR] --out DIR [--after L2] [--quality low] [--seconds 110] [--plain] L1
 * DIR: a build with VITE_QA_HOOKS=1; more than one: whatever the first lacks is taken from the next.
 * Ends with 1 when a scripted person fails, 0 when only the crowd does.
 */
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { browser } from '../filmlab/serve';
import type { PeopleFinding, PeopleWatch } from '../../src/debug/peopleWatch';

const args = process.argv.slice(2);
const arg = (name: string, otherwise: string) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? otherwise : args.splice(i, 2)[1];
};
const flag = (name: string) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && !!args.splice(i, 1);
};
const dirs = arg('dist', 'dist').split(','), out = arg('out', 'test-results/people'), after = arg('after', ''), quality = arg('quality', 'high'), seconds = Number(arg('seconds', '110')), seed = Number(arg('seed', '1')), plain = flag('plain');
/** Pictures of one kind of finding, and of all in one level. */
const each = 4, most = 16, looks = 14;
mkdirSync(out, { recursive: true });
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer((q, r) => {
  const path = decodeURIComponent(q.url!.split('?')[0]), file = dirs.map(d => join(d, path === '/' ? 'index.html' : path)).find(f => existsSync(f) && statSync(f).isFile());
  if (!file) return void r.writeHead(404).end();
  r.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(r);
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
type Page = { __SS__: import('../../src/debug/testApi').SSTestApi; watch: PeopleWatch; shots: Record<string, number> };
let bad = 0;
const b = await browser([]);
try {
  const page = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', e => console.log('ERROR', String(e.stack ?? e).slice(0, 500)));
  await page.addInitScript('globalThis.__name = f => f');
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?${plain ? '' : 'film&'}testApi=1&renderer=webgpu&quality=${quality}&audio=muted&dpr=1`);
  await page.waitForFunction('!!window.__SS__', undefined, { timeout: 180_000 });
  await page.evaluate(() => (window as unknown as Page).__SS__.ready);
  const open = (id: string) => page.evaluate(([id, seed]) => (window as unknown as Page).__SS__.loadLevel(id as string, { seed: seed as number, ...(id === 'L1' ? {} : { progression: `${id}-default` as never }) }), [id, seed]);
  if (after) await open(after);
  for (const level of args) {
    const from = Date.now();
    await open(level);
    const begin = page.getByRole('button', { name: /begin mission/i }).first();
    if (await begin.isVisible()) await begin.click();
    const loaded = Math.round((Date.now() - from) / 1000), start = Date.now();
    await page.evaluate(([each, most]) => {
      const w = window as unknown as Page, s = w.__SS__;
      s.resume();
      s.cheats.god(true);
      s.bot.start('complete');
      w.shots = {};
      w.watch = s.watchPeople();
      w.watch.stopFor = kind => (w.shots[kind] ?? 0) < each && Object.values(w.shots).reduce((a, b) => a + b, 0) < most;
    }, [each, most]);
    let done = '', looked = 0;
    await page.evaluate(() => ((window as unknown as Page).watch.stopAt = true));
    for (let i = 0; Date.now() - start < seconds * 1000; i++) {
      await page.waitForTimeout(120);
      if (i % 8 === 0) await page.mouse.move(500 + (i % 5) * 60, 300 + (i % 3) * 50);
      const now = await page.evaluate(() => {
        const w = window as unknown as Page, s = w.__SS__, stopped = w.watch.fresh.filter(f => w.watch.stopFor(f.kind));
        for (const f of stopped) w.shots[f.kind] = (w.shots[f.kind] ?? 0) + 1;
        return { stopped, moment: w.watch.moment, phase: s.missions.state()?.phase ?? '' };
      });
      if (now.stopped.length || now.moment) {
        const f = now.stopped[0] as PeopleFinding | undefined, name = f ? `${f.kind}-${f.who}` : `look-${++looked}-${now.moment}`;
        await page.screenshot({ path: `${out}/${level}-${name.replace(/[^\w-]+/g, '_')}.jpg`, type: 'jpeg', quality: 82 });
        await page.evaluate(more => {
          const { watch } = window as unknown as Page;
          watch.stopAt = more;
          watch.resume();
        }, looked < looks);
      }
      if (now.phase !== 'playing' && now.phase !== 'briefing') {
        done = now.phase;
        break;
      }
    }
    const got = await page.evaluate(() => {
      const { watch, __SS__: s } = window as unknown as Page;
      watch.stop();
      return { found: [...watch.found.values()], met: Object.fromEntries(watch.met), seconds: watch.seconds, tick: s.tick() };
    });
    got.found.sort((a, b) => +b.scripted - +a.scripted || a.kind.localeCompare(b.kind) || b.count - a.count);
    bad += got.found.filter(f => f.scripted || f.kind === 'far-model' || f.kind === 'no-pointer').length;
    writeFileSync(`${out}/${level}.json`, JSON.stringify({ level, after, quality, loaded, done, ...got }, null, 1));
    console.log(`${level} ${quality}${after ? ` after ${after}` : ''}: loaded in ${loaded} s, ${(got.tick / 3600).toFixed(1)} game minutes ${done || 'not finished'}, ${Object.keys(got.met).length} scripted people, slow ${got.seconds.slow.toFixed(0)} s, fast ${got.seconds.fast.toFixed(0)} s`);
    for (const f of got.found) console.log(`  ${f.scripted ? 'SCENE' : 'crowd'} ${f.kind.padEnd(11)} ${f.who.padEnd(26)} ${f.what} | ${f.count}x at ${f.x} ${f.z}, tick ${f.tick}, ${f.phase}`);
  }
} finally {
  await b.close();
  server.close();
}
process.exit(bad ? 1 : 0);
