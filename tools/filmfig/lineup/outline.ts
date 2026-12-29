// Black outlines at one height, laid over each other: do two figures of a row look alike? (REUSE.md, section 4, rule 4.) No browser.
//   node --import tsx tools/filmfig/lineup/outline.ts OUT.jpg heroine resident-a zombie alpha ...
// Names as in cast.json, or of built recipes. Overlap: what both cover, as a share of what either covers. Hair counts with its cards, so a little too full.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { load, make } from '../../filmmotion/load';
import { calm } from '../../filmmotion/core/gait';
import { World } from '../../filmmotion/core/world';
import { shotOf, skinned } from '../../filmmotion/preview';
import { temp as folder } from '../../filmlab/serve';

const [out, ...names] = process.argv.slice(2), H = 480, W = 480, limit = 0.9, font = '/System/Library/Fonts/Helvetica.ttc', temp = folder('outline');
/** Standing as it stands, no habit; feet on the lowest line, trunk in the middle. `side` 0: from ahead, 1: from its left. */
function outline(name: string, side: number) {
  const f = make(name, new World(), calm(), 3), { glb } = load(name), mask = new Uint8Array(W * H);
  f.gait.quietly = true;
  for (let k = 0; k < 90; k++) f.tick(1 / 60);
  const shot = shotOf(f.skin, name), all = glb.meshes.map(m => skinned(glb, m, shot));
  let low = 9, high = -9;
  for (const at of all) for (let i = 1; i < at.length; i += 3) (low = Math.min(low, at[i])), (high = Math.max(high, at[i]));
  const scale = (H - 4) / (high - low), hip = f.skin.place[glb.joints.indexOf('hip')], from = side ? hip[2] : hip[0];
  glb.meshes.forEach((m, n) => {
    const at = all[n], X = (i: number) => W / 2 + (at[i * 3 + (side ? 2 : 0)] - from) * scale, Y = (i: number) => H - 2 - (at[i * 3 + 1] - low) * scale;
    for (let i = 0; i < m.index.length; i += 3) {
      const [a, b, c] = [m.index[i], m.index[i + 1], m.index[i + 2]], ax = X(a), ay = Y(a), bx = X(b), by = Y(b), cx = X(c), cy = Y(c), area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-6) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(H - 1, Math.max(ay, by, cy)); y++)
        for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(W - 1, Math.max(ax, bx, cx)); x++) {
          const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area, v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) mask[y * W + x] = 1;
        }
    }
  });
  return { mask, height: high - low };
}
const all = names.map(name => ({ name, views: [outline(name, 0), outline(name, 1)] })), rows: Record<string, Record<string, string>> = {}, close: { a: string; b: string; ahead: number; side: number }[] = [];
const overlap = (a: Uint8Array, b: Uint8Array) => { let both = 0, any = 0; for (let i = 0; i < a.length; i++) (both += a[i] & b[i]), (any += a[i] | b[i]); return both / any; };
for (const a of all) {
  const row: Record<string, string> = (rows[a.name] = {});
  for (const b of all) {
    if (a === b) { row[b.name] = ''; continue; }
    const [ahead, side] = [0, 1].map(v => overlap(a.views[v].mask, b.views[v].mask));
    row[b.name] = `${(ahead * 100).toFixed(0)} / ${(side * 100).toFixed(0)}`;
    if (names.indexOf(a.name) < names.indexOf(b.name)) close.push({ a: a.name, b: b.name, ahead, side });
  }
}
console.log('overlap in percent, from ahead / from the side');
console.table(rows);
close.sort((x, y) => y.ahead + y.side - x.ahead - x.side);
// Alike only if both views say so: a coat or a hump may show in one of them alone.
for (const c of close.filter(c => Math.min(c.ahead, c.side) > limit)) console.log(`TOO ALIKE  ${c.a} and ${c.b}`);
const png = (masks: { m: Uint8Array; c: number[] }[], file: string) => {
  const img = Buffer.alloc(W * H * 3, 255);
  for (const { m, c } of masks) for (let i = 0; i < m.length; i++) if (m[i]) for (let k = 0; k < 3; k++) img[i * 3 + k] = Math.min(img[i * 3 + k], c[k]);
  writeFileSync(file + '.ppm', Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), img]));
  return file + '.ppm';
};
const lines = [0, 1].map(v => ['(', ...all.flatMap((a, i) => ['(', png([{ m: a.views[v].mask, c: [20, 20, 24] }], `${temp}/${v}-${i}`), '-gravity', 'north', '-background', 'white', '-splice', '0x30', '-fill', 'black', '-font', font, '-pointsize', '20', '-gravity', 'north', '-annotate', '+0+4', v ? '' : `${a.name} ${(a.views[0].height * 100).toFixed(0)} cm`, ')']), '+append', ')']);
// The three closest pairs, one over the other.
const pairs = close.slice(0, Math.max(1, Math.floor(all.length / 2))), of = (n: string) => all.find(a => a.name === n)!;
lines.push(['(', ...pairs.flatMap((p, i) => ['(', ...[0, 1].map(v => png([{ m: of(p.a).views[v].mask, c: [235, 150, 90] }, { m: of(p.b).views[v].mask, c: [90, 160, 235] }], `${temp}/p${v}-${i}`)), '+append', '-gravity', 'north', '-background', 'white', '-splice', '0x30', '-font', font, '-pointsize', '20', '-gravity', 'north', '-annotate', '+0+4', `${p.a} + ${p.b}  ${(p.ahead * 100).toFixed(0)} / ${(p.side * 100).toFixed(0)} %`, ')']), '+append', ')']);
execFileSync('magick', [...lines.flat(), '-background', 'white', '-gravity', 'west', '-append', '-resize', '2400x', '-quality', '88', out]);
console.log(out);
