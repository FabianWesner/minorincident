// Film-quality strips and looping videos of the cases, through the playground page.
//   node --import tsx tools/filmmotion/page/film.mts walk,run [figure] [--n 12] [--from 0 --to 1] [--az 1.1] [--tall 1.9] [--tag x] [--rig day] [--video] [--fps 30]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve, temp as folder } from '../../filmlab/serve';
import { cases } from '../cases';

const a = process.argv.slice(2), opt = (n: string, d: string) => {
  const i = a.indexOf('--' + n);
  return i < 0 ? d : a.splice(i, 2)[1];
};
const video = a.includes('--video') && !!a.splice(a.indexOf('--video'), 1), n = Number(opt('n', '12')), from = opt('from', ''), to = opt('to', ''), az = opt('az', ''), tall = opt('tall', ''), tag = opt('tag', ''), rig = opt('rig', 'day'), lift = opt('lift', ''), el = opt('el', ''), fps = Number(opt('fps', '30')), columns = Number(opt('columns', '6'));
const dir = '/Users/wesner/Workspace/mi-pixar/motion', temp = folder('filmmotion');
const { origin, close } = await serve(0, dirname(fileURLToPath(import.meta.url))), b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 800, height: 800 } }), errors = await open(page, `${origin}/?headless=1&figure=${a[1] ?? cases[a[0].split(',')[0]].who ?? 'heroine'}`);
  for (const name of a[0].split(',')) {
    const c = cases[name], who = a[1] ?? c.who ?? 'heroine', t0 = from ? Number(from) : (c.at?.[0] ?? 0), t1 = to ? Number(to) : (c.at?.[1] ?? c.seconds), view = { name, who, azimuth: az ? Number(az) : (c.az ?? 1.1), rig, ...(tall ? { tall: Number(tall) } : {}), ...(lift ? { lift: Number(lift) } : {}), ...(el ? { elevation: Number(el) } : {}) };
    const film = (o: object) => page.evaluate(o => (window as any).lab.film(o), { ...view, ...o }) as Promise<string[]>, save = (file: string, d: string) => (writeFileSync(file, Buffer.from(d.split(',')[1], 'base64')), file), base = `${dir}/${who}-${name}${tag}`;
    const at = Array.from({ length: n }, (_, i) => t0 + ((t1 - t0) * i) / Math.max(1, n - 1)), shots = await film({ at, w: 400, h: 460, ratio: 1.5 });
    const files = shots.map((d, i) => save(`${temp}/s${i}.png`, d)), rows: string[] = [];
    for (let i = 0; i < files.length; i += columns) {
      const row = `${temp}/row${i}.png`;
      execFileSync('magick', [...files.slice(i, i + columns).flatMap((f, k) => ['(', f, '-gravity', 'southwest', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '15', '-fill', 'white', '-annotate', '+8+6', `${name} ${at[i + k].toFixed(2)}`, ')']), '+append', row]);
      rows.push(row);
    }
    execFileSync('magick', [...rows, '-append', '-quality', '88', base + '.jpg']);
    console.warn(base + '.jpg');
    if (!video) continue;
    const end = Number(to || c.seconds), all = Array.from({ length: Math.floor(end * fps) }, (_, i) => i / fps), pictures = await film({ at: all, w: 560, h: 620, ratio: 1.5, type: 'image/jpeg' });
    pictures.forEach((d, i) => save(`${temp}/${name}${String(i).padStart(4, '0')}.jpg`, d));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${temp}/${name}%04d.jpg`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-pix_fmt', 'yuv420p', base + '.webm']);
    console.warn(base + '.webm');
  }
  if (errors.length) { console.warn('ERRORS:\n' + [...new Set(errors)].join('\n').slice(0, 3000)); process.exitCode = 1; }
} finally {
  await b.close();
  close();
}
