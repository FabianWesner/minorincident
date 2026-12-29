// How long the page stands still while figures load.  GPU=short node --import tsx tools/filmpack/stall.mts FIGURE.glb .. [threads=1]
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve } from '../filmlab/serve';

const args = process.argv.slice(2), { origin, close } = await serve(0, resolve(dirname(fileURLToPath(import.meta.url)), 'stall')), b = await browser();
try {
  const page = await b.newPage(), errors = await open(page, origin), files = args.filter(a => a.endsWith('.glb')).map(f => resolve(f));
  type Stall = Window & { stall(files: string[], threads: number): Promise<Record<string, unknown>> };
  // The first round warms the page up.
  for (const round of [0, 1]) {
    const rows = await page.evaluate(([f, n]) => (window as unknown as Stall).stall(f, n), [files, round ? 0 : Number(args.find(a => a.startsWith('threads='))?.slice(8) ?? 0)] as const);
    if (round) console.table(rows);
  }
  if (errors.length) console.log(errors);
} finally {
  await b.close();
  close();
}
