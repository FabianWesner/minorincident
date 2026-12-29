// The first seconds of a visit: real mouse clicks from the moment the buttons are there, while figures still load and are prepared.
//   node --import tsx tools/filmqa/start.mts --build DIR [--opens 12] [--seed 1] [--backend webgl] [--out DIR] [--calm]
// --calm: opens three times and touches nothing for up to 40 s: when the page is there, when everything is prepared, how much it stutters until then.
// Every other opening gets its files at 5 MB/s. After the clicks: the figure chosen last is there, whole and in the picture; no click hit something that lies over the page.
// With --out also pictures: each figure as the first one, an arm off at once, 0.1 to 3 s later.
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { browser } from '../filmlab/serve';

const arg = (n: string, d = '') => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const root = arg('build'), opens = Number(arg('opens', '12')), out = arg('out'), gl = arg('backend') === 'webgl', types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
if (!root) throw Error('--build');
let slow = false, h = Number(arg('seed', '1')) * 7919;
const luck = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return h / 4294967296; }, pick = <T,>(a: T[]) => a[Math.floor(luck() * a.length)];
const server = createServer((q, r) => {
  const p = q.url!.split('?')[0], f = root + (p === '/' ? '/index.html' : p);
  if (!existsSync(f) || statSync(f).isDirectory()) return void r.writeHead(404).end();
  r.setHeader('content-type', types[extname(f)] ?? 'application/octet-stream');
  setTimeout(() => createReadStream(f).pipe(r), slow ? statSync(f).size / 5000 : 0);
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const b = await browser(), errors: string[] = [], began = Date.now(), figures = ['Heroine', 'Resident', 'Zombie', 'Alpha'];
let faults = 0;
const bad = (n: number, what: string, did: string[]) => (faults++, console.log(`BAD opening ${n}: ${what} | ${did.join(', ')}`));
try {
  const load = async (query: string) => {
    const page = await b.newPage({ viewport: { width: 1100, height: 700 } });
    page.on('pageerror', e => errors.push(String(e.stack ?? e).slice(0, 300)));
    page.on('console', m => /error|warning/.test(m.type()) && errors.push(m.text().slice(0, 300)));
    await page.addInitScript(`globalThis.__name = f => f; window.gaps = []; { let t = performance.now(); const f = () => { const n = performance.now(); if (window.ready) gaps.push([Math.round(n - ready), Math.round(n - t)]); t = n; requestAnimationFrame(f); }; requestAnimationFrame(f); }`);
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/?${query}${gl ? '&backend=webgl' : ''}`);
    await page.waitForFunction(() => document.querySelectorAll('aside button').length > 20, undefined, { timeout: 60000, polling: 10 });
    /** A real click in the middle of the button; says what lies over it, once the first figure is there. */
    const click = async (text: string, title: string) => {
      const at = await page.evaluate(([text, title]) => {
        const e = [...document.querySelectorAll('aside button')].find(x => x.textContent === text && x.closest('.row')?.previousElementSibling?.textContent === title);
        if (!e) return undefined;
        e.scrollIntoView({ block: 'nearest' });
        const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
        return { x, y, over: !('ready' in window) || (top && e.contains(top)) ? '' : top?.id || top?.tagName || 'nothing', shut: (e as HTMLButtonElement).disabled };
      }, [text, title]);
      if (!at) return 'no button';
      await page.mouse.click(at.x, at.y);
      return at.over ? 'covered by ' + at.over : at.shut ? 'switched off' : '';
    };
    return { page, click };
  };
  if (process.argv.includes('--calm')) for (let n = 0; n < 3; n++) {
    const { page } = await load('');
    await page.waitForFunction(() => 'ready' in window, undefined, { timeout: 60000 });
    const t = Date.now(), done = await page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 40000 }).then(() => Date.now() - t, () => 'not within 40 s');
    await page.waitForTimeout(3000);
    console.log(JSON.stringify({ calm: n, ...(await page.evaluate(`(() => { const g = gaps, late = g.filter(x => x[1] > 50); return { ready: Math.round(ready), over50ms: late.length, over100ms: late.filter(x => x[1] > 100).length, longest: Math.max(...g.map(x => x[1])), lastOver50At: late.at(-1)?.[0], stutterMs: late.reduce((a, x) => a + x[1], 0) }; })()`)) as object, preparedAfter: done }));
    await page.close();
  }
  else for (let n = 0; n < opens && Date.now() - began < 200000; n++) {
    slow = n % 2 === 1;
    const { page, click } = await load(n % 3 === 2 ? 'figure=' + pick(['resident', 'zombie', 'alpha']) : ''), did: string[] = [slow ? 'slow net' : 'fast net'], from = Date.now(), covered: string[] = [];
    let last = '', lastAt = 0;
    while (Date.now() - from < 5000) {
      const l = luck(), [t, title] = l < 0.35 ? [pick(figures), 'Figure'] : l < 0.85 ? [pick(['Left arm', 'Right arm', 'Left leg', 'Right shin', 'Head']), 'Cut off'] : l < 0.93 ? [pick(['Blast', 'Fall', 'Belly']), 'Shots and falls'] : [pick(['Slam', 'Throw']), 'Actions'];
      const over = await click(t, title);
      did.push(`${((Date.now() - from) / 1000).toFixed(1)} ${t}${over && ' (' + over + ')'}`);
      if (over) covered.push(t + ' ' + over);
      if (title === 'Figure') (last = t.toLowerCase()), (lastAt = Date.now());
      await page.waitForTimeout(luck() < 0.4 ? 20 : luck() * 500);
    }
    const came = !last || (await page.waitForFunction(w => (window as any).lab?.me?.who === w, last, { timeout: 20000, polling: 50 }).then(() => true, () => false));
    if (!came) bad(n, `wanted ${last}, there is ${await page.evaluate('window.lab?.me?.who')}`, did);
    const wait = Date.now() - lastAt;
    await page.waitForTimeout(1500);
    const s = (await page.evaluate(`(async () => {
      const { lab } = window, canvas = document.querySelector('canvas'), c = Object.assign(document.createElement('canvas'), { width: 165, height: 105 }), g = c.getContext('2d', { willReadFrequently: true });
      const f = lab.me.figure, sound = f.skin.place.every(p => p.every(v => Math.abs(v) < 60)) && f.skin.local.every(v => Math.abs(v) <= 1.01);
      const look = async () => { await new Promise(r => requestAnimationFrame(r)); lab.frame(0); g.drawImage(canvas, 0, 0, 165, 105); return g.getImageData(0, 0, 165, 105).data.slice(); };
      lab.run(false); const e = lab.eye.e; lab.eye.e = 1.4;
      const a = await look(); lab.me.root.visible = false; const z = await look(); lab.me.root.visible = true; lab.eye.e = e; lab.run(true);
      let px = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - z[i]) + Math.abs(a[i + 1] - z[i + 1]) + Math.abs(a[i + 2] - z[i + 2]) > 24) px++;
      return { who: lab.me.who, lost: lab.me.lost.join('+'), sound, px, curtain: !document.getElementById('load').hidden, ready: Math.round(window.ready ?? -1), prepared: lab.prepared, long: gaps.slice().sort((a, b) => b[1] - a[1]).slice(0, 3).map(g => g[1] + ' ms at ' + g[0]) };
    })()`)) as Record<string, unknown> & { sound: boolean; px: number; curtain: boolean };
    if (!s.sound) bad(n, 'broken joints', did);
    if (s.px < 40) bad(n, `not in the picture (${s.px} pixels)`, did);
    if (s.curtain) bad(n, 'the loading picture is still there', did);
    if (covered.length) bad(n, 'clicks swallowed: ' + covered.join('; '), did);
    console.log(JSON.stringify({ opening: n, net: did[0], clicks: did.length - 1, came: wait, ...s }));
    await page.close();
  }
  if (out) {
    mkdirSync(out, { recursive: true }); slow = false;
    for (const w of figures) {
      const { page, click } = await load('figure=' + w.toLowerCase());
      await page.waitForFunction(() => (window as any).lab?.me && (document.querySelector('#load') as HTMLElement).hidden, undefined, { timeout: 60000, polling: 10 });
      const limb = { Heroine: 'Left arm', Resident: 'Right arm', Zombie: 'Left leg', Alpha: 'Head' }[w]!;
      await click(limb, 'Cut off');
      const t = Date.now();
      for (const [i, at] of [100, 500, 1200, 3000].entries()) { await page.waitForTimeout(Math.max(0, at - (Date.now() - t))); await page.screenshot({ path: join(out, `start-${gl ? 'webgl' : 'webgpu'}-${w}-${i}.jpg`), type: 'jpeg', quality: 84, clip: { x: 60, y: 0, width: 700, height: 700 } }); }
      console.log(w, limb, 'lost', await page.evaluate('lab.me.lost.join()'), 'prepared', await page.evaluate('lab.prepared'));
      await page.close();
    }
  }
} catch (e) { errors.push('STOPPED ' + String(e).slice(0, 400)); } finally { await b.close(); server.close(); }
console.log(`${faults} faults, ${errors.length ? 'MESSAGES ' + [...new Set(errors)].slice(0, 6).join('\n') : 'no messages'}, ${Math.round((Date.now() - began) / 1000)} s`);
if (faults || errors.length) process.exitCode = 1;
