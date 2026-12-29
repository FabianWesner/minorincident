// Prints what the page says: npx tsx tools/filmlab/console.mts "figure=/file/x.glb&backend=webgl"
import { browser, open, serve } from './serve';
const { origin, close } = await serve();
const b = await browser();
const page = await b.newPage({ viewport: { width: 600, height: 600 } });
page.on('console', m => console.log(m.type(), m.text().slice(0, 700)));
page.on('pageerror', e => console.log('ERROR', e.message));
try {
  await open(page, `${origin}/?headless=1&${process.argv[2]}`);
  await page.evaluate(() => (window as any).lab.shot({ camera: 'face', width: 400, height: 400, ratio: 1 }));
} finally {
  await b.close();
  close();
}
