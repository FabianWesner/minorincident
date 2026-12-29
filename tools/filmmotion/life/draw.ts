// Quick pictures of cloth and legs without a browser: node --import tsx tools/filmmotion/life/draw.ts zombie run 1.2 1.9 OUT.ppm [every] [FILE]
import { writeFileSync } from 'node:fs';
import type { Character } from '../cast';
import { inspect } from './cloth';
const [who, scene, from, to, out, every = '1', file = `/Users/wesner/Workspace/mi-pixar/life/cloth/${who}.glb`] = process.argv.slice(2), w = 300, pics: Float32Array[] = [];
let k = 0;
inspect(who as Character, file, [scene], true, (_s, t, X, cloth, leg, hip, area) => {
  if (t < +from || t > +to || k++ % +every) return;
  console.warn(pics.length, t.toFixed(2), area.toFixed(0));
  const im = new Float32Array(w * w * 2 * 3).fill(0.93), deep = new Float32Array(w * w * 2).fill(-9e9), scale = w / 1.15;
  for (let view = 0; view < 2; view++) for (const [list, col] of [[cloth, [0.45, 0.3, 0.62]], [leg, [0.75, 0.78, 0.45]]] as const) for (const tri of list) {
    const q = [tri.a, tri.b, tri.c].map(i => { const x = X[i * 3] - hip[0], y = X[i * 3 + 1], z = X[i * 3 + 2] - hip[2]; if (!view && process.env.TOP) return [w / 2 + x * scale, w / 2 + z * scale, y]; return view ? [w / 2 + z * scale, w - 8 - y * scale, x] : [w / 2 + x * scale, w - 8 - y * scale, z]; });
    const e = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], g = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]], den = e[0] * g[1] - e[1] * g[0]; if (Math.abs(den) < 1e-6) continue;
    const n = [e[1] * g[2] * scale - e[2] * g[1] * scale, e[2] * g[0] * scale - e[0] * g[2] * scale, den], l = Math.hypot(...n) || 1, lit = 0.45 + 0.55 * Math.abs(n[2]) / l;
    for (let y = Math.max(0, Math.floor(Math.min(...q.map(p => p[1])))); y <= Math.min(w - 1, Math.max(...q.map(p => p[1]))); y++) for (let x = Math.max(0, Math.floor(Math.min(...q.map(p => p[0])))); x <= Math.min(w - 1, Math.max(...q.map(p => p[0]))); x++) {
      const px = x - q[0][0], py = y - q[0][1], a = (px * g[1] - py * g[0]) / den, b = (e[0] * py - e[1] * px) / den; if (a < 0 || b < 0 || a + b > 1) continue;
      const d = q[0][2] + a * e[2] + b * g[2], at = (view * w + y) * w + x; if (d <= deep[at]) continue; deep[at] = d; for (let c = 0; c < 3; c++) im[at * 3 + c] = col[c] * lit;
    }
  }
  pics.push(im);
});
const n = pics.length, cols = Math.min(n, 6), rows = Math.ceil(n / cols), W = cols * w, H = rows * w * 2, o = Buffer.alloc(W * H * 3);
pics.forEach((im, i) => { for (let y = 0; y < w * 2; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) o[((Math.floor(i / cols) * w * 2 + y) * W + (i % cols) * w + x) * 3 + c] = Math.min(255, im[(y * w + x) * 3 + c] * 255); });
writeFileSync(out, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), o]));
