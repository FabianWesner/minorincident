// Strips and videos: node --import tsx tools/filmmotion/quad/page/film.mts walk,run [--figure X.glb] [--n 8] [--game 0.6] [--az 1.57] [--el .1] [--tall .8] [--y .27] [--rig day] [--video] [--out DIR] [--from s --to s] [--yaw r] [--tag x]
// Many looks in one turn of the queue: film.mts --jobs jobs.json with [{ out, figure, scene, n, from, to, az, el, tall, y, game, yaw, rig }], one row of pictures each.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve, temp as folder } from '../../../filmlab/serve';
import { scenes } from './scenes';

const a = process.argv.slice(2), opt = (n: string, d: string) => { const i = a.indexOf('--' + n); return i < 0 ? d : a.splice(i, 2)[1]; }, num = (n: string) => { const s = opt(n, ''); return s ? Number(s) : undefined; };
const video = a.includes('--video') && !!a.splice(a.indexOf('--video'), 1), figure = opt('figure', '/Users/wesner/Workspace/mi-pixar/figures/corgi/corgi.glb'), n = num('n') ?? 8, game = num('game'), az = num('az'), el = num('el'), tall = num('tall'), y = num('y'), yaw = num('yaw'), from = num('from'), to = num('to'), rig = opt('rig', 'day'), tag = opt('tag', ''), jobs = opt('jobs', ''), dir = opt('out', '/Users/wesner/Workspace/mi-pixar/step4/animals');
mkdirSync(dir, { recursive: true });
const temp = folder('quad'), { origin, close } = await serve(0, dirname(fileURLToPath(import.meta.url))), b = await browser();
try {
  if (jobs) {
    const list = JSON.parse(readFileSync(jobs, 'utf8')) as { out: string; figure: string; scene: string; n?: number; from?: number; to?: number; rig?: string }[];
    let page: Awaited<ReturnType<typeof b.newPage>> | undefined, now = '';
    for (const { out, figure: f = figure, rig: r = rig, n: many = 4, from: t0, to: t1, ...view } of list) {
      if (now !== f + r) { await page?.close(); page = await b.newPage({ viewport: { width: 800, height: 700 } }); await open(page, `${origin}/?headless=1&rig=${r}&figure=/file${f}`); now = f + r; }
      const s = scenes[view.scene], a = t0 ?? s.from ?? 0, e = t1 ?? s.seconds, at = Array.from({ length: many }, (_, i) => a + ((e - a) * i) / Math.max(1, many - 1));
      const got = (await page!.evaluate(o => (window as any).lab.film(o), { w: 420, h: 360, ratio: 1.5, ...view, at })) as string[], files = got.map((d, i) => (writeFileSync(`${temp}/j${i}.png`, Buffer.from(d.split(',')[1], 'base64')), `${temp}/j${i}.png`));
      execFileSync('magick', [...files, '+append', '-quality', '90', out]);
      console.warn(out);
    }
    process.exitCode = 0;
  }
  const page = await b.newPage({ viewport: { width: 800, height: 700 } }), errors = jobs ? [] : await open(page, `${origin}/?headless=1&rig=${rig}&figure=/file${figure}`);
  for (const job of jobs ? [] : a[0].split(',')) {
    const name = job, s = scenes[name], t0 = from ?? s.from ?? 0, t1 = to ?? s.seconds, base = `${dir}/${name}${tag && '-' + tag}`, view = { scene: name, az, el, tall, y, game, yaw };
    const film = (o: object) => page.evaluate(o => (window as any).lab.film(o), { ...view, ...o }) as Promise<string[]>, save = (file: string, d: string) => (writeFileSync(file, Buffer.from(d.split(',')[1], 'base64')), file);
    const at = Array.from({ length: n }, (_, i) => t0 + ((t1 - t0) * i) / Math.max(1, n - 1)), files = (await film({ at, w: 420, h: 360, ratio: 1.5 })).map((d, i) => save(`${temp}/${i}.png`, d)), rows: string[] = [];
    for (let i = 0; i < n; i += 4) { rows.push(`${temp}/row${i}.png`); execFileSync('magick', [...files.slice(i, i + 4), '+append', rows.at(-1)!]); }
    execFileSync('magick', [...rows, '-append', '-quality', '88', base + '.jpg']);
    console.warn(base + '.jpg');
    if (!video) continue;
    const all = Array.from({ length: Math.floor((t1 - t0) * 30) }, (_, i) => t0 + i / 30);
    (await film({ at: all, w: 640, h: 480, ratio: 1.5, type: 'image/jpeg' })).forEach((d, i) => save(`${temp}/${name}${String(i).padStart(4, '0')}.jpg`, d));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${temp}/${name}%04d.jpg`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-pix_fmt', 'yuv420p', base + '.webm']);
    console.warn(base + '.webm');
  }
  if (errors.length) { console.warn('ERRORS:\n' + [...new Set(errors)].join('\n').slice(0, 3000)); process.exitCode = 1; }
} finally { await b.close(); close(); }
