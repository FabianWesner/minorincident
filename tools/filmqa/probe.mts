// Asks the running page something: node --import tsx tools/filmqa/probe.mts "return (JS using qa, lab)" [build] [webgl]
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from '../filmlab/serve';
import { locked } from './children';
const [js, root = '/Users/wesner/Workspace/mi-pixar/qa/round5', backend] = process.argv.slice(2), here = dirname(fileURLToPath(import.meta.url)), types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' };
const server = createServer((q, r) => { const p = q.url!.split('?')[0], f = root + (p === '/' ? '/index.html' : p); if (!existsSync(f)) return void r.writeHead(404).end(); r.setHeader('content-type', types[extname(f)] ?? 'application/octet-stream'); createReadStream(f).pipe(r); });
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 640, height: 600 } });
  page.on('pageerror', e => console.log('ERROR', String(e)));
  await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/${backend ? '?backend=' + backend : ''}`);
  await page.waitForFunction(() => 'ready' in window, undefined, { timeout: 90000 });
  await page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 60000 });
  await page.evaluate(locked());
  for (const f of ['inpage.js', 'sections.js']) await page.evaluate(readFileSync(join(here, f), 'utf8'));
  const said = (await page.evaluate(`(async () => { const { qa, lab } = window; { ${js}
 } })()`)) as { jpg?: string };
  // A picture goes to a file: JPG=path.
  if (said?.jpg && process.env.JPG) { writeFileSync(process.env.JPG, Buffer.from(said.jpg.split(',')[1], 'base64')); delete said.jpg; }
  console.log(JSON.stringify(said, null, 1));
} finally { await b.close(); server.close(); }
