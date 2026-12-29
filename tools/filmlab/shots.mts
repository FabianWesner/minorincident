// All standard pictures of a figure and a contact sheet:
//   npx tsx tools/filmlab/shots.mts FIGURE.glb OUTDIR [--rig studio,day,night] [--pose relax] [--only face,eyes] [--backend webgl] [--albedo x.webp] [--look film|game|crowd] [--morph smile:1]
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { browser, open, serve } from './serve';

const args = process.argv.slice(2);
const opt = (name: string, d = '') => {
  const i = args.indexOf('--' + name);
  return i < 0 ? d : args.splice(i, 2)[1];
};
const list = opt('rig', 'studio,day,night').split(','), pose = opt('pose', 'bind'), only = opt('only').split(',').filter(Boolean),
  backend = opt('backend', 'webgpu'), albedo = opt('albedo'), look = opt('look', 'film'), morph = opt('morph'), split = opt('split'), scale = Number(opt('scale', '1'));
const weaves = opt('weaves'), eyes = opt('eyes');
const cut = opt('cut'), part = opt('part'), crop = opt('crop'), gaze = opt('gaze'); // gaze: 0..1, eye joints turn towards the camera in portrait and face; crop: share of the height in the portrait (0.352)
const [figure, dir] = args.map(a => resolve(a));
if (!figure || !dir) throw Error('shots.mts FIGURE.glb OUTDIR');
mkdirSync(dir, { recursive: true });
const started = Date.now(), name = basename(figure).replace(/\.glb$/, '');
type Shot = [camera: string, w: number, h: number, ratio: number];
const turns = only.filter(x => x.startsWith('turn')).map(x => [x, 640, 640, 2] as unknown as Shot); // --only turn0,turn45,turn0t-25: any side, head bent by t degrees
const studio: Shot[] = [...turns, ['front34', 640, 960, 2], ['front', 640, 960, 2], ['side', 640, 960, 2], ['back', 640, 960, 2], ['portrait', 1152, 768, 2], ['face', 960, 960, 2], ['eyes', 960, 640, 2], ['bent', 640, 640, 2], ['hands', 640, 640, 2], ['feet', 640, 640, 2]];
const level: Shot[] = [...turns, ['front34', 640, 960, 2], ['portrait', 1152, 768, 2], ['face', 960, 960, 2], ['gameclose', 520, 520, 1], ['game', 520, 520, 1]];
const { origin, close } = await serve();
const b = await browser([], 'short');
try {
  const page = await b.newPage({ viewport: { width: 1000, height: 1000 } });
  const query = new URLSearchParams({ headless: '1', figure: '/file' + figure, pose, backend, look, rig: list[0], id: name });
  if (albedo) query.set('albedo', '/file' + resolve(albedo));
  if (morph) query.set('morph', morph);
  if (split) query.set('split', split);
  if (weaves) query.set('weaves', weaves);
  if (eyes) query.set('eyes', eyes);
  if (cut) query.set('cut', cut);
  if (part) query.set('part', part);
  if (crop) query.set('crop', crop);
  if (gaze) query.set('gaze', gaze);
  const errors = await open(page, `${origin}/?${query}`);
  console.log(JSON.stringify(await page.evaluate(() => (window as any).lab.report), null, 1));
  const files: Record<string, string> = {};
  for (const rig of list)
    for (const [camera, w, h, ratio] of rig === 'studio' ? studio : level) {
      if (only.length && !only.includes(camera)) continue;
      const data = await page.evaluate(o => (window as any).lab.shot(o), { camera, rig, width: Math.round(w * scale), height: Math.round(h * scale), ratio });
      const file = `${dir}/${name}-${rig}-${camera}.png`;
      writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
      files[`${rig} ${camera}`] = file;
    }
  if (errors.length) {
    console.error('ERRORS, the pictures are not to be trusted:\n' + [...new Set(errors)].join('\n').slice(0, 3000));
    process.exitCode = 1;
  }
  // Contact sheet: one row per rig, every picture at the same height.
  const rows = list.map((rig, i) => {
    const row = `${dir}/.row${i}.png`, own = Object.entries(files).filter(([k]) => k.startsWith(rig + ' '));
    if (!own.length) return '';
    execFileSync('magick', [...own.flatMap(([k, f]) => ['(', f, '-resize', 'x520', '-gravity', 'south', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '18', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+0+6', ` ${k} `, ')']), '+append', row]);
    return row;
  }).filter(Boolean);
  execFileSync('magick', [...rows, '-background', '#222', '-append', '-resize', '3000x>', '-quality', '88', `${dir}/${name}-sheet.jpg`]);
  console.log(`${dir}/${name}-sheet.jpg  ${Object.keys(files).length} pictures in ${((Date.now() - started) / 1000).toFixed(0)} s`);
} finally {
  await b.close();
  close();
}
