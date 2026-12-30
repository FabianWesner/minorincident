// Quick grey-and-colour pictures of a moving figure in node, without the GPU: for judging poses while working. The film lab has the last word.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { World } from './core/world';
import type { Glb } from './measure';

const tint: [RegExp, number[]][] = [
  [/^skin/, [232, 180, 150]], [/^hair/, [105, 70, 50]], [/^denim/, [80, 84, 112]], [/^leather/, [130, 80, 50]], [/^rubber/, [190, 60, 55]], [/^metal/, [190, 170, 80]], [/^eye|^emissive|^teeth/, [250, 250, 250]], [/./, [196, 200, 205]],
];
export type Shot = { turn: number[][]; place: number[][]; label: string; prop?: { from: number[]; to: number[]; r: number }[]; mark?: number[];
  /** Triangles in the world, three points each, with a colour. */
  solid?: { at: number[][]; colour: number[] }[] };
export const shotOf = (k: { world: number[][]; place: number[][] }, label: string, more: Partial<Shot> = {}): Shot => ({ turn: k.world.map(q => q.slice()), place: k.place.map(p => p.slice()), label, ...more });
export type View = { azimuth?: number; elevation?: number; tall?: number; centre?: number[]; w?: number; h?: number; columns?: number; follow?: boolean };
/** The points of a mesh where the bones have taken them. */
export function skinned(glb: Glb, m: Glb['meshes'][number], shot: Shot) {
  const n = m.position.length / 3, at = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 4; k++) {
      const wt = m.weight[i * 4 + k];
      if (!wt) continue;
      const j = m.joint[i * 4 + k], q = shot.turn[j], b = glb.bind[j], p = shot.place[j], x = m.position[i * 3] - b[0], y = m.position[i * 3 + 1] - b[1], zz = m.position[i * 3 + 2] - b[2];
      const tx = 2 * (q[1] * zz - q[2] * y), ty = 2 * (q[2] * x - q[0] * zz), tz = 2 * (q[0] * y - q[1] * x);
      at[i * 3] += (x + q[3] * tx + q[1] * tz - q[2] * ty + p[0]) * wt; at[i * 3 + 1] += (y + q[3] * ty + q[2] * tx - q[0] * tz + p[1]) * wt; at[i * 3 + 2] += (zz + q[3] * tz + q[0] * ty - q[1] * tx + p[2]) * wt;
    }
  return at;
}
export function strip(file: string, casts: { glb: Glb; shots: Shot[] }[], world: World, view: View = {}) {
  const { azimuth = 1.1, elevation = 0.14, tall = 1.9, w = 260, h = 320, columns = 12, follow = true } = view;
  const count = casts[0].shots.length, rows = Math.ceil(count / columns), W = w * Math.min(columns, count), H = h * rows, img = Buffer.alloc(W * H * 3);
  const eye = [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)], right = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
  const up = [eye[1] * right[2] - eye[2] * right[1], eye[2] * right[0] - eye[0] * right[2], eye[0] * right[1] - eye[1] * right[0]];
  const sun = [0.45, 0.75, 0.35], sl = Math.hypot(...sun), scale = h / tall, z = new Float32Array(w * h);
  for (let f = 0; f < count; f++) {
    const hip = casts[0].shots[f].place[casts[0].glb.joints.indexOf('hip')], base = view.centre ?? [0, tall * 0.4, 0];
    const c = follow ? [hip[0] + base[0], base[1], hip[2] + base[2]] : base, ox = (f % columns) * w, oy = Math.floor(f / columns) * h;
    z.fill(-1e9);
    const px = (x: number, y: number, depth: number, r: number, g: number, b: number) => {
      if (x < 0 || y < 0 || x >= w || y >= h || depth < z[y * w + x]) return;
      z[y * w + x] = depth;
      const o = ((oy + y) * W + ox + x) * 3;
      img[o] = r; img[o + 1] = g; img[o + 2] = b;
    };
    const flat = (p: number[]) => {
      const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
      return [w / 2 + (d[0] * right[0] + d[2] * right[2]) * scale, h / 2 - (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) * scale, d[0] * eye[0] + d[1] * eye[1] + d[2] * eye[2]];
    };
    // Ground by pixel: a tile every 25 cm, stronger every metre.
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = (x - w / 2) / scale, b = (h / 2 - y) / scale;
        // Point of the picture plane, then along the view to the ground.
        const q = [c[0] + right[0] * a + up[0] * b, c[1] + up[1] * b, c[2] + right[2] * a + up[2] * b];
        let t = -(q[1] - 0) / eye[1];
        if (!world.flat) for (let k = 0; k < 6; k++) t = -(q[1] - world.land(q[0] + eye[0] * t, q[2] + eye[2] * t)) / eye[1];
        const gx = q[0] + eye[0] * t, gz = q[2] + eye[2] * t, line = (v: number, n: number, e: number) => Math.abs(v / n - Math.round(v / n)) * n < e;
        const s = line(gx, 1, 0.012) || line(gz, 1, 0.012) ? 88 : line(gx, 0.25, 0.006) || line(gz, 0.25, 0.006) ? 122 : 140;
        px(x, y, t - 1e-3, s, s, s + 6);
      }
    const tri = (a: number[], b: number[], d: number[], col: number[], lift = 0) => {
      const area = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
      if (Math.abs(area) < 1e-6) return;
      const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], d[0]))), x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], d[0]))), y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], d[1]))), y1 = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], d[1])));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const u = ((b[0] - x) * (d[1] - y) - (b[1] - y) * (d[0] - x)) / area, v = ((d[0] - x) * (a[1] - y) - (d[1] - y) * (a[0] - x)) / area, t = 1 - u - v;
          if (u >= 0 && v >= 0 && t >= 0) px(x, y, a[2] * u + b[2] * v + d[2] * t + lift, col[0], col[1], col[2]);
        }
    };
    const shade = (n: number[], col: number[]) => {
      const k = 0.42 + 0.68 * Math.max(0, (n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]) / sl) + 0.12 * Math.max(0, n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2]);
      return col.map(v => Math.min(255, v * k));
    };
    const face = (a: number[], b: number[], d: number[], col: number[]) => {
      const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], g = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], l = Math.hypot(...n) || 1;
      tri(flat(a), flat(b), flat(d), shade(n.map(v => v / l), col));
    };
    for (const b of world.boxes) {
      const k = Math.cos(b.yaw), s = Math.sin(b.yaw), v = (i: number) => {
        const x = b.hx * (i & 1 ? 1 : -1), y = b.hy * (i & 2 ? 1 : -1), q = b.hz * (i & 4 ? 1 : -1);
        return [b.x + x * k + q * s, b.y + y, b.z - x * s + q * k];
      };
      for (const [p, q, r, t] of [[2, 6, 7, 3], [1, 3, 7, 5], [0, 4, 6, 2], [4, 5, 7, 6], [0, 2, 3, 1]]) { face(v(p), v(q), v(r), [165, 150, 130]); face(v(p), v(r), v(t), [165, 150, 130]); }
    }
    for (const { glb, shots } of casts) {
      const shot = shots[f];
      if (!shot) continue;
      for (const m of glb.meshes) {
        const at = skinned(glb, m, shot);
        const col = tint.find(([r]) => r.test(m.material))![1], V = (i: number) => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
        for (let i = 0; i < m.index.length; i += 3) {
          const a = V(m.index[i]), b = V(m.index[i + 1]), d = V(m.index[i + 2]);
          face(a, b, d, col);
          // Shadow on the ground.
          const s = [a, b, d].map(p => {
            const x = p[0] - (sun[0] / sun[1]) * p[1], q = p[2] - (sun[2] / sun[1]) * p[1];
            return flat([x, world.top(x, q) + 0.002, q]);
          });
          tri(s[0], s[1], s[2], [84, 86, 98]);
        }
      }
      for (const { from, to, r } of shot.prop ?? []) {
        const d = to.map((v, k) => v - from[k]), l = Math.hypot(...d), u = Math.abs(d[1]) < l * 0.9 ? [d[2] / l, 0, -d[0] / l] : [1, 0, 0], t = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]].map(v => v / l);
        const ring = (p: number[], k: number, e: number) => p.map((v, i) => v + (u[i] * Math.cos((k * Math.PI) / 3) + t[i] * Math.sin((k * Math.PI) / 3)) * e);
        for (let k = 0; k < 6; k++) { face(ring(from, k, r * 0.6), ring(to, k + 1, r), ring(to, k, r), [205, 140, 70]); face(ring(from, k, r * 0.6), ring(from, k + 1, r * 0.6), ring(to, k + 1, r), [205, 140, 70]); }
      }
      for (const { at, colour } of shot.solid ?? []) face(at[0], at[1], at[2], colour);
      if (shot.mark) {
        const m = flat(shot.mark);
        for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y < 17) px(Math.round(m[0] + x), Math.round(m[1] + y), 1e8, 240, 40, 200);
      }
    }
    for (let y = 0; y < h; y++) img.fill(60, ((oy + y) * W + ox) * 3, ((oy + y) * W + ox) * 3 + 3);
  }
  mkdirSync(dirname(file), { recursive: true });
  const raw = file.replace(/\.\w+$/, '.ppm');
  writeFileSync(raw, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), img]));
  const labels = casts[0].shots.flatMap((s, i) => ['-annotate', `+${(i % columns) * w + 8}+${(Math.floor(i / columns) + 1) * h - 8}`, s.label]);
  execFileSync('magick', [raw, '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '15', '-fill', 'white', ...labels, '-quality', '88', file]);
  writeFileSync(raw, '');
  console.warn(file);
}
