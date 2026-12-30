// Faces on the running page, nothing stepped by hand: node --import tsx tools/filmmotion/life/live.mts [figure] [query]
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve } from '../../filmlab/serve';

const who = process.argv[2] ?? 'heroine', dir = '/Users/wesner/Workspace/mi-pixar/life/live';
mkdirSync(dir, { recursive: true });
const { origin, close } = await serve(0, resolve(dirname(fileURLToPath(import.meta.url)), '../page')), b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 900, height: 700 } }), errors = await open(page, `${origin}/?ratio=1&figure=${who}&${process.argv[3] ?? ''}`), files: string[] = [];
  const run = (js: string) => page.evaluate(js), shot = async (name: string) => { const f = `${dir}/${who}-${String(files.length).padStart(2, '0')}-${name}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 88 }); files.push(f); };
  await page.waitForTimeout(1500);
  for (let i = 0; i < 6; i++) { await page.waitForTimeout(900); await shot('alone'); }
  const seen = await run(`(() => { const m = lab.me.model.meshes.find(m => m.morphTargetInfluences?.length); return { weights: m.morphTargetInfluences.map(x => +x.toFixed(2)), mood: lab.me.shown.life.face.playing }; })()`);
  console.warn(JSON.stringify(seen));
  for (const e of ['happy', 'angry', 'scared', 'surprised', 'pain', 'sad']) { await run(`lab.me.shown.express('${e}', 1, Infinity)`); await page.waitForTimeout(700); await shot(e); }
  await run('lab.me.shown.express()');
  execFileSync('magick', ['montage', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', ...files, '-tile', '4x', '-geometry', '600x467+2+2', `${dir}/${who}.jpg`]);
  console.warn(`${dir}/${who}.jpg`, errors.length ? 'ERRORS: ' + [...new Set(errors)].join(' | ').slice(0, 1500) : 'no errors');
} finally { await b.close(); close(); }
