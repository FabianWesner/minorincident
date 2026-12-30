// A figure's file in another size: everything in metres times `k`, so that motion, shadows and cuts know nothing but the new size.
import { existsSync, readFileSync } from 'node:fs';
import { alphaHeightRatio, civilianHeight, figureHeightRatio, heroineStandingHeight } from '../../../../src/render/npc/figureHeight';
import table from '../../../../src/render/characters/film/figureTable.json' with { type: 'json' };
import { pixar } from '../../../filmlab/root';

/**
 * Metres in the street, `crown`: from the sole to the bare head, `top`: with hair, as the game measures. Hits and reach follow the
 * game's rules, so nobody is far from its sizes; people differ by a hand. The Alpha has to look the biggest: his crown is at 1.51.
 * Only the first figures stand here; a new one gets its height from `heightOf`.
 * `broad`: how much more of his breadth than of his height he keeps below the neck, and between which heights of his own file that ends: as stout as the game's.
 */
type Broad = { by: number; head: number; neck: [number, number] };
type Height = ({ crown: number } | { top: number } | { eyes: number; own: number }) & { broad?: Broad };
export const heights: Record<string, Height> = {
  'trial-alpha': { top: heroineStandingHeight * alphaHeightRatio, broad: { by: 1.22, head: 1.06, neck: [1.9, 2.08] } },
  'trial-zombie': { crown: 1.45 },
  'resident-a': { crown: 1.45 },
  'resident-a-infected': { crown: 1.45 },
  'trial-woman': { crown: 1.45 },
  'trial-stout': { crown: 1.41 },
  policewoman: { crown: 1.39 },
  'trial-kid': { top: civilianHeight('npc.civilian-kid') },
};

type Accessor = { bufferView?: number; byteOffset?: number; count: number; type: string; componentType: number; min?: number[]; max?: number[]; sparse?: { count: number; values: { bufferView: number; byteOffset?: number } } };
type Json = { accessors: Accessor[]; bufferViews: { byteOffset?: number; byteStride?: number }[]; materials: { name?: string }[]; nodes: { translation?: number[]; children?: number[]; rotation?: number[]; scale?: number[] }[]; skins?: { joints: number[]; inverseBindMatrices?: number }[]; meshes: { primitives: { material?: number; attributes: Record<string, number>; targets?: Record<string, number>[] }[] }[] };
const read = (b: Buffer) => { const n = b.readUInt32LE(12); return { n, j: JSON.parse(b.subarray(20, 20 + n).toString()) as Json }; };
const parts = (j: Json) => j.meshes.flatMap(m => m.primitives);
const entries = Object.values(table as Record<string, { file: string; turned: string | null; also?: { file: string; turned: string | null }[] }>).flatMap(f => [f, ...(f.also ?? [])]);
/** Who by the table stands for a child or an Alpha, whose height the game fixes. */
const standsFor = (who: string) => Object.entries(table as Record<string, { file: string; turned: string | null }>).find(([, f]) => f.file === who || f.turned === who)?.[0];
/**
 * The height of anybody else from what its build wrote down. Grown people look each other in the eye, a quarter of what sets them apart stays: measured by the eyes, because hair
 * and hats end anywhere. Children and Alphas are as tall as the game has them. A giant's breadth is kept as the Alpha's is.
 */
export function heightOf(who: string): Height | undefined {
  if (heights[who]) return heights[who];
  if (who === 'heroine') return;
  // Whoever turns stays as tall.
  const before = entries.find(f => f.turned === who)?.file;
  if (before && heights[before]) return heights[before];
  const file = [process.env.FIGURES, pixar + '/figures'].map(f => `${f}/${who}/${who}.json`).find(existsSync);
  if (!file) return;
  const { eyes, sizes } = JSON.parse(readFileSync(file, 'utf8')) as { eyes: Record<string, [number[], number]>; sizes: { base: string } }, look = standsFor(who), own = eyes.eyeL[0][1];
  const share = look ? (civilianHeight(look) / heroineStandingHeight) * figureHeightRatio(look) : sizes.base === 'child' ? civilianHeight('npc.civilian-kid') / heroineStandingHeight : 1;
  const broad = sizes.base === 'giant' ? { by: 1.22, head: 1.06, neck: [own * 0.887, own * 0.971] as [number, number] } : undefined;
  return { ...(share === 1 ? { eyes: 1.25 + (own - 1.28) / 4, own } : { top: heroineStandingHeight * share }), ...(broad && { broad }) };
}
/** How many times its own size a figure is in the street; `b`: its whole model. */
export function scaleOf(who: string, b: Buffer) {
  const want = heightOf(who);
  // The player and what is held in a hand are as large as their files.
  if (!want && (who === 'heroine' || who.startsWith('wpn.'))) return 1;
  if (!want) throw new Error(`${who} has no height for the street: it is not built in ${pixar}/figures`);
  if ('eyes' in want) return want.eyes / want.own;
  const { j } = read(b), bare = 'crown' in want, list = parts(j).filter(p => !bare || j.materials[p.material!].name === 'skin');
  if (!list.length) throw new Error(`${who} has no bare skin to measure`);
  return (bare ? want.crown : want.top) / Math.max(...list.map(p => j.accessors[p.attributes.POSITION].max![1]));
}
/** `k`: in height; across it follows `broad`, the same for skin and joints, so that it is simply another body. Joints must stand unturned in their bind pose. */
export function resize(from: Buffer, k: number, broad?: Broad) {
  const { n, j } = read(from), bin = Buffer.from(from.subarray(28 + n)), done = new Set<number>();
  const across = (y: number) => { if (!broad) return k; const u = Math.min(1, Math.max(0, (y - broad.neck[0]) / (broad.neck[1] - broad.neck[0]))); return k * (broad.by + (broad.head - broad.by) * u * u * (3 - 2 * u)); };
  /** Every triple of an accessor, at offset `first` in each element. `move` changes it. */
  const each = (i: number | undefined, first: number, width: number, move: (v: number[]) => void) => {
    if (i === undefined || done.has(i)) return;
    done.add(i);
    const a = j.accessors[i], low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], v = [0, 0, 0];
    if (a.componentType !== 5126) throw new Error('resize: only plain numbers');
    const run = (view: number, offset: number, count: number) => {
      const b = j.bufferViews[view], start = (b.byteOffset ?? 0) + offset, stride = b.byteStride ?? width * 4;
      for (let c = 0; c < count; c++) {
        const at = start + c * stride + first * 4;
        for (let w = 0; w < 3; w++) v[w] = bin.readFloatLE(at + w * 4);
        move(v);
        for (let w = 0; w < 3; w++) { bin.writeFloatLE(v[w], at + w * 4); low[w] = Math.min(low[w], v[w]); high[w] = Math.max(high[w], v[w]); }
      }
    };
    if (a.bufferView !== undefined) run(a.bufferView, a.byteOffset ?? 0, a.count);
    if (a.sparse) run(a.sparse.values.bufferView, a.sparse.values.byteOffset ?? 0, a.sparse.count);
    if (width === 3 && a.min) { a.min = low.map(x => (a.sparse ? Math.min(0, x) : x)); a.max = high.map(x => (a.sparse ? Math.max(0, x) : x)); }
  };
  const place = (v: number[]) => { const w = across(v[1]); v[0] *= w; v[1] *= k; v[2] *= w; };
  for (const p of parts(j)) {
    each(p.attributes.POSITION, 0, 3, place);
    // Shapes are ways, not places, and all of the face.
    for (const t of p.targets ?? []) each(t.POSITION, 0, 3, v => { const w = broad ? k * broad.head : k; v[0] *= w; v[1] *= k; v[2] *= w; });
  }
  for (const s of j.skins ?? []) {
    if (!broad) { each(s.inverseBindMatrices, 12, 16, place); continue; }
    each(s.inverseBindMatrices, 12, 16, v => { for (let c = 0; c < 3; c++) v[c] = -v[c]; place(v); for (let c = 0; c < 3; c++) v[c] = -v[c]; });
  }
  if (!broad) for (const o of j.nodes) o.translation = o.translation?.map(x => x * k);
  else {
    const go = (i: number, was: number[], now: number[]) => {
      const o = j.nodes[i], t = o.translation ?? [0, 0, 0], own = t.map((x, c) => x + was[c]), to = own.slice();
      if ((o.rotation && Math.abs(o.rotation[3]) < 0.9999) || o.scale?.some(x => Math.abs(x - 1) > 1e-4)) throw new Error('resize: a turned joint');
      place(to);
      if (o.translation) o.translation = to.map((x, c) => x - now[c]);
      for (const c of o.children ?? []) go(c, own, to);
    };
    const kids = new Set(j.nodes.flatMap(o => o.children ?? []));
    j.nodes.forEach((_, i) => kids.has(i) || go(i, [0, 0, 0], [0, 0, 0]));
  }
  let text = JSON.stringify(j);
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const json = Buffer.from(text), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  from.copy(head, 0, 0, 20); from.copy(mid, 0, 20 + n, 28 + n);
  head.writeUInt32LE(28 + json.length + bin.length, 8); head.writeUInt32LE(json.length, 12);
  return Buffer.concat([head, json, mid, bin]);
}
/** The file behind /film/riot-shield.glb and /film/cane.glb, which figures carry (page/things.ts), and their light ones; nothing for any other name. */
export const thingFile = (name: string) => (/^riot-shield(\.lod[12])?\.glb$/.test(name) ? `${pixar}/step4/shield/${name}` : /^cane(\.lod[12])?\.glb$/.test(name) ? `${pixar}/step4/cane/${name}` : undefined);
