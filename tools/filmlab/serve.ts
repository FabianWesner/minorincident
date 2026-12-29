// Bundles the page in memory and serves it with any local figure.
import { build, type Plugin } from 'esbuild';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import { hold, type Kind } from './gpu';
import { pixar } from './root';

const here = dirname(fileURLToPath(import.meta.url)), repo = resolve(here, '../..');
export const out = process.env.FILMLAB_OUT ?? pixar + '/lab';
export async function serve(port = 0, page = here, plugins: Plugin[] = []) {
  // In memory: runs that shared a folder on disk got each other's page.
  const { outputFiles } = await build({
    entryPoints: [page + '/main.ts'], bundle: true, format: 'esm', splitting: true, target: 'es2022', outdir: '/', write: false, minify: false, logLevel: 'error',
    absWorkingDir: repo, plugins,
    define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true', 'import.meta.env.BASE_URL': '"/"', MI_PIXAR: JSON.stringify(pixar) },
  });
  const bundle = new Map(outputFiles.map(f => [f.path, f.contents]));
  const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url!.split('?')[0]);
    const built = bundle.get(path);
    if (built) return void res.setHeader('content-type', types[extname(path)] ?? 'application/octet-stream').end(built);
    // /file/<absolute path> is any local file, /assets the game's public folder.
    const file = path.startsWith('/file/') ? path.slice(5) : path.startsWith('/assets/') ? repo + '/public' + path : path === '/' ? page + '/index.html' : '';
    if (!existsSync(file)) return void res.writeHead(404).end();
    res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
    createReadStream(file).pipe(res);
  });
  await new Promise<void>(r => server.listen(port, '127.0.0.1', r));
  return { origin: 'http://127.0.0.1:' + (server.address() as { port: number }).port, close: () => server.close() };
}
/** A new folder for the pictures of this run; it goes when the process ends, on errors and signals too. */
export function temp(name: string) {
  const dir = mkdtempSync(`/private/tmp/claude-501/${name}-${process.pid}-`);
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(s, () => process.exit(130));
  return dir;
}
/** Waits for its turn at the GPU (gpu.ts) and keeps it until the browser is closed. `kind`: short for a few pictures, long for sweeps of many minutes; GPU=short|long before the script says it as well. */
export async function browser(extra: string[] = [], kind?: Kind) {
  const release = await hold(kind);
  try {
    const b = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...extra] });
    b.on('disconnected', release);
    return b;
  } catch (e) {
    release();
    throw e;
  }
}
export async function open(page: Page, url: string) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e.stack ?? e)));
  page.on('console', m => {
    if (m.type() === 'error' || /WGSL|GLSL|WebGL: INVALID|GL_INVALID|Invalid|THREE/.test(m.text())) errors.push(m.text().slice(0, 1500));
  });
  await page.addInitScript('globalThis.__name = f => f');
  await page.goto(url);
  await page.waitForFunction(() => 'lab' in window || 'failed' in window, undefined, { timeout: 60000 }).catch(() => errors.push('page did not start'));
  if (errors.length) console.error([...new Set(errors)].join('\n').slice(0, 6000));
  return errors;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await serve(Number(process.argv[2] ?? 4410));
  console.log(`${s.origin}/?figure=/file/ABSOLUTE.glb&rig=studio|day|night&camera=front34&pose=bind|relax|idle|CLIP@0.4`);
}
