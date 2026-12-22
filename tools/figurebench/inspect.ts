// npx tsx tools/figurebench/inspect.ts [start] [end] [lod0|lod1|lod2]
import { writeFileSync, mkdirSync } from 'node:fs';
import { openViewer } from './viewer';
import { figures } from './catalog';
const [start = '0', end = String(figures.length), lod = 'lod0'] = process.argv.slice(2);
const out = 'test-results/figurebench/' + lod + (process.env.QUICK ? '-smoke' : '');
mkdirSync(out, { recursive: true });
const { page, frame, errors, close } = await openViewer('tools/figurebench/dist/');
try {
  await page.screenshot({ path: out + '/viewer.png' });
  await frame.evaluate(() => window.bench.stop());
  for (let i = Number(start); i < Math.min(Number(end), figures.length); i++) {
    await frame.evaluate(openAndCheck, { i, lod });
    const result = await frame.evaluate(capture, { i, quick: !!process.env.QUICK });
    const base = out + '/' + String(i).padStart(3, '0');
    writeFileSync(base + '.jpg', Buffer.from(result.jpg.split(',')[1], 'base64'));
    writeFileSync(base + '.json', JSON.stringify(result.report));
    console.log(i, figures[i].key, result.report.rows.length, errors.length);
    if (errors.length) throw Error(errors[0].slice(0, 300));
  }
  if (lod === 'lod0' && start === '0' && !process.env.QUICK) {
    const evidence = await frame.evaluate(comparisons);
    writeFileSync(out + '/comparisons.jpg', Buffer.from(evidence.split(',')[1], 'base64'));
  }
  if (errors.length) throw Error(errors[0]);
} finally {
  await close();
}

function capture({ i, quick }: { i: number; quick: boolean }) {
  const bench = window.bench;
  const actor = bench.actor(),
    image = actor.texture.image as HTMLImageElement;
  const gait = actor.clips.find(
    c =>
      c.name ===
      (bench.figures[i].id === 'inf.crawler'
        ? 'crawl'
        : bench.figures[i].turned || bench.figures[i].id.startsWith('inf.')
          ? 'shamble'
          : bench.figures[i].id.startsWith('npc.')
            ? 'npc-walk'
            : bench.figures[i].group === 'Companions'
              ? 'corgi-walk'
              : 'walk'),
  );
  const contacts: number[][] = [];
  if (gait && !quick) {
    bench.choose(actor.clips.indexOf(gait));
    for (let step = 0; step <= Math.ceil(gait.seconds * 60); step++) {
      const t = Math.min(step / 60, gait.seconds);
      bench.seek(t);
      const points = [t];
      for (const region of [/^(footL|pawFL)$/, /^(footR|pawFR)$/]) {
        const b = actor.bounds(region);
        points.push(Math.round(((b.min.x + b.max.x) / 2 + t * (gait.speed ?? 0)) * 1000), Math.round(b.min.y * 1000));
      }
      contacts.push(points);
    }
  }
  const report = {
    gait: gait?.name,
    contacts,
    key: bench.figures[i].key,
    width: image.width,
    height: image.height,
    triangles: actor.triangles,
    rows: [] as { name: string; seconds: number; floor: number[]; top: number[] }[],
  };
  const sheet = document.createElement('canvas'),
    ctx = sheet.getContext('2d')!;
  const clips = quick ? actor.clips.slice(0, 1) : actor.clips;
  const n = Math.ceil(clips.length / 3);
  sheet.width = 1440;
  sheet.height = 252 + 88 * n;
  const bg = '#45535b';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = 'white';
  ctx.font = '16px monospace';
  ctx.fillText(i + '   ' + report.key + '    ' + report.triangles + ' triangles    ' + image.width + ' × ' + image.height, 10, 20);
  bench.resize(360, 360);
  bench.choose(0);
  for (const [j, v] of ['full', 'face', 'hands', 'feet', 'full', 'full'].entries()) {
    bench.frame(v);
    if (j === 4 || j === 5) {
      const p = bench.camera.position,
        c = bench.controls.target;
      p.sub(c)
        .applyAxisAngle(bench.camera.up, j === 4 ? -1.95 : Math.PI)
        .add(c);
      bench.controls.update();
    }
    bench.render();
    ctx.drawImage(bench.canvas, j * 240, 25, 226, 226);
  }
  bench.resize(144, 144);
  for (const [k, c] of clips.entries()) {
    bench.choose(k);
    const x = Math.floor(k / n) * 480,
      y = 252 + (k % n) * 88;
    const row = { ...c, floor: [] as number[], top: [] as number[] };
    const bounds = actor.bounds();
    const times = [0, 0.2, 0.4, 0.6, 0.8, 1].map(f => f * c.seconds);
    for (const t of times) {
      bench.seek(t);
      const b = actor.bounds();
      bounds.union(b);
      if (!Number.isFinite(b.min.y)) throw Error('Invalid pose ' + c.name);
      row.floor.push(Math.round(b.min.y * 1000));
      row.top.push(Math.round(b.max.y * 1000));
    }
    report.rows.push(row);
    bench.frame('full', bounds);
    ctx.font = '13px monospace';
    ctx.fillText(c.name + '  ' + c.seconds.toFixed(2) + 's', x + 6, y + 13);
    for (const [j, t] of times.entries()) {
      bench.seek(t);
      bench.render();
      ctx.drawImage(bench.canvas, x + 6 + j * 78, y + 15, 72, 72);
    }
  }
  return { jpg: sheet.toDataURL('image/jpeg', 0.9), report };
}

async function openAndCheck({ i, lod }: { i: number; lod: string }) {
  const b = window.bench;
  const figure = b.figures[i];
  await b.openFigure(figure, lod);
  const key = figure.key;
  // Exercise the same controls a reviewer uses, including each evidence link.
  const buttons = document.querySelectorAll<HTMLButtonElement>('#report button');
  if (!buttons.length) throw Error('Missing review for ' + key);
  for (const button of buttons) {
    button.click();
    if (!button.textContent?.includes(document.getElementById('clock')!.textContent!.split(' / ')[0] + ' s'))
      throw Error('Wrong inspection time');
  }
}

// Hold framing and time fixed across portrait toggles and single-frame steps.
async function comparisons() {
  const b = window.bench;
  const sheet = document.createElement('canvas'),
    ctx = sheet.getContext('2d')!;
  sheet.width = 1152;
  sheet.height = 888;
  ctx.fillStyle = '#45535b';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = 'white';
  ctx.font = '16px monospace';
  b.resize(480, 480);
  const subjects = ['inf.alpha', 'turned.npc.brother', 'turned.npc.lab-guard'];
  for (const [j, key] of subjects.entries()) {
    await b.openFigure(b.figures.find(f => f.key === key)!, 'lod0');
    b.frame('face');
    for (const on of [false, true]) {
      const toggle = document.getElementById('expression') as HTMLInputElement;
      if (toggle.checked !== on) toggle.click();
      const x = j * 384,
        y = on ? 323 : 0;
      ctx.fillText(key + ' · ' + (on ? 'on' : 'off'), x + 10, y + 20);
      b.render();
      ctx.drawImage(b.canvas, 0, 90, 480, 390, x + 8, y + 26, 368, 296);
    }
  }
  const worker = b.figures.find(f => f.id === 'inf.construction-worker')!;
  await b.openFigure(worker, 'lod0');
  b.choose(b.actor().clips.findIndex(c => c.name === 'shamble'));
  b.seek(22 / 60);
  b.frame('feet');
  for (let i = 0; i < 5; i++) {
    b.seek((22 + i) / 60);
    b.render();
    ctx.fillText('Shamble · ' + ((22 + i) / 60).toFixed(3) + ' s', i * 230 + 10, 672);
    ctx.drawImage(b.canvas, i * 230 + 8, 680, 208, 208);
  }
  return sheet.toDataURL('image/jpeg', 0.93);
}
