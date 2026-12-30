// Offline distillation probe. No sim build imports these weights.
import { writeFileSync } from 'node:fs';
import { feel, huntScores, choose } from '../../src/sim/character/decisions.ts';
import { personalHash } from '../../src/core/agent.ts';

// Train on 512 looks, hold out 128. Each sees the same eight combinations of pack, danger and loss.
const data = [];
for (let i = 1; i <= 640; i++)
  for (let scene = 0; scene < 8; scene++) {
    const agent = { key: i, look: i, rng: 0 },
      e = { agent },
      pack = !!(scene & 1),
      opening = scene < 4,
      danger = scene === 2 || scene === 3,
      loss = scene >= 6;
    const { c, f } = feel(e, 100, Number(pack), danger ? 1.2 : 0.2, loss);
    const x = [c.courage, c.temper, c.company, c.wits, f.fear, f.anger, f.resolve, +pack, +opening, +danger, +loss, 1];
    const plain = () => huntScores(c, f, pack, opening, danger, loss, true);
    data.push({ x, plain, agent, y: choose(agent, plain()), scene });
  }
const names = Object.keys(data[0].plain());
const layer = (n, m, s) => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => (personalHash(i + s, j) - 0.5) * 0.6));
const a = layer(8, 12, 14),
  b = layer(6, 9, 83);
const dot = (w, x) => {
  let v = 0;
  for (let i = 0; i < w.length; i++) v += w[i] * x[i];
  return v;
};
const hidden = x => [...a.map(w => Math.max(0, dot(w, x))), 1];
for (let epoch = 0; epoch < 28; epoch++) {
  for (let k = 0; k < 4096; k++) {
    const { x, y } = data[(k * 793 + epoch * 31) % 4096],
      h = hidden(x),
      delta = Array(8).fill(0);
    for (let i = 0; i < 6; i++) {
      const d = (Number(names[i] === y) - dot(b[i], h)) * 0.012;
      for (let j = 0; j < 9; j++) {
        if (j < 8) delta[j] += b[i][j] * d;
        b[i][j] += h[j] * d;
      }
    }
    for (let j = 0; j < 8; j++) if (h[j] > 0) for (let t = 0; t < x.length; t++) a[j][t] += x[t] * delta[j];
  }
}
if (process.argv.includes('--write')) writeFileSync(new URL('minds-weights.json', import.meta.url), JSON.stringify({ names, a, b }) + '\n');
const test = data.slice(4096);
function mlp({ x }) {
  const h = hidden(x);
  return {
    rush: dot(b[0], h),
    wait: dot(b[1], h),
    flank: dot(b[2], h),
    circle: dot(b[3], h),
    'fall back': dot(b[4], h),
    call: dot(b[5], h),
  };
}
for (const scores of [r => r.plain(), mlp]) {
  let same = 0,
    diversity = 0;
  for (let s = 0; s < 8; s++) {
    const actions = new Set();
    for (const r of test)
      if (r.scene === s) {
        const choice = choose(r.agent, scores(r));
        same += Number(choice === r.y);
        actions.add(choice);
      }
    diversity += actions.size;
  }
  let checksum = 0;
  const start = performance.now();
  for (let i = 0; i < 300; i++) for (const r of test) checksum += choose(r.agent, scores(r)).length;
  console.log({ model: scores === mlp ? 'mlp' : 'plain', same, diversity, ms: performance.now() - start, checksum });
}
