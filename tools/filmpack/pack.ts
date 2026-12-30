// A finished figure -> the file the game loads: smaller pictures, no leftovers, numbers packed. Works on copies, a minute for a whole cast, no Blender:
//   node --import tsx tools/filmpack/pack.ts OUT_FOLDER FIGURE.glb .. [colour=1024, the heroine 2048] [slopes=1024] [surface=512]
// Positions keep 0.1 mm, corners of the pictures a sixteenth of a pixel. The extras of the scene, joints and sockets stay as they are.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { MeshoptEncoder } from 'meshoptimizer/encoder';

export type Accessor = { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean; sparse?: { count: number; indices: { bufferView: number; byteOffset?: number; componentType: number }; values: { bufferView: number; byteOffset?: number } }; min?: number[]; max?: number[]; name?: string };
type View = { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number; extensions?: { EXT_meshopt_compression?: { buffer: number; byteOffset: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } };
export type Primitive = { attributes: Record<string, number>; indices: number; targets?: Record<string, number>[]; material: number };
type Image = { bufferView: number; mimeType: string; name?: string };
type Texture = { source?: number; extensions?: { EXT_texture_webp?: { source: number } } };
type Slot = { index: number };
export type Json = { accessors: Accessor[]; bufferViews: View[]; buffers: { byteLength: number; extensions?: object }[]; meshes: { primitives: Primitive[] }[]; skins: { inverseBindMatrices: number }[]; images: Image[]; textures: Texture[]; materials: { pbrMetallicRoughness?: { baseColorTexture?: Slot; metallicRoughnessTexture?: Slot }; normalTexture?: Slot }[]; extensionsUsed?: string[]; extensionsRequired?: string[] };
type Kind = 'colour' | 'slopes' | 'surface';

const kinds = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, sizes: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export type Numbers = Int8Array | Uint8Array | Int16Array | Uint16Array | Uint32Array | Float32Array;
/** The numbers of an accessor, closely packed and without holes. */
export function read(j: Json, bin: Buffer, a: Accessor): Numbers {
  const T = kinds[a.componentType as 5126], k = sizes[a.type], size = T.BYTES_PER_ELEMENT * k, out = new Uint8Array(a.count * size);
  if (a.bufferView !== undefined) {
    const v = j.bufferViews[a.bufferView], small = v.extensions?.EXT_meshopt_compression;
    if (small) {
      const all = new Uint8Array(small.count * small.byteStride);
      MeshoptDecoder.decodeGltfBuffer(all, small.count, small.byteStride, bin.subarray(small.byteOffset, small.byteOffset + small.byteLength), small.mode as never, small.filter as never);
      return new T(all.buffer);
    }
    const from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? size;
    for (let i = 0; i < a.count; i++) out.set(bin.subarray(from + i * stride, from + i * stride + size), i * size);
  }
  if (a.sparse) {
    const at = read(j, bin, { ...a.sparse.indices, count: a.sparse.count, type: 'SCALAR' }), values = read(j, bin, { ...a.sparse.values, count: a.sparse.count, type: a.type, componentType: a.componentType });
    at.forEach((i, n) => out.set(new Uint8Array(values.buffer, n * size, size), i * size));
  }
  return new T(out.buffer);
}
export function open(b: Buffer) {
  const n = b.readUInt32LE(12);
  return { json: JSON.parse(b.toString('utf8', 20, 20 + n)) as Json, bin: b.subarray(28 + n) };
}
/** Smaller (those of light bodies stay as they are), and numbers in grey: webp keeps colour at half the size, which would blur slopes twice. */
function picture(data: Uint8Array, kind: Kind, edge: number, dir: string) {
  const from = join(dir, 'a.webp'), png = join(dir, 'b.png'), to = join(dir, 'c.webp');
  writeFileSync(from, data);
  const [w] = execFileSync('magick', ['identify', '-format', '%w %h', from], { encoding: 'utf8' }).split(' ').map(Number), scale = w < 1024 ? 1 : Math.min(1, edge / w), size = `${scale * 100}%`;
  if (kind === 'colour') execFileSync('magick', [from, '-colorspace', 'RGB', '-filter', 'Box', '-resize', size, '-colorspace', 'sRGB', png]);
  else execFileSync('magick', [from, '-set', 'colorspace', 'RGB', '-filter', 'Box', '-resize', size, '-channel', kind === 'slopes' ? 'RG' : 'RGB', '-separate', '-append', '-set', 'colorspace', 'Gray', png]);
  execFileSync('cwebp', ['-quiet', '-q', '90', '-m', '6', ...(kind === 'colour' ? ['-sharp_yuv'] : []), '-metadata', 'none', png, '-o', to]);
  return readFileSync(to);
}
/** How much finest grain a picture of slopes loses when it is made smaller, 0 to 1 for each of its pixels. */
function lost(data: Uint8Array, edge: number, dir: string) {
  const from = join(dir, 'a.webp'), raw = join(dir, 'd.raw');
  writeFileSync(from, data);
  const w = Number(execFileSync('magick', ['identify', '-format', '%w', from], { encoding: 'utf8' })), less = `${(100 * edge) / w}%`;
  if (edge >= w) return undefined;
  const load = (extra: string[]) => (execFileSync('magick', [from, '-set', 'colorspace', 'RGB', ...extra, '-depth', '8', `RGB:${raw}`]), readFileSync(raw));
  const a = load([]), b = load(['-filter', 'Box', '-resize', less, '-filter', 'Triangle', '-resize', `${w}x${w}!`]), out = new Float32Array(w * w);
  for (let i = 0; i < w * w; i++) out[i] = ((a[i * 3] - b[i * 3]) ** 2 + (a[i * 3 + 1] - b[i * 3 + 1]) ** 2) / 2 / 127.5 ** 2;
  return { w, out };
}
/** The grain is the same on every cloth, so it lies on the shelf once (grain.webp) and the shader lays it on again. How strong, 0 to 7, stands above the area in `_SURFACE.x`: class + 16 * area + 256 * strength. */
export const strongest = 0.1;
function grainy(surface: Float32Array, place: Float32Array, index: Uint32Array, { w, out }: { w: number; out: Float32Array }) {
  const up = Int32Array.from({ length: surface.length / 2 }, (_, i) => i), root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, seen = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    up[root(index[t])] = root(index[t + 1]);
    up[root(index[t + 1])] = root(index[t + 2]);
  }
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.subarray(t, t + 3);
    if (![2, 3].includes(Math.round(surface[a * 2]) % 16)) continue;
    const x = Math.floor(((place[a * 2] + place[b * 2] + place[c * 2]) / 3) * w), y = Math.floor(((place[a * 2 + 1] + place[b * 2 + 1] + place[c * 2 + 1]) / 3) * w);
    let sum = 0;
    for (let j = -4; j < 4; j++) for (let i = -4; i < 4; i++) sum += out[(((y + j) % w) + w) % w * w + ((((x + i) % w) + w) % w)];
    const r = root(a);
    seen.set(r, [...(seen.get(r) ?? []), Math.sqrt(sum / 64)]);
  }
  // The middle value of a piece: seams and stitches in it do not count.
  const strength = new Map([...seen].map(([r, all]) => [r, Math.min(7, Math.round((all.sort((p, q) => p - q)[all.length >> 1] / strongest) * 7))]));
  for (let i = 0; i < up.length; i++) surface[i * 2] += 256 * (strength.get(root(i)) ?? 0);
}
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
/** Lays numbers, packed, and pictures into a new file. */
export function writer() {
  const views: View[] = [], parts: Uint8Array[] = [], accessors: Accessor[] = [];
  let length = 0, plain = 0;
  const put = (data: Uint8Array) => {
    const at = length;
    parts.push(data, new Uint8Array(-data.length & 3));
    length += data.length + (-data.length & 3);
    return at;
  };
  /** `plain` counts what the numbers take when unpacked: the file has to name a buffer for them, though nobody stores it. */
  const squeezed = (data: Uint8Array, count: number, stride: number, mode: string, filter?: string) => {
    const code = MeshoptEncoder.encodeGltfBuffer(data, count, stride, mode as never);
    views.push({ buffer: 1, byteOffset: plain, byteLength: count * stride, ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}), extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: put(code), byteLength: code.length, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } } });
    plain += (count * stride + 3) & ~3;
    return views.length - 1;
  };
  /** `exact`: numbers that were rounded before stay what they are. */
  const numbers = (a: Accessor, name: string, x: Numbers, exact = false) => {
    const k = sizes[a.type], stride = x.BYTES_PER_ELEMENT * k, rest: Accessor = { componentType: a.componentType, count: a.count, type: a.type, ...(a.normalized ? { normalized: true } : {}), ...(a.min ? { min: a.min, max: a.max } : {}) };
    if (x instanceof Float32Array && k <= 4) {
      const bits = exact ? 24 : name === 'shape POSITION' ? 9 : name === 'shape NORMAL' ? 7 : /POSITION/.test(name) ? 14 : /TEXCOORD/.test(name) ? 15 : /NORMAL|SURFACE/.test(name) ? 11 : 9, one = /NORMAL|WEIGHTS|COLOR/.test(name) ? 'SharedVector' : 'SharedComponent';
      const view = squeezed(MeshoptEncoder.encodeFilterExp(x, a.count, stride, bits, one as never), a.count, stride, 'ATTRIBUTES', 'EXPONENTIAL');
      return accessors.push({ ...rest, bufferView: view }) - 1;
    }
    const view = stride & 3 ? views.push({ buffer: 0, byteOffset: put(new Uint8Array(x.buffer)), byteLength: x.byteLength }) - 1 : squeezed(new Uint8Array(x.buffer), a.count, stride, 'ATTRIBUTES');
    return accessors.push({ ...rest, bufferView: view }) - 1;
  };
  /** The file: `j` with what was put. */
  const done = (j: Json) => {
    j.accessors = accessors;
    j.bufferViews = views;
    j.buffers = [{ byteLength: length }, { byteLength: plain, extensions: { EXT_meshopt_compression: { fallback: true } } }];
    j.extensionsUsed = [...new Set([...(j.extensionsUsed ?? []), 'EXT_meshopt_compression'])];
    j.extensionsRequired = [...new Set([...(j.extensionsRequired ?? []), 'EXT_meshopt_compression'])];
    const text = Buffer.from(JSON.stringify(j)), head = Buffer.alloc(20), pad = -text.length & 3, mid = Buffer.alloc(8);
    head.write('glTF');
    head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + pad + length, 8); head.writeUInt32LE(text.length + pad, 12); head.write('JSON', 16);
    mid.writeUInt32LE(length, 0); mid.write('BIN\0', 4);
    return Buffer.concat([head, text, Buffer.alloc(pad, ' '), mid, ...parts]);
  };
  return { views, accessors, put, squeezed, numbers, done };
}
export function pack(file: string, edges: Record<Kind, number>) {
  const { json: j, bin } = open(readFileSync(file)), { views, accessors, put, squeezed, numbers, done } = writer(), dir = mkdtempSync(join(tmpdir(), 'filmpack-'));
  const slot = j.materials.find(m => m.normalTexture)?.normalTexture, normal = slot && j.images[j.textures[slot.index].extensions?.EXT_texture_webp?.source ?? j.textures[slot.index].source!], view = normal && j.bufferViews[normal.bufferView];
  const loss = view && lost(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), edges.slopes, dir);
  // Pieces that share their corners keep them shared.
  const groups = new Map<string, Primitive[]>();
  for (const m of j.meshes) for (const p of m.primitives) {
    const key = JSON.stringify([p.attributes, p.targets]);
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  for (const group of groups.values()) {
    const all = group.map(p => Uint32Array.from(read(j, bin, j.accessors[p.indices]))), index = new Uint32Array(all.reduce((n, a) => n + a.length, 0));
    all.reduce((at, a) => {
      index.set(a, at);
      return at + a.length;
    }, 0);
    const before = index.slice(), [to, unique] = MeshoptEncoder.reorderMesh(index, group.length === 1, true), { attributes, targets } = group[0];
    const place = (name: string, i: number) => {
      const a = j.accessors[i], x = read(j, bin, a);
      if (name === '_SURFACE' && loss) grainy(x as Float32Array, read(j, bin, j.accessors[attributes.TEXCOORD_0]) as Float32Array, before, loss);
      const k = sizes[a.type], y = new (x.constructor as Float32ArrayConstructor)(unique * k);
      for (let v = 0; v < a.count; v++) if (to[v] < unique) for (let c = 0; c < k; c++) y[to[v] * k + c] = x[v * k + c];
      // A face shape that moves a corner by less than a fiftieth of a millimetre does not move it.
      if (name === 'shape POSITION') for (let o = 0; o < y.length; o += 3) if (Math.hypot(y[o], y[o + 1], y[o + 2]) < 2e-5) y.fill(0, o, o + 3);
      if (name === 'shape NORMAL') for (let o = 0; o < y.length; o += 3) if (Math.hypot(y[o], y[o + 1], y[o + 2]) < 4e-3) y.fill(0, o, o + 3);
      return numbers({ ...a, count: unique }, name, y);
    };
    const own = Object.fromEntries(Object.entries(attributes).map(([n, i]) => [n, place(n, i)])), shapes = targets?.map(t => Object.fromEntries(Object.entries(t).map(([n, i]) => [n, place('shape ' + n, i)])));
    let at = 0;
    group.forEach((p, n) => {
      const part = index.subarray(at, (at += all[n].length)), wide = unique > 65535, data = wide ? Uint32Array.from(part) : Uint16Array.from(part);
      const view = squeezed(new Uint8Array(data.buffer), data.length, wide ? 4 : 2, 'TRIANGLES');
      p.indices = accessors.push({ bufferView: view, componentType: wide ? 5125 : 5123, count: data.length, type: 'SCALAR' }) - 1;
      p.attributes = own;
      if (shapes) p.targets = shapes;
    });
  }
  for (const s of j.skins) s.inverseBindMatrices = numbers(j.accessors[s.inverseBindMatrices], 'joints', read(j, bin, j.accessors[s.inverseBindMatrices]));
  const source = (slot?: Slot) => slot && (j.textures[slot.index].extensions?.EXT_texture_webp?.source ?? j.textures[slot.index].source), use = new Map<number, Kind>();
  for (const m of j.materials) for (const [slot, kind] of [[m.pbrMetallicRoughness?.baseColorTexture, 'colour'], [m.normalTexture, 'slopes'], [m.pbrMetallicRoughness?.metallicRoughnessTexture, 'surface']] as const) {
    const s = source(slot);
    if (s !== undefined) use.set(s, kind);
  }
  const said: Record<string, number> = {};
  j.images?.forEach((image, i) => {
    const kind = use.get(i), v = j.bufferViews[image.bufferView], was = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), data = kind ? picture(was, kind, edges[kind], dir) : was;
    if (kind && kind !== 'colour') image.name = `${kind}.stack`;
    said[kind ?? 'other'] = data.length;
    image.bufferView = views.push({ buffer: 0, byteOffset: put(data), byteLength: data.length }) - 1;
    // The loader calls a picture by the name of the texture first.
    for (const t of j.textures) if ((t.extensions?.EXT_texture_webp?.source ?? t.source) === i) (t as { name?: string }).name = image.name;
  });
  rmSync(dir, { recursive: true });
  return { data: done(j), pictures: said };
}
/** Always near the camera: at 1024 the white stitches on her shorts go soft. Four times the memory for this one picture. */
const finer: Record<string, number> = { heroine: 2048 };
if (process.argv[1].endsWith('filmpack/pack.ts')) {
  const [out, ...rest] = process.argv.slice(2), edge = (k: string, d: number) => Number(rest.find(a => a.startsWith(k + '='))?.slice(k.length + 1) ?? d);
  mkdirSync(out, { recursive: true });
  for (const file of rest.filter(a => a.endsWith('.glb'))) {
    const { data, pictures } = pack(file, { colour: edge('colour', finer[basename(file, '.glb')] ?? 1024), slopes: edge('slopes', 1024), surface: edge('surface', 512) }), kb = (n: number) => Math.round(n / 1000);
    writeFileSync(join(out, basename(file)), data);
    console.log(`${basename(file)}: ${kb(readFileSync(file).length)} -> ${kb(data.length)} KB, pictures ${Object.entries(pictures).map(([k, n]) => `${k} ${kb(n)}`).join(' ')}`);
  }
}
