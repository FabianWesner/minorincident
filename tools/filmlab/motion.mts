// A figure driven by the game's own motions: a strip of eight moments and a looping video per clip.
//   npx tsx tools/filmlab/motion/record.ts           (once: records today's courier, needs no browser)
//   npx tsx tools/filmlab/motion.mts FIGURE.glb OUTDIR [--clip walk,run] [--rig studio] [--albedo x.webp] [--no video] [--azimuth 1.1] [--at 0.1,0.2] [--tall 1.75] [--centre 0,0.7,0]
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { browser, open, serve, temp as folder } from './serve';

const args = process.argv.slice(2);
const opt = (name: string, d = '') => {
  const i = args.indexOf('--' + name);
  return i < 0 ? d : args.splice(i, 2)[1];
};
const clips = opt('clip', 'idle,walk,run,bat,pistol,hurt,fall').split(','), rig = opt('rig', 'studio'), albedo = opt('albedo'), no = opt('no'), at = opt('at'),
  azimuth = Number(opt('azimuth', '1.1')), tall = Number(opt('tall', '0')), centre = opt('centre'), tag = opt('tag'), look = opt('look', 'film');
const cut = opt('cut'), part = opt('part');
const [figure, dir] = args.map(a => resolve(a));
mkdirSync(dir, { recursive: true });
const name = basename(figure).replace(/\.glb$/, ''), temp = folder('filmlab-frames');
const { origin, close } = await serve();
const b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 800, height: 800 } });
  const query = new URLSearchParams({ headless: '1', figure: '/file' + figure, rig, id: name, look });
  if (albedo) query.set('albedo', '/file' + resolve(albedo));
  if (cut) query.set('cut', cut);
  if (part) query.set('part', part);
  const errors = await open(page, `${origin}/?${query}`);
  const film = (o: object) => page.evaluate(o => (window as any).lab.film(o), o) as Promise<{ frames: string[]; seconds: number; checks: object; notes: Record<string, number[]> }>;
  const save = (file: string, data: string) => writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
  for (const clip of clips) {
    const fall = clip === 'fall', view = {
      clip, azimuth, tall: tall || (fall ? 1.9 : clip === 'bat' ? 1.95 : 1.75), elevation: fall ? 0.25 : 0.1,
      centre: centre ? centre.split(',').map(Number) : fall ? [0, 0.55, -0.25] : clip === 'idle' || clip === 'hurt' ? [0, 0.7, 0] : [0, 0.7, 0.12],
    };
    const { seconds, checks } = await film({ ...view, at: [], width: 64, height: 64 });
    const times = at ? at.split(',').map(Number) : Array.from({ length: 8 }, (_, i) => (seconds * (i + (seconds > 1.2 ? 0.5 : 0))) / 8);
    const strip = await film({ ...view, at: times, width: 420, height: 560, ratio: 2 });
    const files = strip.frames.map((d, i) => {
      save(`${temp}/s${i}.png`, d);
      return ['(', `${temp}/s${i}.png`, '-gravity', 'south', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '15', '-fill', 'white', '-undercolor', '#0007', '-annotate', '+0+5', ` ${clip} ${times[i].toFixed(2)} s `, ')'];
    });
    const base = `${dir}/${name}-${clip}${tag}`;
    execFileSync('magick', [...files.flat(), '+append', '-quality', '90', base + '-strip.jpg']);
    console.log(base + '-strip.jpg', JSON.stringify(checks));
    if (no === 'video') continue;
    // Gaits and the idle loop by themselves; short ones repeat so that the video lasts.
    const fps = 30, count = Math.round(seconds * fps), repeat = Math.max(1, Math.ceil(2.4 / seconds));
    const exact = Array.from({ length: count }, (_, i) => (i * seconds) / count);
    for (let i = 0; i < count; i += 20) {
      const part = await film({ ...view, at: exact.slice(i, i + 20), width: 480, height: 600, ratio: 2, type: 'image/jpeg' });
      part.frames.forEach((d, k) => save(`${temp}/${clip}${String(i + k).padStart(4, '0')}.jpg`, d));
    }
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-stream_loop', String(repeat - 1), '-framerate', String(count / seconds), '-i', `${temp}/${clip}%04d.jpg`, '-frames:v', String(count * repeat), '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '28', '-pix_fmt', 'yuv420p', base + '.webm']);
    console.log(base + '.webm');
  }
  if (errors.length) {
    console.error('ERRORS, the pictures are not to be trusted:\n' + [...new Set(errors)].join('\n').slice(0, 3000));
    process.exitCode = 1;
  }
} finally {
  await b.close();
  close();
}
