// Portraits of one figure on the play page in the three lights: node --import tsx tools/filmmotion/play/eyes.mts FOLDER FIGURE OUT.jpg
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { browser } from '../../filmlab/serve';

const [root, who, out] = process.argv.slice(2), types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
const server = createServer((req, res) => {
  const path = req.url!.split('?')[0], file = root + (path === '/' ? '/index.html' : path);
  if (!existsSync(file)) return void res.writeHead(404).end();
  res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(res);
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
  await page.waitForFunction(() => 'ready' in window, undefined, { timeout: 60000 });
  const press = (name: string) => page.getByRole('button', { name, exact: true }).first().click();
  await press(who); await page.waitForTimeout(3000); await press('Portrait'); await page.waitForTimeout(1400); await press('Hide');
  for (const l of ['Day', 'Studio', 'Night']) { await press(l); await page.waitForTimeout(700); await page.screenshot({ path: out.replace('.jpg', `-${l}.jpg`), type: 'jpeg', quality: 90 }); }
} finally { await b.close(); server.close(); }
