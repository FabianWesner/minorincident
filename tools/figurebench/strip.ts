// Dense strips of a movement. The camera keeps up with the figure; coloured marks stand still on the floor every 25 cm:
//   npx tsx tools/figurebench/strip.ts <out.jpg> [--dist <folder>]… <figure key>[@lod2]:<clip>[:from:to[:frames]] …
// One row per request; with several --dist folders each request is drawn once per build, so before stands above after.
import { writeFileSync } from 'node:fs';
import { figures } from './catalog';
import { openViewer } from './viewer';

const args = process.argv.slice(2);
const dists: string[] = [];
for (let i; (i = args.indexOf('--dist')) >= 0; ) dists.push(args.splice(i, 2)[1].replace(/\/?$/, '/'));
if (!dists.length) dists.push('tools/figurebench/dist/');
const [out, ...requests] = args;
const rows: string[][] = requests.map(() => []);
for (const dist of dists) {
  const { frame, close } = await openViewer(dist);
  try {
    await frame.evaluate(() => window.bench.stop());
    for (const [i, request] of requests.entries()) {
      const [figure, clip, from, to, count] = request.split(':'),
        [key, tier = 'lod0'] = figure.split('@');
      rows[i].push(
        await frame.evaluate(strip, {
          i: figures.findIndex(f => f.key === key),
          tier: tier as 'lod0' | 'lod2',
          clip,
          from: Number(from ?? 0),
          to: Number(to ?? 0),
          count: Number(count ?? 12),
        }),
      );
    }
    if (dist === dists.at(-1)) {
      const jpg = await frame.evaluate(stack, rows.flat());
      writeFileSync(out, Buffer.from(jpg.split(',')[1], 'base64'));
    }
  } finally {
    await close();
  }
}

type Request = { i: number; tier: 'lod0' | 'lod2'; clip: string; from: number; to: number; count: number };
async function strip({ i, tier, clip, from, to, count }: Request) {
  const { bench } = window;
  const f = bench.figures[i];
  await bench.openFigure(f, tier);
  bench.stop();
  const actor = bench.actor(),
    index = actor.clips.findIndex(c => c.name === clip);
  if (index < 0) throw Error(f.key + ' has no ' + clip);
  const end = to || actor.clips[index].seconds,
    times = Array.from({ length: count }, (_, n) => from + ((end - from) * n) / (count - 1));
  const w = 1800 / count,
    h = 200;
  const canvas = document.createElement('canvas');
  canvas.width = 1800;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  bench.resize(w, h);
  bench.choose(index);
  const low = [Infinity, Infinity],
    high = [-Infinity, -Infinity];
  const way = () => actor.way?.() ?? 0;
  for (const t of times) {
    bench.seek(t);
    const box = actor.bounds();
    low[0] = Math.min(low[0], box.min.x);
    high[0] = Math.max(high[0], box.max.x);
    high[1] = Math.max(high[1], box.max.y);
  }
  const { camera } = bench;
  // The camera keeps up with the figure; the floor marks stand still in the world.
  const middle = (low[0] + high[0]) / 2,
    tall = high[1] / 2,
    size = Math.max((high[0] - low[0]) / camera.aspect, high[1] + 0.15);
  const away = (size * 0.56) / Math.tan((camera.fov * Math.PI) / 360) + 0.4;
  bench.choose(index);
  for (const [n, t] of times.entries()) {
    bench.seek(t);
    const x = way();
    camera.position.set(middle + away * 0.12, tall + away * 0.16, away);
    camera.lookAt(middle, tall, 0);
    camera.updateMatrixWorld(true);
    bench.render();
    ctx.fillStyle = '#5d6d75';
    ctx.fillRect(n * w, 0, w - 1, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(n * w, 0, w - 1, h);
    ctx.clip();
    ctx.drawImage(bench.canvas, n * w, 0, w, h);
    const at = camera.position.clone();
    for (let m = Math.ceil((x + middle - size) * 4); m < (x + middle + size) * 4; m++) {
      at.set(m / 4 - x, 0, 0.32).project(camera);
      ctx.fillStyle = ['#ffdc6b', '#ff7a6b', '#7bd3ff', '#8dff8a'][((m % 4) + 4) % 4];
      ctx.fillRect(n * w + ((at.x + 1) * w) / 2 - 1, ((1 - at.y) * h) / 2, 3, 9);
    }
    ctx.restore();
    ctx.fillStyle = 'white';
    ctx.font = '10px sans-serif';
    ctx.fillText((n ? '' : f.key + ' ' + clip + ' ') + t.toFixed(3), n * w + 2, 10);
  }
  return canvas.toDataURL('image/jpeg', 0.9);
}
async function stack(urls: string[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1800;
  canvas.height = 202 * urls.length;
  const ctx = canvas.getContext('2d')!;
  for (const [i, url] of urls.entries()) {
    const image = new Image();
    image.src = url;
    await image.decode();
    ctx.drawImage(image, 0, 202 * i);
  }
  return canvas.toDataURL('image/jpeg', 0.85);
}
