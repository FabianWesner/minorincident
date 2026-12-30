// Blows against an opponent on the real page, as strips.
//   node --import tsx tools/filmmotion/page/fight.mts zombie:claw:resident,heroine:forehand:alpha [--n 12] [--every 0.1] [--from 0.3] [--tag x]
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve } from '../../filmlab/serve';

const a = process.argv.slice(2), opt = (n: string, d: string) => (a.includes('--' + n) ? a[a.indexOf('--' + n) + 1] : d), n = Number(opt('n', '12')), every = Number(opt('every', '0.1')), from = Number(opt('from', '0.3')), tag = opt('tag', '');
const dir = '/Users/wesner/Workspace/mi-pixar/motion', temp = `${tmpdir()}/filmfight`;
mkdirSync(temp, { recursive: true });
const { origin, close } = await serve(0, dirname(fileURLToPath(import.meta.url))), b = await browser();
try {
  for (const job of a[0].split(',')) {
    const [who, blow, foe] = job.split(':'), page = await b.newPage({ viewport: { width: 760, height: 460 } }), errors = await open(page, `${origin}/?headless=1&figure=${who}&opponent=${foe}`), files: string[] = [];
    await page.evaluate(blow => {
      const { lab } = window as any;
      (document.querySelector('aside') as HTMLElement).style.display = 'none';
      lab.take(['forehand', 'backhand', 'overhead'].includes(blow) ? 'bat' : 'none');
      for (let i = 0; i < 30; i++) lab.frame(1 / 60);
      const [a, b] = [lab.me.figure.intent, lab.foe.figure.intent];
      lab.eye.a = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2; lab.eye.e = 0.15; lab.eye.d *= 0.6;
      document.querySelectorAll('body > div').forEach(e => { if (!e.querySelector('canvas')) (e as HTMLElement).style.display = 'none'; });
      lab.me.puppet.strike(blow);
    }, blow);
    for (let i = 0; i < n; i++) {
      // One picture per browser frame: the drawn skeleton is renewed only once in each.
      await page.evaluate(async k => { for (let i = 0; i < k; i++) { (window as any).lab.frame(1 / 60); await new Promise(done => requestAnimationFrame(done)); } }, Math.round((i ? every : from) * 60));
      const file = `${temp}/${i}.png`;
      await page.screenshot({ path: file });
      files.push(file);
    }
    const out = `${dir}/fight-${job.replaceAll(':', '-')}${tag}.jpg`, rows: string[] = [];
    for (let i = 0; i < n; i += 4) { rows.push(`${temp}/row${i}.png`); execFileSync('magick', [...files.slice(i, i + 4), '+append', rows.at(-1)!]); }
    execFileSync('magick', [...rows, '-append', '-resize', '2000x', '-quality', '88', out]);
    console.warn(out, errors.length ? [...new Set(errors)].join(' ').slice(0, 500) : '');
    await page.close();
  }
} finally {
  await b.close();
  close();
}
