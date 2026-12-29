// Experiment 1: a game figure is one mesh with one painted picture. Guess the material of every triangle from its colour, the joint
// it follows and its place, and cut the mesh into one part per class, so that the film materials have something to work with.
import { BufferAttribute, Color, Matrix4, SkinnedMesh, type Texture } from 'three/webgpu';
import type { Figure } from './figure';
import { smooth } from './prepare';
import type { SurfaceClass } from './surfaces';

type Point = { h: number; s: number; v: number; bone: string; /** Height, share of the figure. */ y: number; z: number };
type Rule = (p: Point) => SurfaceClass;
const near = (h: number, a: number, w: number) => Math.min(Math.abs(h - a), 1 - Math.abs(h - a)) < w;
const isHead = (p: Point) => /^(head|jaw|neck|pony)/.test(p.bone);
const isFoot = (p: Point) => p.y < 0.11 && /^(foot|toe|shin)/.test(p.bone);
const rules: Record<string, Rule> = {
  courier: p => {
    if (/^pony/.test(p.bone)) return 'hair';
    if (isHead(p)) return near(p.h, 0.055, 0.05) && p.v > 0.74 ? 'skin' : p.s < 0.25 && p.v > 0.6 ? 'skin' : 'hair';
    if (isFoot(p)) return 'rubber';
    if (near(p.h, 0.045, 0.045) && p.s > 0.25 && p.s < 0.62 && p.v > 0.8) return 'skin';
    if (near(p.h, 0.62, 0.07) && p.y < 0.62) return 'denim';
    return near(p.h, 0.5, 0.07) && p.z < 0 ? 'leather' : 'cloth';
  },
  civilian: p => {
    if (isFoot(p)) return 'rubber';
    const flesh = near(p.h, 0.06, 0.035) && p.v > 0.5;
    if (isHead(p)) return near(p.h, 0.73, 0.07) ? 'cloth' : flesh ? 'skin' : p.s < 0.2 && p.v > 0.5 ? 'skin' : p.v < 0.42 ? 'hair' : 'cloth';
    if (/^(hand|thumb|index|middle|little)/.test(p.bone)) return 'skin';
    return p.y < 0.5 ? 'denim' : 'cloth';
  },
  bathrobe: p => {
    if (isHead(p)) return p.v < 0.27 && p.y > 0.9 ? 'hair' : 'skin';
    if (/^(hand|thumb|index|middle|little|foreArm)/.test(p.bone) || (/^(shin|foot|toe)/.test(p.bone) && !near(p.h, 0.7, 0.1))) return 'skin';
    return 'cloth';
  },
  alpha: p => {
    if (isFoot(p) || (p.y < 0.16 && /^(foot|toe)/.test(p.bone))) return 'leather';
    if (isHead(p)) return near(p.h, 0.05, 0.05) && p.v < 0.5 && p.s < 0.62 && p.y > 0.8 ? 'hair' : 'skin';
    if (/^(hand|thumb|index|middle|little|foreArm)/.test(p.bone)) return 'skin';
    return p.y < 0.5 ? 'denim' : 'cloth';
  },
};
function pixels(t: Texture) {
  const image = t.image as HTMLImageElement, c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}
export async function split(f: Figure, which: string) {
  const rule = rules[which], picture = pixels(f.albedo!), out: Figure['meshes'] = [], count: Record<string, number> = {};
  // Her face is drawn by the game's shader, not by the picture.
  const face = which === 'courier' ? (await import('../../src/render/characters/courierFace')).courierFace({} as never).surface(f.albedo!, 'female') : undefined;
  for (const mesh of f.meshes as SkinnedMesh[]) {
    const g = mesh.geometry, rest = mesh.userData.rest as Float32Array, index = g.index!.array.slice(0, Math.min(g.index!.count, g.drawRange.count)), { uv, skinIndex, skinWeight } = g.attributes;
    const of = smooth(mesh, new Matrix4(), rest), n = index.length / 3, kinds: SurfaceClass[] = [], c = new Color(), hsl = { h: 0, s: 0, l: 0 };
    for (let t = 0; t < n; t++) {
      const i = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]], sum = [0, 0, 0];
      for (const w of [[1 / 3, 1 / 3], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]]) {
        const k = [w[0], w[1], 1 - w[0] - w[1]];
        const u = i.reduce((a, v, j) => a + uv.getX(v) * k[j], 0), v = i.reduce((a, x, j) => a + uv.getY(x) * k[j], 0);
        const px = Math.min(picture.width - 1, Math.max(0, Math.floor(u * picture.width))), py = Math.min(picture.height - 1, Math.max(0, Math.floor(v * picture.height)));
        for (let e = 0; e < 3; e++) sum[e] += picture.data[(py * picture.width + px) * 4 + e] / 4 / 255;
      }
      const max = Math.max(...sum), min = Math.min(...sum);
      c.setRGB(sum[0], sum[1], sum[2]).getHSL(hsl);
      let b = 0;
      for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i[0], k) > skinWeight.getComponent(i[0], b)) b = k;
      kinds.push(rule({ h: hsl.h, s: max ? (max - min) / max : 0, v: max, bone: mesh.skeleton.bones[skinIndex.getComponent(i[0], b)].name, y: (rest[i[0] * 3 + 1] + rest[i[1] * 3 + 1] + rest[i[2] * 3 + 1]) / 3 / f.height, z: rest[i[0] * 3 + 2] }));
    }
    // Lone triangles follow their neighbours.
    for (let pass = 0; pass < 3; pass++) {
      const votes = new Map<number, Record<string, number>>();
      for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
        const v = of[index[t * 3 + k]], r = votes.get(v) ?? {};
        r[kinds[t]] = (r[kinds[t]] ?? 0) + 1;
        votes.set(v, r);
      }
      for (let t = 0; t < n; t++) {
        const r: Record<string, number> = { [kinds[t]]: 1.5 };
        for (let k = 0; k < 3; k++) for (const [kind, x] of Object.entries(votes.get(of[index[t * 3 + k]])!)) r[kind] = (r[kind] ?? 0) + x;
        kinds[t] = Object.entries(r).sort((a, b) => b[1] - a[1])[0][0] as SurfaceClass;
      }
    }
    for (const kind of new Set(kinds)) {
      const part = mesh.clone();
      part.geometry = g.clone();
      const own: number[] = [];
      kinds.forEach((k, t) => k === kind && own.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]));
      part.geometry.setDrawRange(0, Infinity);
      part.geometry.setIndex(new BufferAttribute(new Uint32Array(own), 1));
      part.userData = { ...mesh.userData, rest: rest.slice(), kind, glow: kind === 'skin' && (which === 'alpha' || which === 'bathrobe'), paintNode: face, paintBump: kind === 'skin' ? undefined : 0.004 };
      part.frustumCulled = false;
      mesh.parent!.add(part);
      count[kind] = own.length / 3;
      out.push(part);
    }
    mesh.removeFromParent();
  }
  f.meshes = out;
  f.report.split = count;
}
