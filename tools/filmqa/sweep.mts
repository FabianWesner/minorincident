// QA sweep of the play page: node --import tsx tools/filmqa/sweep.mts [--figure heroine,zombie] [--only eyes,actions/act-shoot-shove] [--build DIR] [--backend webgl] [--out DIR] [--tag x] [--place X,Z,HEADING]
// Groups: look eyes faces body actions hits cuts pairs checks perf kid; one browser for groups in a row until 100 s are over, so the GPU lock is free in between.
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from '../filmlab/serve';
import { locked } from './children';

const arg = (n: string, d = '') => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const home = '/Users/wesner/Workspace/mi-pixar/qa', root = arg('build', home + '/round5'), out = arg('out', home), tag = arg('tag'), backend = arg('backend', 'webgpu'), as = arg('as');
const figures = arg('figure', 'heroine,resident,zombie,alpha').split(','), wish = arg('only', 'look,eyes,faces,body,actions,hits,cuts,pairs,checks,perf'), only = (wish === 'reference' ? readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'reference.txt'), 'utf8') : wish).trim().split(/[,\s]+/);
const here = dirname(fileURLToPath(import.meta.url)), types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url!.split('?')[0]), file = root + (path === '/' ? '/index.html' : path);
  if (!existsSync(file) || statSync(file).isDirectory()) return void res.writeHead(404).end();
  res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(res);
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/${backend === 'webgl' ? '?backend=webgl' : ''}`;
const code = ['inpage.js', 'sections.js', 'kid.js'].map(f => readFileSync(join(here, f), 'utf8'));
type W = { qa: any; lab: any };
mkdirSync(out, { recursive: true });
const jsonFile = join(out, 'measures.json'), store: Record<string, unknown> = existsSync(jsonFile) ? JSON.parse(readFileSync(jsonFile, 'utf8')) : {};
type Open = { b: Awaited<ReturnType<typeof browser>>; page: any; since: number };
let open: Open | undefined, errors: string[] = [];
const start = async (): Promise<Open> => {
  const b = await browser(), page = await b.newPage({ viewport: { width: 640, height: 600 }, deviceScaleFactor: 1 });
  try {
    page.on('pageerror', e => errors.push(String(e.stack ?? e).slice(0, 600)));
    page.on('console', m => /error|warning/.test(m.type()) && errors.push(m.text().slice(0, 400)));
    page.on('response', r => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
    await page.addInitScript('globalThis.__name = f => f');
    await page.goto(url);
    await page.waitForFunction(() => 'ready' in window, undefined, { timeout: 90000 });
    await page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 60000 });
    await page.evaluate(locked());
    await page.evaluate(code[0]);
    // --as resident: another figure takes that name in titles and folders, so that a picture does not say who it is.
    if (as) await page.evaluate(([who, name]: string[]) => { const { qa } = window as unknown as W, open = qa.open; qa.open = (title: string, ...x: unknown[]) => open(title.replaceAll(who, name), ...x); }, [figures[0], as]);
    // Only for sheets on open ground whose cameras and goals go by the figure's own heading, see README.
    if (arg('turn')) await page.evaluate((by: number) => { (window as unknown as W).qa.turn = by; }, Number(arg('turn')));
    if (arg('place')) await page.evaluate((at: number[]) => { (window as unknown as W).qa.spot = at; }, arg('place').split(',').map(Number));
    await page.evaluate(code[1]);
    await page.evaluate(code[2]);
  } catch (e) { await b.close(); throw e; }
  return { b, page, since: Date.now() };
};
/** A child is never wounded, so it has no hits, cuts, fights and corpses, but a group of its own instead (kid.js). */
const forbidden = /^(hits|cuts|pairs|checks|actions)(\/|$)/;
let young: Record<string, string> = {};
open = await start();
try { young = await open.page.evaluate((all: string[]) => (window as unknown as W).qa.meet(all), figures); } catch (e) { await open.b.close(); server.close(); throw e; }
for (const [who, why] of Object.entries(young)) console.log(`${who} is never wounded (${why})`);
for (const who of figures) for (const pick of young[who] ? [...only.filter(x => !forbidden.test(x)), ...(arg('only') ? [] : ['kid'])] : only.filter(x => !/^kid(\/|$)/.test(x))) {
  const [group, one] = pick.split('/'), begun = Date.now();
  errors = [];
  // a fresh page for the timing group, and never the lock for longer than one group after 100 s
  if (open && (group === 'perf' || Date.now() - open.since > 100000)) { await open.b.close(); open = undefined; }
  open ??= await start();
  const { page } = open;
  try {
    if (group === 'look') store[`${who}/sizes`] = await page.evaluate(async (w: string) => { const { qa, lab } = window as unknown as W; await qa.who(w); return qa.sizes(lab.me); }, who);
    const names = (await page.evaluate((g: string) => Object.keys((window as unknown as W).qa.sheets[g]), group) as string[]).filter(n => !one || n === one);
    for (const name of names) {
      // The figure is there before the sheet is laid out: sheets measure its height first.
      const t = Date.now();
      try {
        const r = await page.evaluate(async ([g, n, w]: string[]) => { const { qa } = window as unknown as W; await qa.who(w); qa.notes = []; const drawn = await qa.sheets[g][n](w); return drawn === false ? undefined : { jpg: qa.close() as string, notes: qa.notes, stat: qa.stat, real: (window as any).lab.film ? 1 : 0 }; }, [group, name, who]);
        if (!r) { const { found, said } = await page.evaluate(() => { const { qa } = window as unknown as W; return { found: qa.notes.find((x: any) => x.at === 'unhurt'), said: qa.notes }; }); if (found) { store[`${who}/${group}/${name}`] = { notes: said }; console.log(`${who} ${name}: ${found.wounded} of ${found.tries} ways wound him\n  ${[...found.found, ...said.filter((x: any) => x.note).map((x: any) => `not possible at all: ${x.at} (${x.note})`)].join('\n  ')}`); } continue; }
        const dir = join(out, as || who); mkdirSync(dir, { recursive: true });
        const file = join(dir, `${group}-${name}${tag && '-' + tag}.jpg`);
        writeFileSync(file, Buffer.from(r.jpg.split(',')[1], 'base64'));
        store[`${who}/${group}/${name}${tag && '-' + tag}`] = { file, stat: r.stat, notes: r.notes };
        const blinks = r.notes.filter((x: { blink?: boolean }) => x.blink).map((x: { at: string }) => x.at);
        const hid = r.notes.filter((x: { covered?: boolean }) => x.covered).map((x: { at: string }) => x.at);
        console.log(`${file}  ${((Date.now() - t) / 1000).toFixed(1)} s${blinks.length ? `  IN A BLINK: ${blinks.join(', ')}` : ''}${hid.length ? `  COVERED BY SCENERY in ${hid.length}: ${hid.join(', ')}` : ''}`);
      } catch (e) { console.log(`FAILED ${who} ${group} ${name}: ${String(e).slice(0, 500)}`); }
    }
  } catch (e) { console.log(`FAILED ${who} ${pick}: ${String(e).slice(0, 500)}`); await open.b.close(); open = undefined; }
  if (errors.length) { store[`${who}/${group}/messages`] = [...new Set(errors)]; console.log('MESSAGES', [...new Set(errors)].join('\n').slice(0, 1500)); }
  writeFileSync(jsonFile, JSON.stringify(store));
  console.log(`${who} ${pick}: ${((Date.now() - begun) / 1000).toFixed(0)} s`);
}
await open?.b.close();
server.close();
