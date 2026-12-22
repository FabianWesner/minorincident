// Is every preview intact? npx tsx tools/figurebench/check.ts [--all] [--dist <folder>] [figure key…]
// Opens each figure of a built workbench, poses its idle and its walk, and fails on script errors,
// blank figures, torn meshes and collapsed bodies. Figures whose files passed before are skipped;
// sync.ts only releases a build whose every file passed. Look at the sheets: test-results/figurebench/check/.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { figures, species } from './catalog';
import { openViewer } from './viewer';

const args = process.argv.slice(2);
const at = args.indexOf('--dist');
const dist = at < 0 ? 'tools/figurebench/dist/' : args.splice(at, 2)[1].replace(/\/?$/, '/');
const all = args.includes('--all'),
  wanted = args.filter(a => !a.startsWith('--'));
const out = 'test-results/figurebench/check/';
mkdirSync(out, { recursive: true });
const receipt = out + 'passed.json';
const passed: Record<string, string> = existsSync(receipt) ? JSON.parse(readFileSync(receipt, 'utf8')) : {};
const digest = (files: string[]) => {
  const hash = createHash('sha256');
  for (const file of files) hash.update(readFileSync(dist + file));
  return hash.digest('hex');
};
const viewer = digest(['index.html', 'bench.js', 'bench.css']);
const packs = new Map<string, string>();
function stamp(id: string) {
  const file = (id === 'inf.dog-k9' ? 'inf.dog' : id) + '.js';
  if (!packs.has(file)) packs.set(file, digest([file]));
  return viewer + packs.get(file);
}
const unknown = wanted.filter(key => !figures.some(f => f.key === key));
if (unknown.length) throw Error('Unknown figure ' + unknown);
const queue = figures.filter(f => (wanted.length ? wanted.includes(f.key) : all || passed[f.key] !== stamp(f.id)));
const failures: string[] = [];
if (queue.length) {
  const { page, frame, errors, close } = await openViewer(dist);
  try {
    await frame.evaluate(() => window.bench.stop());
    const cells: string[] = [];
    let sheet = 0;
    const flush = async () => {
      const jpg = await frame.evaluate(compose, cells.splice(0));
      writeFileSync(out + 'sheet-' + sheet++ + '.jpg', Buffer.from(jpg.split(',')[1], 'base64'));
    };
    for (const f of queue) {
      const problems: string[] = [];
      try {
        const poses = await frame.evaluate(probe, figures.indexOf(f));
        const upright = !species(f.id) && f.group !== 'Companions' && f.id !== 'inf.crawler';
        for (const p of poses) {
          cells.push(p.jpg, f.key + ' ' + p.clip);
          const where = p.clip + ' ' + p.t.toFixed(2) + ' s: ';
          if (process.env.VERBOSE)
            console.log(f.key, where, p.coverage.toFixed(3), p.torn.toFixed(4), p.height.toFixed(2), p.head.toFixed(2));
          if (!(p.coverage > 0.02)) problems.push(where + 'blank picture');
          if (!(p.torn < 0.01)) problems.push(where + (p.torn * 100).toFixed(1) + ' % of the mesh is torn');
          if (!(p.height > 0.3 && p.height < 2)) problems.push(where + 'height is ' + p.height.toFixed(2) + ' of the rest pose');
          if (upright && !(p.head > 0.7)) problems.push(where + 'head at ' + p.head.toFixed(2) + ' of its rest height');
        }
      } catch (e) {
        problems.push(String(e).slice(0, 300));
      }
      problems.push(...errors.splice(0).map(e => 'script error: ' + e.slice(0, 200)));
      if (problems.length) {
        failures.push(f.key);
        delete passed[f.key];
        console.log('FAIL ' + f.key + '\n  ' + problems.join('\n  '));
      } else passed[f.key] = stamp(f.id);
      if (cells.length >= 2 * 96) await flush();
      if (page.isClosed()) throw Error('The browser closed during the check');
    }
    if (cells.length) await flush();
  } finally {
    await close();
    writeFileSync(receipt, JSON.stringify(passed, null, 1));
  }
}
console.log({ checked: queue.length, unchanged: figures.length - queue.length, failed: failures.length, sheets: out });
if (failures.length) process.exitCode = 1;

async function probe(i: number) {
  const { bench } = window;
  const figure = bench.figures[i];
  await bench.openFigure(figure, 'lod0');
  const actor = bench.actor();
  const gait =
    figure.id === 'inf.crawler'
      ? 'crawl'
      : ['shamble', 'npc-walk', 'corgi-walk', 'walk'].find(name => actor.clips.some(c => c.name === name));
  const walk = actor.clips.findIndex(c => c.name === gait);
  const size = 128;
  bench.resize(size, size);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const picture = () => {
    bench.render();
    ctx.fillStyle = '#45535b';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(bench.canvas, 0, 0, size, size);
    return ctx.getImageData(0, 0, size, size).data;
  };
  const poses = [];
  for (const [index, share] of [
    [0, 0],
    [0, 0.5],
    [walk < 0 ? 0 : walk, 0.25],
    [walk < 0 ? 0 : walk, 0.75],
  ]) {
    const clip = actor.clips[index],
      t = share * clip.seconds;
    bench.choose(index);
    bench.seek(t);
    bench.frame('full');
    actor.root.visible = false;
    const empty = picture();
    actor.root.visible = true;
    const drawn = picture();
    let covered = 0;
    for (let k = 0; k < drawn.length; k += 4)
      if (Math.abs(drawn[k] - empty[k]) + Math.abs(drawn[k + 1] - empty[k + 1]) + Math.abs(drawn[k + 2] - empty[k + 2]) > 24) covered++;
    const { bind, posed, index: triangles, parts } = actor.dump();
    // An edge keeps its length in any believable pose. Cut caps and other folded away parts are not drawn.
    const edges: [number, number][] = [];
    for (let k = 0; k < triangles.length; k++) {
      const a = triangles[k],
        b = triangles[k % 3 === 2 ? k - 2 : k + 1];
      if (parts[4 * a + 3] >= 1024 || parts[4 * b + 3] >= 1024) continue;
      const length = (p: number[]) => Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2]);
      if (length(bind) > 1e-4) edges.push([length(bind), length(posed)]);
    }
    const scale = edges.map(([rest, now]) => now / rest).sort((a, b) => a - b)[edges.length >> 1];
    const torn = edges.filter(([rest, now]) => !(now < scale * (3 * rest + 0.04))).length / edges.length;
    const shown = Array.from({ length: bind.length / 3 }, (_, v) => v).filter(v => parts[4 * v + 3] < 1024);
    const span = (p: number[], vertices: number[]) => {
      let low = Infinity,
        high = -Infinity,
        sum = 0;
      for (const v of vertices) {
        const y = p[3 * v + 1];
        low = Math.min(low, y);
        high = Math.max(high, y);
        sum += y;
      }
      return { low, height: high - low, middle: sum / vertices.length };
    };
    const rest = span(bind, shown),
      now = span(posed, shown);
    // What is topmost at rest is the head, whatever its bones are called.
    const head = shown.filter(v => bind[3 * v + 1] > rest.low + rest.height * 0.88);
    poses.push({
      clip: clip.name,
      t,
      jpg: canvas.toDataURL('image/jpeg', 0.85),
      coverage: covered / size / size,
      torn,
      height: now.height / rest.height / scale,
      head: (span(posed, head).middle - now.low) / (span(bind, head).middle - rest.low) / scale,
    });
  }
  return poses;
}
async function compose(cells: string[]) {
  const columns = 12,
    size = 128;
  const sheet = document.createElement('canvas'),
    ctx = sheet.getContext('2d')!;
  sheet.width = columns * size;
  sheet.height = Math.ceil(cells.length / 2 / columns) * (size + 14);
  ctx.fillStyle = '#20262b';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = 'white';
  ctx.font = '9px sans-serif';
  for (let i = 0; i < cells.length / 2; i++) {
    const image = new Image();
    image.src = cells[2 * i];
    await image.decode();
    const x = (i % columns) * size,
      y = Math.floor(i / columns) * (size + 14);
    ctx.drawImage(image, x, y + 14);
    ctx.fillText(cells[2 * i + 1], x + 2, y + 10, size - 4);
  }
  return sheet.toDataURL('image/jpeg', 0.88);
}
