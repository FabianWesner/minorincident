// Before and after, the same moment side by side, with the difference eight times as strong:
//   GPU=short node --import tsx tools/filmpack/compare.mts OUT BEFORE.glb AFTER.glb [card=etc|none, for AFTER only, or with `both`] [since=COMMIT] [gl] [shots=day:gameclose,studio:face] [pose=relax]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve } from '../filmlab/serve';

const [out, before, after, ...more] = process.argv.slice(2), set = (k: string, d: string) => more.find(m => m.startsWith(k + '='))?.slice(k.length + 1) ?? d;
const sizes: Record<string, number[]> = { game: [420, 420, 1], gameclose: [520, 520, 1], front34: [640, 960, 1], portrait: [1152, 768, 1], face: [960, 960, 1], hands: [640, 640, 2], feet: [640, 640, 2] };
/** BEFORE is drawn by the lab of this commit, so that a change of the shaders shows as well. */
const since = set('since', 'HEAD'), old = { name: 'old', setup(b: import('esbuild').PluginBuild) {
  b.onLoad({ filter: /tools\/film(lab|pack)\/\w+\.ts$/ }, ({ path }) => {
    try {
      return { loader: 'ts', contents: execFileSync('git', ['show', `${since}:tools/${path.split('/tools/')[1]}`], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }) };
    } catch { return undefined; } // not there yet: only the page of this folder asks for it
  });
} };
type Lab = Window & { lab: { shot(o: object): Promise<string> } };
mkdirSync(out, { recursive: true });
const own = resolve(dirname(fileURLToPath(import.meta.url)), 'lab'), labs = [await serve(0, own, [old]), await serve(0, own)], b = await browser([], 'short'), list = set('shots', 'day:game,day:gameclose,night:gameclose,studio:front34,studio:portrait,studio:face,studio:hands,studio:feet').split(',');
try {
  for (const [side, file, lab, card] of [['a', before, labs[0], more.includes('both') ? set('card', '') : ''], ['b', after, labs[1], set('card', '')]] as const) {
    const page = await b.newPage({ viewport: { width: 1000, height: 1000 } }), query = new URLSearchParams({ headless: '1', figure: '/file' + resolve(file), pose: set('pose', 'relax'), backend: more.includes('gl') ? 'webgl' : 'webgpu', look: set('look', 'film'), rig: 'day', gaze: '0.6', ...(card ? { card } : {}) });
    const errors = await open(page, `${lab.origin}/?${query}`);
    for (const s of list) {
      const [rig, camera] = s.split(':'), [width, height, ratio] = sizes[camera];
      const data = await page.evaluate(o => (window as unknown as Lab).lab.shot(o), { camera, rig, width, height, ratio });
      writeFileSync(`${out}/${s.replace(':', '-')}.${side}.png`, Buffer.from(data.split(',')[1], 'base64'));
    }
    console.log(side, [...new Set(errors)].length, 'errors', [...new Set(errors)][0] ?? '');
    await page.close();
  }
} finally {
  await b.close();
  for (const l of labs) l.close();
}
for (const s of list) {
  const f = `${out}/${s.replace(':', '-')}`;
  execFileSync('magick', [`${f}.a.png`, `${f}.b.png`, '-alpha', 'off', '(', '-clone', '0,1', '-compose', 'difference', '-composite', '-evaluate', 'multiply', '8', ')', '+append', `${f}.png`]);
  // Percent of the pixels that differ by more than 5 of 255 in some channel, and the mean difference.
  const far = execFileSync('magick', [`${f}.a.png`, `${f}.b.png`, '-alpha', 'off', '-compose', 'difference', '-composite', '-separate', '-evaluate-sequence', 'max', '-write', 'mpr:d', '-format', '%[fx:mean*255] ', '-write', 'info:', '-threshold', '2%', '-format', '%[fx:mean*100]', 'info:'], { encoding: 'utf8' }).split(' ').map(x => (+x).toFixed(2));
  console.log(s.padEnd(18), 'mean', far[0], ' over 5:', far[1] + ' %');
}
