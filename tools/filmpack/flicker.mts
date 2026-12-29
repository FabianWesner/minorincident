// Does the grain of the cloth flicker while a figure moves? Consecutive pictures of a recorded motion with a camera that stays put, before and after:
// how far a point of the figure jumps away from the middle of the picture before and the one after. Moving edges do so in both; more in AFTER is flicker.
//   GPU=short node --import tsx tools/filmpack/flicker.mts OUT BEFORE.glb AFTER.glb CLIP [azimuth=1.1] [tall=1.75] [frames=24]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve } from '../filmlab/serve';

const [out, before, after, clip, ...more] = process.argv.slice(2), set = (k: string, d: number) => Number(more.find(m => m.startsWith(k + '='))?.slice(k.length + 1) ?? d), n = set('frames', 24), side = 520;
type Lab = Window & { lab: { film(o: object): Promise<{ frames: string[] }> } };
mkdirSync(out, { recursive: true });
const lab = await serve(0, resolve(dirname(fileURLToPath(import.meta.url)), 'lab')), b = await browser([], 'short');
try {
  const jumps: Float32Array[] = [];
  for (const [name, file] of [['before', before], ['after', after]]) {
    const page = await b.newPage({ viewport: { width: 1000, height: 1000 } }), errors = await open(page, `${lab.origin}/?${new URLSearchParams({ headless: '1', figure: '/file' + resolve(file), backend: 'webgpu', look: 'film', rig: 'day' })}`);
    const { frames } = await page.evaluate(o => (window as unknown as Lab).lab.film(o), { clip, at: Array.from({ length: n }, (_, i) => 0.2 + i / 60), azimuth: set('azimuth', 1.1), tall: set('tall', 1.75), width: side, height: side, ratio: 1 });
    const grey = frames.map((f, i) => {
      const at = `${out}/${name}-${String(i).padStart(2, '0')}.png`;
      writeFileSync(at, Buffer.from(f.split(',')[1], 'base64'));
      return execFileSync('magick', [at, '-colorspace', 'gray', '-depth', '8', 'gray:-'], { maxBuffer: 1e8 });
    });
    const jump = new Float32Array(side * side);
    for (let t = 1; t < n - 1; t++) for (let i = 0; i < jump.length; i++) jump[i] += Math.abs(grey[t][i] - (grey[t - 1][i] + grey[t + 1][i]) / 2) / (n - 2);
    jumps.push(jump);
    console.log(name, errors.length, 'errors');
    await page.close();
  }
  const [x, y] = jumps, on: number[] = [];
  for (let i = 0; i < x.length; i++) if (x[i] > 0.02 || y[i] > 0.02) on.push(i);
  const tell = (j: Float32Array) => { const s = on.map(i => j[i]).sort((a, b) => a - b), at = (f: number) => s[Math.floor(s.length * f)].toFixed(2); return `mean ${(s.reduce((a, b) => a + b, 0) / s.length).toFixed(3)}, half under ${at(0.5)}, 95 % under ${at(0.95)}, 99 % under ${at(0.99)} of 255`; };
  console.log(`moving points: ${on.length}\nbefore: ${tell(x)}\nafter:  ${tell(y)}`);
  const strong = Buffer.concat(jumps.map(j => Buffer.from(Uint8Array.from(j, v => Math.min(255, v * 12)))));
  writeFileSync(`${out}/jumps.gray`, strong);
  execFileSync('magick', ['-size', `${side}x${side * 2}`, '-depth', '8', `gray:${out}/jumps.gray`, `${out}/jumps.png`]);
} finally {
  await b.close();
  lab.close?.();
}
