// Opens a built workbench in the shared headless browser, sandboxed as the hosted page is.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { launchBrowser, poolEndpoint } from '../browser-pool/client';
import type { Actor } from './actors';
import type { Figure } from './catalog';
import type { Box3, PerspectiveCamera } from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
type Bench = {
  stop(): void;
  figures: Figure[];
  openFigure(f: Figure, lod: string): Promise<void>;
  choose(i: number): void;
  actor(): Actor;
  frame(v: string, b?: Box3): void;
  resize(w: number, h: number): void;
  render(): void;
  seek(t: number): void;
  /** Play on by some seconds, over the end of a loop. */
  advance(dt: number): void;
  canvas: HTMLCanvasElement;
  camera: PerspectiveCamera;
  controls: OrbitControls;
};
declare global {
  interface Window {
    bench: Bench;
  }
}
export async function openViewer(dist: string) {
  const server = createServer((req, res) => {
    const file = req.url!.split('?')[0].slice(1) || 'index.html';
    if (file === 'sandbox') {
      res.setHeader('content-type', 'text/html');
      res.end('<style>*{margin:0;border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts" src="./index.html"></iframe>');
      return;
    }
    if (!/^[a-z0-9.-]+$/.test(file)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const data = readFileSync(dist + file);
      res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  if (!(await poolEndpoint())) throw Error('Requires browser pool');
  const browser = await launchBrowser({ headless: true, args: ['--use-angle=metal'] });
  const close = async () => {
    await browser.close();
    server.close();
  };
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
    const context = await browser.newContext({ viewport: { width: 1360, height: 850 } });
    const errors: string[] = [];
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/') || url.startsWith('https://cdn.jsdelivr.net/')) return route.continue();
      errors.push('blocked ' + url);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', err => {
      errors.push(String(err));
      console.error(err.stack);
    });
    page.on('console', msg => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
        console.error(msg.text().slice(0, 1200));
      }
    });
    // esbuild names the local functions of code passed to evaluate().
    await page.addInitScript('globalThis.__name = f => f');
    await page.goto(origin + '/sandbox');
    const frame = page.frames()[1];
    await frame.waitForFunction(() => !!window.bench, undefined, { timeout: 60000 });
    return { page, frame, errors, close };
  } catch (e) {
    await close();
    throw e;
  }
}
