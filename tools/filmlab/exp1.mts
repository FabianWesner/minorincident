// Experiment 1: today's figures, once with the game's look and once with the film materials and light, at the same cameras.
//   npx tsx tools/filmlab/exp1.mts [courier civilian bathrobe alpha]
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { browser, open, serve } from './serve';
const skins = '/Users/wesner/Workspace/minorincident/.claude/worktrees/pixar/public/assets/models/skinned/', shots = '/Users/wesner/Workspace/mi-pixar/shots', work = shots + '/exp1';
mkdirSync(work, { recursive: true });
const figures: Record<string, [id: string, pose: string]> = {
  courier: ['skin.courier.trellis', 'idle@0.5'], civilian: ['skin.civilian-man-b', 'idle@0.5'], bathrobe: ['skin.inf.bathrobe-neighbor', 'infected-idle@0.5'], alpha: ['skin.inf.alpha', 'infected-idle@0.5'],
};
const cams = [['front34', 480, 720, 2], ['face', 720, 720, 2], ['gameclose', 480, 720, 1]] as const;
const font = '/System/Library/Fonts/Supplemental/Arial.ttf';
const { origin, close } = await serve();
const b = await browser();
try {
  for (const name of process.argv[2] ? process.argv.slice(2) : Object.keys(figures)) {
    const [id, pose] = figures[name];
    const albedo = `${skins}${id}.lod0.webp`;
    const rows: string[] = [];
    for (const rig of ['day', 'night'])
      for (const look of ['game', 'film']) {
        const page = await b.newPage({ viewport: { width: 1000, height: 1000 } });
        const query = new URLSearchParams({ headless: '1', figure: `/file${skins}${id}.glb`, albedo: '/file' + albedo, pose, look, rig, id });
        if (look === 'film') query.set('split', name);
        const errors = await open(page, `${origin}/?${query}`);
        if (look === 'film' && rig === 'day') console.log(name, JSON.stringify(await page.evaluate(() => (window as any).lab.report.split)));
        const cells: string[] = [];
        for (const [camera, width, height, ratio] of cams) {
          const data = await page.evaluate(o => (window as any).lab.shot(o), { camera, width, height, ratio });
          const file = `${work}/${name}-${rig}-${look}-${camera}.png`;
          writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
          cells.push(file);
        }
        if (errors.length) console.error(name, look, rig, [...new Set(errors)].join('\n').slice(0, 1500));
        await page.close();
        const row = `${work}/.${name}-${rows.length}.png`;
        execFileSync('magick', [...cells, '+append', '-font', font, '-pointsize', '26', '-fill', 'white', '-undercolor', '#000a', '-gravity', 'northwest', '-annotate', '+8+8', look === 'game' ? ` today (${rig}) ` : ` film materials and light, same mesh and picture (${rig}) `, row]);
        rows.push(row);
      }
    execFileSync('magick', ['(', rows[0], rows[1], '+append', ')', '(', rows[2], rows[3], '+append', ')', '-append', '-quality', '88', `${shots}/exp1-${name}.jpg`]);
    console.log(`${shots}/exp1-${name}.jpg`);
  }
} finally {
  await b.close();
  close();
}
