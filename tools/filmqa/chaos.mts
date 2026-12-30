// Random quick use of a built page: every visit takes a figure, does up to eight things at random intervals (0 to 0.6 s, sometimes up to 3.3 s, so that it lies or crawls already), most of them cuts, then rests.
// After every tick no joint may be NaN, far away or huge; at the end the figure must be seen in the picture, and so must the next one that is chosen.
//   node --import tsx tools/filmqa/chaos.mts --build DIR [--visits 400] [--seed 1] [--backend webgl] [--only 200062,200285]
// Repeatable: the same seed gives the same visits. Every fault prints the seed and the list of what was done.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { browser } from '../filmlab/serve';
import { locked } from './children';

const arg = (n: string, d = '') => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const root = arg('build'), visits = Number(arg('visits', '400')), seed = Number(arg('seed', '1')), types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
if (!root) throw Error('--build');
const server = createServer((q, r) => {
  const p = q.url!.split('?')[0], f = root + (p === '/' ? '/index.html' : p);
  if (!existsSync(f) || statSync(f).isDirectory()) return void r.writeHead(404).end();
  r.setHeader('content-type', types[extname(f)] ?? 'application/octet-stream');
  createReadStream(f).pipe(r);
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const b = await browser(), errors: string[] = [], from = Date.now(), faults: { visit: number; [k: string]: unknown }[] = [];
let page: Awaited<ReturnType<typeof b.newPage>>, done = 0;
const open = async () => {
  page = await b.newPage({ viewport: { width: 420, height: 400 } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => /error|warning/.test(m.type()) && errors.push(m.text().slice(0, 300)));
  await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/${arg('backend') === 'webgl' ? '?backend=webgl' : ''}`);
  await page.waitForFunction(() => 'ready' in window, undefined, { timeout: 90000 });
  await page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 60000 });
  await page.evaluate(locked());
  await page.evaluate(readFileSync(new URL('./inpage.js', import.meta.url), 'utf8'));
  await page.evaluate((all: string[]) => (window as any).qa.meet(all), arg('figure', 'heroine,resident,zombie,alpha').split(','));
};
try {
  await open();
  // The lock is held for at most 4.5 minutes.
  const list = arg('only').split(',').filter(Boolean).map(Number);
  for (; done < (list.length || visits) && Date.now() - from < 270000; done++) {
    const fault = await page!.evaluate(`(async n => {
      const { lab, qa } = window, step = 1 / 60; let h = (n * 2654435761) >>> 0 || 1;
      const luck = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; }, pick = a => a[Math.floor(luck() * a.length)];
      const all = ${JSON.stringify(arg('figure', 'heroine,resident,zombie,alpha').split(','))}, who = all[n % all.length], did = [who];
      const kid = qa.young(who), others = all.filter(x => !qa.young(x));
      await qa.who(who, !kid && luck() < 0.35 && others.length ? pick(others) : undefined);
      let bad;
      const tick = k => { for (let i = 0; i < k && !bad; i++) {
        lab.me.figure.strength = lab.mood.strength; lab.me.tick(step); lab.foe?.tick(step);
        for (const d of [lab.me, lab.foe]) if (d) { const { place, local } = d.figure.skin, x = d.figure.intent; for (let j = 0; j < place.length; j++) for (const v of place[j]) if (!(Math.abs(v) < 60)) bad ??= 'joint ' + d.figure.s.joints[j] + ' of ' + d.who + ' at ' + place[j].join(' '); for (const v of local) if (!(Math.abs(v) <= 1.01)) bad ??= 'turn ' + v + ' in ' + d.who; if (!Number.isFinite(x.x + x.z + x.yaw)) bad ??= 'place of ' + d.who; }
      } };
      const cuts = ['armL', 'armR', 'foreArmL', 'foreArmR', 'legL', 'legR', 'shinL', 'shinR', 'head'];
      const count = 2 + Math.floor(luck() * 7);
      for (let k = 0; k < count && !bad; k++) {
        const kind = kid ? 0.7 + luck() * 0.3 : luck();
        if (kind < 0.6) { const up = { foreArmL: 'armL', foreArmR: 'armR', shinL: 'legL', shinR: 'legR' }, left = cuts.filter(l => !lab.me.lost.includes(l) && !lab.me.lost.includes(up[l])); if (!left.length) continue; const l = pick(left); did.push('cut ' + l); lab.lose(l); }
        else if (kind < 0.7) { const s = pick(['Blast', 'Belly', 'Leg', 'Head', 'Fall', 'Die']); did.push(s); await qa.press(s, 'Shots and falls'); }
        else if (kind < 0.8) { const s = pick(['Front', 'Back', 'Left', 'Right']); did.push('push ' + s); await qa.press(s, 'Push from'); }
        else if (kind < 0.92) { const a = pick(kid ? ['shove', 'throw'] : ['forehand', 'overhead', 'shove', 'claw', 'slam', 'throw', 'roar']); did.push(a); lab.me.puppet.strike(a); }
        else { const g = { x: luck() * 12 - 4, z: luck() * 8 - 4, run: luck() < 0.5 }; did.push('go ' + g.x.toFixed(1) + ' ' + g.z.toFixed(1)); lab.me.puppet.goal = g; }
        const w = luck(), wait = w < 0.25 ? 0 : w < 0.7 ? Math.floor(luck() * 36) : Math.floor(luck() * 200); did.push(wait + ' ticks'); tick(wait);
      }
      tick(210);
      // Seen? The figure alone is drawn, then hidden: the two pictures must differ.
      const screen = document.querySelector('canvas'), c = window.chaosCanvas ??= Object.assign(document.createElement('canvas'), { width: 105, height: 100 }), g = c.getContext('2d', { willReadFrequently: true });
      const beat = () => new Promise(r => requestAnimationFrame(r));
      const look = async () => { lab.frame(0); await beat(); lab.frame(0); g.drawImage(screen, 0, 0, 105, 100); return g.getImageData(0, 0, 105, 100).data.slice(); };
      // From above as well when a wall stands in between.
      const seen = async () => { const low = await from(25); return low < 60 ? Math.max(low, await from(85)) : low; };
      const from = async el => { qa.view = { az: 30, el, tall: lab.me.skeleton.height * 2 }; const a = await look(); lab.me.root.visible = false; const z = await look(); lab.me.root.visible = true; let d = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - z[i]) + Math.abs(a[i + 1] - z[i + 1]) + Math.abs(a[i + 2] - z[i + 2]) > 24) d++; return d; };
      const now = await seen(); await qa.who(all[(n + 1) % all.length]); for (let i = 0; i < 20; i++) lab.me.tick(step); const next = await seen();
      if (now < 60) bad ??= 'not in the picture';
      if (next < 60) bad = (bad ?? '') + ' | the next figure is not in the picture either';
      (window.chaosLow ??= []).push(Math.min(now, next));
      return bad && { fault: bad, did: did.join(', '), pixels: [now, next], next: next < 60 };
    })(${list[done] ?? seed * 100000 + done})`) as { next: boolean; [k: string]: unknown } | undefined;
    if (fault) { faults.push({ visit: list[done] ?? seed * 100000 + done, ...fault }); if (fault.next) { await page!.close(); await open(); } }
  }
  console.log(`fewest pixels of a figure in a picture: ${await page!.evaluate('Math.min(...(window.chaosLow ?? [0]))')}`);
} catch (e) { errors.push('STOPPED ' + String(e).slice(0, 400)); } finally { await b.close(); server.close(); }
for (const f of faults) console.log(JSON.stringify(f));
console.log(`${done} visits (seed ${seed}), ${faults.length} with a fault, ${((Date.now() - from) / 1000).toFixed(0)} s`);
console.log(errors.length ? 'MESSAGES ' + [...new Set(errors)].slice(0, 6).join('\n') : 'no messages');
if (faults.length || errors.length) process.exitCode = 1;
