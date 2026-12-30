// Strips and videos of hair, cloth and faces: whole figure and a head that stays in the picture.
//   node --import tsx tools/filmmotion/life/film.mts life-run-stop[,…] [figure] [--n 24] [--from 0 --to 1] [--az 1.1] [--el 1.2: the face from above] [--view body|face|both] [--video] [--tag x] [--model FILE.glb] [--rig day] [--tall 1.9]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve, temp as folder } from '../../filmlab/serve';
import { cases } from '../cases';
import { scenes } from './scenes';

const a = process.argv.slice(2), opt = (n: string, d: string) => { const i = a.indexOf('--' + n); return i < 0 ? d : a.splice(i, 2)[1]; };
const video = a.includes('--video') && !!a.splice(a.indexOf('--video'), 1), n = Number(opt('n', '24')), from = opt('from', ''), to = opt('to', ''), az = opt('az', ''), el = opt('el', ''), tall = opt('tall', ''), tag = opt('tag', ''), rig = opt('rig', 'day'), view = opt('view', 'body'), columns = Number(opt('columns', '8')), backend = opt('backend', ''), model = opt('model', '');
const dir = '/Users/wesner/Workspace/mi-pixar/life', temp = folder('filmlife'), all = { ...cases, ...scenes };
const { origin, close } = await serve(0, resolve(dirname(fileURLToPath(import.meta.url)), '../page')), b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 800, height: 800 } });
  // Another file in the place of the figure's own, for a trial.
  if (model) await page.route(/\/life\/\w+\.glb/, route => route.fulfill({ path: model, contentType: 'model/gltf-binary' }));
  const errors = await open(page, `${origin}/?headless=1&figure=${a[1] ?? all[a[0].split(',')[0]].who ?? 'heroine'}${backend && '&backend=' + backend}`);
  for (const name of a[0].split(',')) for (const v of view === 'both' ? ['body', 'face'] : [view]) {
    const c = all[name], who = a[1] ?? c.who ?? 'heroine', big = { heroine: 1, resident: 1.1, zombie: 1.25, alpha: 1.45 }[who] ?? 1, t0 = from ? Number(from) : (c.at?.[0] ?? 0), t1 = to ? Number(to) : (c.at?.[1] ?? c.seconds);
    const shot = { name, who, rig, azimuth: az ? Number(az) : v === 'face' ? 0.45 : (c.az ?? 1.1), ...(v === 'face' ? { follow: 'head', tall: tall ? Number(tall) : 0.52 * big, lift: 0.17, elevation: el ? Number(el) : 0.04 } : tall ? { tall: Number(tall) } : {}) };
    const film = (o: object) => page.evaluate(o => (window as any).lab.film(o), { ...shot, ...o }) as Promise<string[]>, save = (file: string, d: string) => (writeFileSync(file, Buffer.from(d.split(',')[1], 'base64')), file), base = `${dir}/${who}-${name.replace(/^life-/, '')}${v === 'face' ? '-face' : ''}${tag}`;
    const at = Array.from({ length: n }, (_, i) => t0 + ((t1 - t0) * i) / Math.max(1, n - 1)), shots = await film({ at, w: v === 'face' ? 300 : 300, h: v === 'face' ? 300 : 360, ratio: 2 });
    const files = shots.map((d, i) => save(`${temp}/s${i}.png`, d)), rows: string[] = [];
    for (let i = 0; i < files.length; i += columns) {
      const row = `${temp}/row${i}.png`;
      execFileSync('magick', [...files.slice(i, i + columns).flatMap((f, k) => ['(', f, '-gravity', 'southwest', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '14', '-fill', 'white', '-annotate', '+6+4', at[i + k].toFixed(2), ')']), '+append', row]);
      rows.push(row);
    }
    execFileSync('magick', [...rows, '-append', '-quality', '88', base + '.jpg']);
    console.warn(base + '.jpg');
    if (!video) continue;
    const end = to ? Number(to) : c.seconds, fps = 30, pictures = await film({ at: Array.from({ length: Math.floor(end * fps) }, (_, i) => i / fps), w: 560, h: v === 'face' ? 560 : 640, ratio: 1.5, type: 'image/jpeg' });
    pictures.forEach((d, i) => save(`${temp}/v${String(i).padStart(4, '0')}.jpg`, d));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${temp}/v%04d.jpg`, '-frames:v', String(pictures.length), '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-pix_fmt', 'yuv420p', base + '.webm']);
    console.warn(base + '.webm');
  }
  if (errors.length) { console.warn('ERRORS:\n' + [...new Set(errors)].join('\n').slice(0, 3000)); process.exitCode = 1; }
} finally {
  await b.close();
  close();
}
