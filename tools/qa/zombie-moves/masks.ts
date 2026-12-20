/** Compare the production ID pass in fixed screen coordinates. No fitting, shifting or rescaling. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const root = 'test-results/astra/' + (process.argv[2] ?? 'webgpu-high');
const moves = ['reach', 'rake', 'cleave', 'shove', 'bite', 'stumble', 'flail', 'howl', 'shriek'];
const keys = ['wind', 'hit'];
const views = ['front', 'side', 'back'];
function readMasks(move: string, key: string) {
  const img = PNG.sync.read(readFileSync(root + '/keys/' + move + '-' + key + '-mask.png'));
  assert.equal(img.width, 1280);
  assert.equal(img.height, 720);
  const masks = views.map(() => new Set<number>());
  for (let i = 0; i < img.data.length; i += 4) {
    const d = img.data;
    if (d[i] < 200 || d[i + 1] > 60 || d[i + 2] < 200) continue;
    const pixel = i / 4,
      x = pixel % img.width;
    const view = x < 475 ? 0 : x < 805 ? 1 : 2;
    assert.ok(Math.abs(x - (310 + 330 * view)) < 145, move + ' mask crossed crop');
    masks[view].add(pixel);
  }
  for (const mask of masks) assert.ok(mask.size > 1500, move + ' missing figure');
  return masks;
}
function iou(a: Set<number>, b: Set<number>) {
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n);
}
const masks = moves.map(m => keys.map(k => readMasks(m, k)));
const table = ['| Move pair | Front W/C | Side W/C | Back W/C |', '|---|---|---|---|'];
let worst = 0,
  closest = '',
  max = 0,
  peak = '';
for (let i = 0; i < moves.length; i++)
  for (let j = i + 1; j < moves.length; j++) {
    const pair = moves[i] + ' / ' + moves[j];
    const cells = views.map((view, v) => {
      const scores = keys.map((_, k) => iou(masks[i][k][v], masks[j][k][v]));
      const label = pair + ' ' + view + ' ' + scores.map(x => x.toFixed(3)).join('/');
      if (Math.max(...scores) > max) {
        max = Math.max(...scores);
        peak = label;
      }
      if (Math.min(...scores) > worst) {
        worst = Math.min(...scores);
        closest = label;
      }
      if (scores.every(x => x > 0.8)) {
        console.error(label);
        process.exitCode = 1;
      }
      return scores.map(x => x.toFixed(3)).join('/');
    });
    table.push('| ' + [pair, ...cells].join(' | ') + ' |');
  }
writeFileSync(root + '/iou.md', table.join('\n') + '\n');
console.log(root, 'largest minimum', closest, 'largest single', peak);
