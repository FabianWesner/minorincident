// Every face shape of a figure in one picture, also mixed: node --import tsx tools/filmmotion/life/shapes.mts FIGURE.glb OUT.jpg [smile:1 blinkL:.5,open:.4 ...]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { browser, open, serve, temp as folder } from '../../filmlab/serve';

const [figure, out, ...own] = process.argv.slice(2), temp = folder('filmlife');
const { origin, close } = await serve(), b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 600, height: 600 } }), errors = await open(page, `${origin}/?headless=1&figure=/file${figure}&rig=day`);
  const names: string[] = await page.evaluate(() => (window as any).lab.report.morphs), sets = own.length ? own : ['', ...names.map(n => n + ':1')], files: string[] = [];
  for (const [i, s] of sets.entries()) {
    const url: string = await page.evaluate(async ([s, all]) => {
      const l = (window as any).lab;
      for (const n of all) l.morph(n, 0);
      for (const p of (s as string).split(',').filter(Boolean)) l.morph(p.split(':')[0], Number(p.split(':')[1]));
      return l.shot({ camera: 'face', width: 400, height: 400, ratio: 1.5 });
    }, [s, names] as [string, string[]]);
    writeFileSync(`${temp}/${i}.png`, Buffer.from(url.split(',')[1], 'base64'));
    files.push(`${temp}/${i}.png`);
  }
  const rows: string[] = [];
  for (let i = 0; i < files.length; i += 4) {
    const row = `${temp}/row${i}.png`;
    execFileSync('magick', [...files.slice(i, i + 4).flatMap((f, k) => ['(', f, '-gravity', 'southwest', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '16', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+4+4', sets[i + k] || 'neutral', ')']), '+append', row]);
    rows.push(row);
  }
  execFileSync('magick', [...rows, '-background', '#222', '-append', '-quality', '88', out]);
  if (errors.length) console.warn(errors.join('\n').slice(0, 1500));
  console.warn(out);
} finally {
  await b.close();
  close();
}
