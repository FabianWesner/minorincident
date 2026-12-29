// Frame time at 1920x1080 on this Mac: npx tsx tools/filmlab/cost.mts [N=40] [figure.glb] [lod1.glb]
// With a lod1 the crowd is that file; the near figure stands in front.
import { writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { browser, open, out, serve } from './serve';
const n = Number(process.argv[2] ?? 40), figure = process.argv[3] ?? out + '/test/cost.glb';
const far = process.argv[4];
const alpha = '/Users/wesner/Workspace/minorincident/.claude/worktrees/pixar/public/assets/models/skinned/skin.inf.alpha';
const real: [string, Record<string, string>, string | null, string?][] = [
  ['heroine alone, film', { figure, look: 'film' }, null],
  ['a0 today: 9k figures, palette material, game passes', { figure: alpha + '.glb', albedo: alpha + '.lod0.webp', look: 'game' }, 'palette'],
  ['l  lod1 crowd, crowd material, heroine full', { figure, look: 'film' }, 'crowd', far],
  ['l- same without ambient occlusion', { figure, look: 'film', ao: '0' }, 'crowd', far],
  ['f  lod1 crowd, film materials, heroine full', { figure, look: 'film' }, 'film', far],
  ['n  near models as crowd, crowd material', { figure, look: 'film' }, 'crowd'],
];
const cases: typeof real = far ? real : [
  ['heroine alone, film', { figure, look: 'film' }, null],
  ['a0 today: 9k figures, palette material, game passes', { figure: alpha + '.glb', albedo: alpha + '.lod0.webp', look: 'game' }, 'palette'],
  ['a  new 30k figures, palette material, game passes', { figure, look: 'game', albedo: alpha + '.lod0.webp' }, 'palette'],
  ['b  new 30k figures, full film materials', { figure, look: 'film' }, 'film'],
  ['c  new 30k figures, crowd material, heroine full', { figure, look: 'film' }, 'crowd'],
  ['c- same without ambient occlusion', { figure, look: 'film', ao: '0' }, 'crowd'],
];
const { origin, close } = await serve();
const b = await browser(['--disable-frame-rate-limit', '--disable-gpu-vsync']);
const rows: Record<string, unknown>[] = [];
try {
  for (const round of [1, 2, 3])
    for (const [name, o, kind, other] of cases) {
      const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
      const query = new URLSearchParams({ headless: '1', rig: 'day', id: 'cost', ...o, figure: '/file' + o.figure, ...(o.albedo && { albedo: '/file' + o.albedo }) });
      const errors = await open(page, `${origin}/?${query}`);
      const made = kind ? await page.evaluate(([n, k, u]) => (window as any).lab.copies(n, k, u), [n, kind, other && '/file' + other] as const) : await page.evaluate(() => (window as any).lab.copies(0, 'film'));
      for (const camera of ['game', 'gameclose']) {
        const r = await page.evaluate(c => (window as any).lab.measure(c), camera);
        rows.push({ round, name, camera, ...r, ...made, load: +loadavg()[0].toFixed(1) });
        console.log(JSON.stringify(rows.at(-1)));
      }
      if (round === 1) await page.screenshot({ path: `${out}/cost-${far ? 'heroine-' : ''}${name.slice(0, 2).trim()}.png` });
      if (errors.length) console.error(name, [...new Set(errors)].join('\n').slice(0, 1500));
      await page.close();
    }
} finally {
  await b.close();
  close();
}
writeFileSync(out + (far ? '/cost-heroine.json' : '/cost.json'), JSON.stringify(rows, null, 1));

// Best of the rounds, beside the first case.
for (const [name] of cases) {
  const own = rows.filter(r => r.name === name), at = (c: string) => Math.min(...own.filter(r => r.camera === c).map(r => r.ms as number));
  console.log(name.padEnd(56), at('game').toFixed(1), at('gameclose').toFixed(1), 'ms', JSON.stringify(own[0].memory), own[0].triangles, 'triangles', own[0].draws, 'draws');
}
