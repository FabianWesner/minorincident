// Quick coloured pictures of a face in node, without the GPU: a finished figure with its face shapes, its eyes and its head turned, from close by and from
// the game's camera. For judging faces while working; the game has the last word.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import type { Figure } from '../core/figure';
import { qmul, qrot } from '../core/math';
import type { Life } from './life';
import { shapes } from './names';

type Part = { name: string; x: Float64Array; uv: Float64Array; joint: Float64Array; weight: Float64Array; at: Float64Array; d: Map<string, Float64Array>; tint: number[]; picture?: { w: number; h: number; rgb: Buffer } };
/** What one shows: weights in the order of `shapes`; turn and place of every joint. */
export type Pose = { pale?: number; weight: number[]; turn: number[][]; place: number[][] };
/** A figure as it stands, its face and what hangs on it included. */
export function poseOf(f: Figure, life: Life): Pose {
  const { s, skin: { local, hip } } = f, turn: number[][] = [], place: number[][] = [];
  s.joints.forEach((_, j) => {
    const up = s.parents[j], own = [0, 1, 2, 3].map(k => local[j * 4 + k]);
    if (up < 0) return void (turn.push(own), place.push(s.joints[j] === 'hip' ? Array.from(hip) : [...s.bind[j]]));
    turn.push(qmul([0, 0, 0, 1], turn[up], own) as number[]);
    if (s.joints[j] === 'hip') return void place.push(Array.from(hip));
    place.push((qrot([0, 0, 0], turn[up], [0, 1, 2].map(k => s.bind[j][k] - s.bind[up][k])) as number[]).map((v, k) => v + place[up][k]));
  });
  return { pale: !f.sheet.undead && life.mood?.anger !== undefined ? life.mood.cower : 0, weight: Array.from(life.face.weight), turn, place };
}
export type Look = { center?: number[]; azimuth: number; elevation: number; /** Metres from top to bottom. */ tall: number; w: number; h: number; /** Of the picture's middle above the head joint. */ lift?: number };
const kinds: Record<number, [number, number]> = { 5120: [1, 127], 5121: [1, 255], 5122: [2, 32767], 5123: [2, 65535], 5125: [4, 1], 5126: [4, 1] }, width: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export class Portrait {
  private readonly parts: Part[] = [];
  private readonly head: number; private readonly bind: number[][];
  constructor(file: string, temp: string) {
    const raw = readFileSync(file), n = raw.readUInt32LE(12), j = JSON.parse(raw.subarray(20, 20 + n).toString()), bin = raw.subarray(28 + n);
    const one = (t: number, at: number) => t === 5126 ? bin.readFloatLE(at) : t === 5125 ? bin.readUInt32LE(at) : t === 5123 ? bin.readUInt16LE(at) : t === 5122 ? bin.readInt16LE(at) : t === 5121 ? bin[at] : bin.readInt8(at);
    const read = (i: number) => {
      const a = j.accessors[i], c = width[a.type], [size, whole] = kinds[a.componentType], full = a.normalized ? whole : 1, out = new Float64Array(a.count * c), v = j.bufferViews[a.bufferView], z = a.sparse;
      if (v) for (let q = 0; q < a.count; q++) for (let k = 0; k < c; k++) out[q * c + k] = one(a.componentType, (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + q * (v.byteStride ?? c * size) + k * size) / full;
      if (z) for (let q = 0; q < z.count; q++) {
        const it = z.indices.componentType, at = one(it, (j.bufferViews[z.indices.bufferView].byteOffset ?? 0) + (z.indices.byteOffset ?? 0) + q * kinds[it][0]);
        for (let k = 0; k < c; k++) out[at * c + k] = one(a.componentType, (j.bufferViews[z.values.bufferView].byteOffset ?? 0) + (z.values.byteOffset ?? 0) + (q * c + k) * size) / full;
      }
      return out;
    };
    const up: number[] = [];
    j.nodes.forEach((o: { children?: number[] }, i: number) => o.children?.forEach(c => (up[c] = i)));
    const place = (i: number): number[] => { const t = j.nodes[i].translation ?? [0, 0, 0]; return up[i] === undefined ? t : place(up[i]).map((v, k) => v + t[k]); };
    const skin = j.skins[0].joints as number[];
    this.head = skin.findIndex(i => j.nodes[i].name === 'head'); this.bind = skin.map(place);
    const pictures = new Map<number, Part['picture']>();
    const picture = (texture: number) => {
      const t = j.textures[texture], source = t.extensions?.EXT_texture_webp?.source ?? t.source;
      if (!pictures.has(source)) {
        const v = j.bufferViews[j.images[source].bufferView], from = `${temp}/${source}.img`, to = `${temp}/${source}.ppm`;
        writeFileSync(from, bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
        execFileSync('magick', [from, '-alpha', 'off', '-resize', '1024x1024>', '-depth', '8', to]);
        const p = readFileSync(to), [, w, h] = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(p.subarray(0, 40).toString('latin1'))!;
        pictures.set(source, { w: +w, h: +h, rgb: p.subarray(p.length - +w * +h * 3) });
      }
      return pictures.get(source);
    };
    for (const node of j.nodes) if (node.mesh !== undefined) for (const p of j.meshes[node.mesh].primitives) {
      if (p.attributes.JOINTS_0 === undefined) continue;
      const m = j.materials[p.material], own = j.skins[node.skin ?? 0].joints.map((i: number) => skin.indexOf(i)), of = m.pbrMetallicRoughness ?? {}, names: string[] = j.meshes[node.mesh].extras?.targetNames ?? [];
      this.parts.push({
        name: m.name, x: read(p.attributes.POSITION), uv: read(p.attributes.TEXCOORD_0), joint: read(p.attributes.JOINTS_0).map(v => own[v]), weight: read(p.attributes.WEIGHTS_0), at: read(p.indices),
        d: new Map(names.map((n, i) => [n, read(p.targets[i].POSITION)])), tint: of.baseColorFactor ?? [1, 1, 1, 1], picture: of.baseColorTexture ? picture(of.baseColorTexture.index) : undefined,
      });
    }
  }
  /** The names of the shapes this one has. */
  get shapes() { return [...new Set(this.parts.flatMap(p => [...p.d.keys()]))]; }
  /** Something it has with it, as one more joint: gives the number of that, to put into the pose. */
  add(x: ArrayLike<number>, at: ArrayLike<number>, tint: number[]) {
    const n = x.length / 3, joint = this.bind.push([0, 0, 0]) - 1;
    this.parts.push({ name: 'thing', x: Float64Array.from(x), uv: new Float64Array(n * 2), joint: new Float64Array(n * 4).fill(joint), weight: Float64Array.from({ length: n * 4 }, (_, i) => +!(i % 4)), at: Float64Array.from(at), d: new Map(), tint });
    return joint;
  }
  /** The clothes and skin as they lie in this pose: x y z of every point, by the joint that moves it most; with the hair, or without. */
  points(pose: Pose, hair = false) {
    const all = new Map<number, number[][]>(), v = [0, 0, 0];
    for (const { name, x, joint, weight } of this.parts) if (hair || !name.startsWith('hair')) for (let i = 0; i < x.length / 3; i++) {
      const p = [0, 0, 0];
      let most = 0, by = 0;
      for (let k = 0; k < 4; k++) {
        const w = weight[i * 4 + k], j = joint[i * 4 + k];
        if (!w) continue;
        if (w > most) { most = w; by = j; }
        qrot(v, pose.turn[j], [0, 1, 2].map(a => x[i * 3 + a] - this.bind[j][a]));
        for (let a = 0; a < 3; a++) p[a] += w * (v[a] + pose.place[j][a]);
      }
      const same = all.get(by);
      if (same) same.push(p);
      else all.set(by, [p]);
    }
    return all;
  }
  /** Draws into a picture of three bytes a point. */
  draw(pose: Pose, look: Look): Buffer {
    const { w, h } = look, img = Buffer.alloc(w * h * 3, 105), z = new Float32Array(w * h).fill(-1e9), scale = h / look.tall, { azimuth: a, elevation: e } = look;
    const eye = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)], right = [Math.cos(a), 0, -Math.sin(a)], up = [eye[1] * right[2] - eye[2] * right[1], eye[2] * right[0] - eye[0] * right[2], eye[0] * right[1] - eye[1] * right[0]];
    const { bind } = this, H = pose.place[this.head], c = look.center ?? [H[0], H[1] + (look.lift ?? 0.09), H[2]], sun = [0.35, 0.8, 0.5], sl = Math.hypot(...sun);
    // As `Shown` hands them to the graphics card: lids go round the eye, and torn open eyes have a shape of their own.
    const on = new Map<string, number>(shapes.map((n, i) => [n, pose.weight[i]])), l = (v: number) => Math.min(1, Math.max(0, v));
    on.set('wide', l(-1.5 * (pose.weight[0] + pose.weight[1])));
    for (const [n, m, i] of [['blinkL', 'blinkMidL', 0], ['blinkR', 'blinkMidR', 1]] as const) { const b = l(pose.weight[i]); on.set(m, 4 * b * (1 - b)); on.set(n, Math.max(0, pose.weight[i])); }
    const v = [0, 0, 0];
    for (const p of this.parts) {
      const X = p.x.slice(), n = X.length / 3, P = new Float64Array(X.length), N = new Float64Array(X.length);
      for (const [name, d] of p.d) { const k = on.get(name); if (k) for (let i = 0; i < X.length; i++) X[i] += d[i] * k; }
      for (let i = 0; i < n; i++) {
        const x = [0, 0, 0], own = [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]];
        for (let k = 0; k < 4; k++) {
          const wt = p.weight[i * 4 + k], jt = p.joint[i * 4 + k];
          if (!wt) continue;
          qrot(v, pose.turn[jt], own.map((q, a) => q - bind[jt][a]));
          for (let a = 0; a < 3; a++) x[a] += wt * (v[a] + pose.place[jt][a]);
        }
        const d = x.map((q, k) => q - c[k]);
        P[i * 3] = w / 2 + (d[0] * right[0] + d[2] * right[2]) * scale; P[i * 3 + 1] = h / 2 - (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) * scale; P[i * 3 + 2] = d[0] * eye[0] + d[1] * eye[1] + d[2] * eye[2];
        X[i * 3] = x[0]; X[i * 3 + 1] = x[1]; X[i * 3 + 2] = x[2];
      }
      const { at } = p;
      for (let i = 0; i < at.length; i += 3) {
        const [A, B, C] = [at[i] * 3, at[i + 1] * 3, at[i + 2] * 3], e0 = [0, 1, 2].map(k => X[B + k] - X[A + k]), e1 = [0, 1, 2].map(k => X[C + k] - X[A + k]), nn = [e0[1] * e1[2] - e0[2] * e1[1], e0[2] * e1[0] - e0[0] * e1[2], e0[0] * e1[1] - e0[1] * e1[0]];
        for (const V of [A, B, C]) for (let k = 0; k < 3; k++) N[V + k] += nn[k];
      }
      const { picture: tex, tint, uv } = p, eyeball = p.name === 'eye', hair = p.name.startsWith('hair'), flat = hair ? [96, 58, 38] : [200, 200, 200];
      for (let i = 0; i < at.length; i += 3) {
        const [A, B, C] = [at[i], at[i + 1], at[i + 2]], ax = P[A * 3], ay = P[A * 3 + 1], bx = P[B * 3], by = P[B * 3 + 1], cx = P[C * 3], cy = P[C * 3 + 1], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const s = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area, t = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area, r = 1 - s - t;
          if (s < 0 || t < 0 || r < 0) continue;
          const depth = P[A * 3 + 2] * s + P[B * 3 + 2] * t + P[C * 3 + 2] * r, q = y * w + x;
          if (depth < z[q]) continue;
          z[q] = depth;
          const m = [0, 1, 2].map(k => N[A * 3 + k] * s + N[B * 3 + k] * t + N[C * 3 + k] * r), ml = Math.hypot(...m) || 1, side = m[0] * eye[0] + m[1] * eye[1] + m[2] * eye[2] < 0 ? -1 : 1;
          const k = eyeball ? 1.05 : 0.5 + 0.5 * Math.max(0, (side * (m[0] * sun[0] + m[1] * sun[1] + m[2] * sun[2])) / sl / ml) + 0.15 * Math.abs(m[0] * eye[0] + m[1] * eye[1] + m[2] * eye[2]) / ml;
          let rgb = flat;
          if (tex) {
            const u = uv[A * 2] * s + uv[B * 2] * t + uv[C * 2] * r, vv = uv[A * 2 + 1] * s + uv[B * 2 + 1] * t + uv[C * 2 + 1] * r, o = (Math.min(tex.h - 1, Math.floor((vv - Math.floor(vv)) * tex.h)) * tex.w + Math.min(tex.w - 1, Math.floor((u - Math.floor(u)) * tex.w))) * 3;
            rgb = [0, 1, 2].map(k => tex.rgb[o + k] * (hair ? flat[k] / 170 : 1));
          }
          // Approximate the crowd's linear skin tint in this unlit RGB preview.
          if (pose.pale && p.name === 'skin') rgb = [rgb[0], rgb[1] * (1 + 0.09 * pose.pale), rgb[2] * (1 + 0.15 * pose.pale)];
          for (let k2 = 0; k2 < 3; k2++) img[q * 3 + k2] = Math.min(255, rgb[k2] * k * (hair && !tex ? 1 : Math.sqrt(tint[k2])));
        }
      }
    }
    return img;
  }
}
/** Several pictures of one size side by side, with a word under each. */
export function sheet(out: string, temp: string, rows: { img: Buffer; w: number; h: number; label: string }[][]) {
  const files = rows.map((row, r) => {
    const line = `${temp}/row${r}.png`;
    execFileSync('magick', [...row.flatMap(({ img, w, h, label }, i) => { const f = `${temp}/${r}-${i}.ppm`; writeFileSync(f, Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), img])); return ['(', f, '-gravity', 'southwest', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '15', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+4+4', label, ')']; }), '+append', line]);
    return line;
  });
  execFileSync('magick', [...files, '-background', '#222', '-append', '-quality', '88', out]);
  console.warn(out);
}
