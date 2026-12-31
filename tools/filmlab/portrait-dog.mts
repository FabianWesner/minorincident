// The dog's round portrait of the HUD, taken in Scene Lab: the game gives her her face and her tongue, the bare model has neither.
//   npx tsx tools/filmlab/portrait-dog.mts BUILD OUT.webp [--radius 1.05] [--azimuth 116] [--polar 101.5] [--height 0.38] [--size 320]
// BUILD: a folder with a build that has the test hooks (VITE_QA_HOOKS=1) and the public files, or several with commas.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import type { SceneSpec } from '../../src/debug/scenelab/spec';
import { browser } from './serve';

const args = process.argv.slice(2);
const opt = (name: string, d: number) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? d : Number(args.splice(i, 2)[1]);
};
const radius = opt('radius', 1.05),
  azimuth = opt('azimuth', 116),
  polar = opt('polar', 101.5),
  height = opt('height', 0.38),
  size = opt('size', 320);
const [build, out] = args;
if (!build || !out) throw Error('portrait-dog.mts BUILD OUT.webp');
const folders = build.split(',').map(d => resolve(d));
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = createServer((request, response) => {
  const path = decodeURIComponent(request.url!.split('?')[0]),
    file = path.includes('..') ? undefined : folders.map(d => join(d, path === '/' ? 'index.html' : path)).find(f => existsSync(f) && statSync(f).isFile());
  if (!file) return void response.writeHead(404).end();
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
const scene: SceneSpec = {
  name: 'portrait-dog',
  ground: 'sidewalk',
  size: 40,
  time: 'midday',
  // She stays where the courier is.
  actors: [{ id: 'courier', kind: 'courier', at: [1.6, -2.4], yaw: 0 }, { id: 'corgi', kind: 'corgi', at: [0, 0], yaw: 0 }],
  camera: { mode: 'orbit', target: [0.22, height, 0], radius, azimuth, polar, spin: 0 },
  frames: 90,
} as SceneSpec;
const b = await browser([], 'short'),
  dir = mkdtempSync(join(tmpdir(), 'portrait-'));
try {
  const page = await b.newPage({ viewport: { width: 2 * size, height: 2 * size } });
  await page.addInitScript('globalThis.__name = f => f');
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?film&test=1&scenelab=1&renderer=webgpu&quality=high&audio=muted&dpr=1`);
  await page.waitForFunction(() => !!window.__SS__ && !!window.__SCENE__, undefined, { timeout: 60000 });
  await page.evaluate(async spec => {
    await window.__SS__!.ready;
    window.__SS__!.pause();
    await window.__SCENE__!.load(spec);
    await window.__SCENE__!.step(90);
    await window.__SCENE__!.ready();
  }, scene);
  const png = join(dir, 'portrait.png');
  await page.screenshot({ path: png });
  // From low down only the sky is behind her, and a leaf now and then. It becomes the mint of the frame (ui.css).
  const mask = join(dir, 'mask.png'),
    // Both corners, and the glow above her head.
    sky = ['0,0', `${2 * size - 1},0`, `${size},${Math.round(size / 3)}`].flatMap(at => ['-draw', `color ${at} floodfill`]);
  execFileSync('magick', [png, '-fuzz', '9%', '-fill', '#ff00ff', ...sky, '-fuzz', '0%', '-fill', 'white', '+opaque', '#ff00ff', '-fill', 'black', '-opaque', '#ff00ff', '-define', 'connected-components:area-threshold=6000', '-define', 'connected-components:mean-color=true', '-connected-components', '8', '-morphology', 'Erode', 'Disk:1', '-blur', '0x0.8', mask]);
  execFileSync('magick', [png, mask, '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', '-compose', 'Over', '-background', '#87ddce', '-flatten', '-gamma', '1.3', '-modulate', '104,120', png]);
  execFileSync('magick', [png, '-resize', `${size}x${size}`, '-unsharp', '0x0.6+0.5+0', '-define', 'webp:method=6', '-quality', '88', resolve(out)]);
  console.log(resolve(out));
} finally {
  await b.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
