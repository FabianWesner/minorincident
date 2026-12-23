// Manual experiment evidence, using the game's headless browser pool.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { openViewer } from '../../../figurebench/viewer';
const out = process.argv[2];
if (!out) throw Error('Pass the experiment results directory');
mkdirSync(out, { recursive: true });
const { page, frame, errors, close } = await openViewer('tools/figurebench/dist/');
try {
  await frame.evaluate(() => window.bench.stop());
  for (const kit of [false, true]) {
    if (kit) await page.context().route(/\/npc\.civilian-(elderly|woman-b)\.js$/, route => {
      const file = route.request().url().split('/').pop()!;
      return route.fulfill({ contentType: 'text/javascript', body: readFileSync(out + '/packs/' + file) });
    });
    for (const key of ['npc.civilian-elderly', 'npc.civilian-woman-b', ...(kit ? ['turned.npc.civilian-elderly', 'turned.npc.civilian-woman-b'] : [])]) {
      for (const lod of kit ? ['lod0', 'lod1', 'lod2'] : ['lod0']) {
      const evidence = await frame.evaluate(async ({ key, lod }) => {
        const b = window.bench;
        await b.openFigure(b.figures.find(f => f.key === key)!, lod);
        b.stop();
        const a = b.actor();
        const rows: { name: string; floor: number[] }[] = [];
        const sheet = document.createElement('canvas');
        sheet.width = 1200; sheet.height = 300 + Math.ceil(a.clips.length / 2) * 110;
        const ctx = sheet.getContext('2d')!;
        ctx.fillStyle = '#45535b';ctx.fillRect(0, 0, sheet.width, sheet.height);
        ctx.fillStyle = 'white';ctx.font = '14px monospace';
        b.choose(0);b.seek(0);b.resize(280, 280);
        for (const [i, view] of ['full', 'face', 'hands', 'feet'].entries()) {
          b.frame(view);b.render();ctx.drawImage(b.canvas, i * 300, 0, 280, 280);
        }
        b.resize(96, 96);
        for (const [i, clip] of a.clips.entries()) {
          b.choose(i);b.frame('full');
          const x = (i % 2) * 600, y = 300 + Math.floor(i / 2) * 110;
          ctx.fillText(clip.name, x, y + 12);
          const floor: number[] = [];
          for (let j = 0; j < 6; j++) {
            b.seek(clip.seconds * j / 5);b.render();
            const bounds = a.bounds();
            if (!Number.isFinite(bounds.min.y)) throw Error('Invalid pose: ' + clip.name);
            floor.push(bounds.min.y);
            ctx.drawImage(b.canvas, x + j * 100, y + 14, 96, 96);
          }
          rows.push({ name: clip.name, floor });
        }
        return { jpg: sheet.toDataURL('image/jpeg', 0.88), rows, triangles: a.triangles };
      }, { key, lod });
      const stem = out + '/' + key + (lod === 'lod0' ? '' : '.' + lod) + (kit ? '.kit' : '.individual');
      writeFileSync(stem + '.jpg', Buffer.from(evidence.jpg.split(',')[1], 'base64'));
      writeFileSync(stem + '.json', JSON.stringify({ rows: evidence.rows, triangles: evidence.triangles }, null, 2));
      console.log(key, kit ? 'kit' : 'individual', evidence.rows.length, lod, 'clips');
      }
    }
  }
  if (errors.length) throw Error(errors.join('\n'));
} finally { await close(); }
