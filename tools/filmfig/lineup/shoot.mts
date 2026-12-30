// Figures side by side, by name: those of cast.json and every built recipe (mi-pixar/figures/NAME).
//   nice -n 10 npx tsx tools/filmfig/lineup/shoot.mts OUT.jpg [--show rest|stand|walk|run|fall|die] [--push x,z] [--columns 10] [--from 1] [--every 1.2] [--n 4] [--turn 0] [--rig studio] [--gap .12] NAME ...
// A row: its moments below each other. One name: a strip, its moments side by side. --turn 0: from ahead, 90: from its left side.
// fall and die: pushed after half a second, to its own left (x) and ahead (z).
// Black outlines without a browser: outline.ts.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve, temp as folder } from '../../filmlab/serve';
import { sheetOf } from '../../filmmotion/cast';
import { find } from '../../filmmotion/recipes';

const a = process.argv.slice(2), opt = (n: string, d: string) => { const i = a.indexOf('--' + n); return i < 0 ? d : a.splice(i, 2)[1]; };
const show = opt('show', 'stand'), from = Number(opt('from', '1')), every = Number(opt('every', '1.2')), n = show === 'rest' ? 1 : Number(opt('n', '4')), turns = opt('turn', '0').split(',').map(t => (Number(t) * Math.PI) / 180), rig = opt('rig', 'studio'), gap = Number(opt('gap', '0.12')), push = opt('push', '0,-1').split(',').map(Number), columns = Number(opt('columns', '10')), lies = show === 'fall' || show === 'die';
const out = resolve(a.shift()!), names = a, temp = folder('lineup');
// A misspelled recipe stops here, not in the page.
const guests = names.map(name => { const e = find(name); sheetOf(name); return { ...e, name }; });
const { origin, close } = await serve(0, dirname(fileURLToPath(import.meta.url))), b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 800, height: 600 } }), errors = await open(page, origin + '/'), files: string[] = [];
  const { whole, tall } = await page.evaluate(([g, gap]) => (window as any).lab.load(g, gap), [guests, gap] as const), one = names.length === 1, h = one ? 420 : 460, high = tall * 1.14, w = Math.round(one ? h * (lies ? 1.5 : 0.62) : (h * (whole + 0.1)) / high);
  await page.evaluate(s => (window as any).lab.begin(s), show);
  if (lies) await page.evaluate(([dead, x, z]) => { (window as any).lab.go(0.5); (window as any).lab.down(dead, x, z); }, [show === 'die', ...push] as const);
  for (let k = 0; k < n; k++) {
    await page.evaluate(s => (window as any).lab.go(s), show === 'rest' ? 0 : k ? every : from);
    for (const turn of turns) {
      const f = `${temp}/${files.length}.png`, d: string = await page.evaluate(o => (window as any).lab.shot(o), { rig, turn, w, h, ratio: one ? 1 : 1.5, tall: high, rest: show === 'rest', above: lies ? 0.25 : 0 });
      writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
      files.push(f);
    }
  }
  if (one && lies) execFileSync('magick', ['montage', '-font', '/System/Library/Fonts/Helvetica.ttc', ...files, '-tile', `${columns}x`, '-geometry', '+0+0', '-quality', '90', out]);
  else execFileSync('magick', [...files, one ? '+append' : '-append', '-quality', '90', out]);
  console.log(out);
  if (errors.length) { console.error('ERRORS:\n' + [...new Set(errors)].join('\n').slice(0, 3000)); process.exitCode = 1; }
} finally {
  await b.close();
  close();
}
