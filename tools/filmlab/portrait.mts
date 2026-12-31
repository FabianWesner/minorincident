// The round portraits of the HUD, taken of the figures themselves, so that they can be renewed when a figure changes:
//   npx tsx tools/filmlab/portrait.mts                      the heroine of $MI_PIXAR/figures/heroine/heroine.glb into src/ui/portrait-f-film.webp
//   npx tsx tools/filmlab/portrait.mts FIGURE.glb OUT.webp [--rig day] [--camera turn340] [--morph smile:0.85,browDown:0.25] [--crop 0.31] [--gaze 0.6] [--size 320]
// Behind her lies the warm yellow of the old picture, brighter around the head; nothing else is in it.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { browser, open, serve } from './serve';

const args = process.argv.slice(2);
const opt = (name: string, d: string) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? d : args.splice(i, 2)[1];
};
const rig = opt('rig', 'day'),
  camera = opt('camera', 'turn340'),
  morph = opt('morph', 'smile:0.85,browDown:0.25'),
  crop = opt('crop', '0.31'),
  size = Number(opt('size', '320')),
  gaze = opt('gaze', '0.6');
const [figure = join(process.env.MI_PIXAR ?? '../mi-pixar', 'figures/heroine/heroine.glb'), out = 'src/ui/portrait-f-film.webp'] = args.map(a => resolve(a));
if (!existsSync(figure)) throw Error(`no figure at ${figure}: set MI_PIXAR or name one`);
const { origin, close } = await serve(),
  b = await browser([], 'short'),
  dir = mkdtempSync(join(tmpdir(), 'portrait-'));
try {
  const page = await b.newPage({ viewport: { width: 800, height: 800 } });
  const errors = await open(page, `${origin}/?${new URLSearchParams({ headless: '1', figure: '/file' + figure, pose: 'relax', look: 'film', rig, morph, crop, gaze })}`);
  const data = await page.evaluate(
    async ({ camera, rig, wide }) => {
      const w = window as unknown as { lab: { use(rig: string): void; shot(o: object): Promise<string> }; stage: Record<'near' | 'far', { value: { set(c: string): { multiplyScalar(k: number): void } } }> };
      w.lab.use(rig);
      // The tone curve takes some of it back.
      w.stage.near.value.set('#ffc56e').multiplyScalar(2.3);
      w.stage.far.value.set('#ff9d2f').multiplyScalar(1.9);
      return w.lab.shot({ camera, width: wide, height: wide, ratio: 2 });
    },
    { camera, rig, wide: 2 * size },
  );
  if (errors.length) throw Error([...new Set(errors)].join('\n').slice(0, 2000));
  const png = join(dir, 'portrait.png');
  writeFileSync(png, Buffer.from(data.split(',')[1], 'base64'));
  execFileSync('magick', [png, '-resize', `${size}x${size}`, '-unsharp', '0x0.6+0.5+0', '-define', 'webp:method=6', '-quality', '88', out]);
  console.log(out);
} finally {
  await b.close();
  close();
  rmSync(dir, { recursive: true, force: true });
}
