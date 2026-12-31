// Takes a limb off any figure. The meshes are split along a plane across the limb, so that a stub stays; cloth tears further back
// than skin. On the real outline of the cut grows a wound: torn skin, flesh, bone, drips. `sever` also gives back what flies off.
import { Bone, BufferAttribute, BufferGeometry, Color, DetachedBindMode, Group, Matrix4, Mesh, MeshStandardMaterial, SRGBColorSpace, Skeleton, SkinnedMesh, Vector3, type Object3D } from 'three/webgpu';
import { indexedNormals } from '../../src/render/props/indexedNormals';
import { flat, ready } from './crowd';
import { dress, type Figure } from './figure';
import { classes, classOf, type Shared } from './surfaces';

const hand = 'foreArm|hand|index|middle|little|thumb|weaponSocket';
/** Joint that is cut, the one it points to, how far down between them, and the joints that go with it. */
const limbs: Record<string, { bone: string; next: string; at: number; own: RegExp; beyond: RegExp }> = {
  head: { bone: 'neck', next: 'head', at: 0.45, own: /^neck/, beyond: /^(head|eye|jaw|pony|hair|brow|lid)/ },
};
for (const s of ['L', 'R']) {
  limbs['arm' + s] = { bone: 'arm' + s, next: 'foreArm' + s, at: 0.55, own: new RegExp(`^arm.*${s}$`), beyond: new RegExp(`^(${hand}).*${s}$`) };
  limbs['foreArm' + s] = { bone: 'foreArm' + s, next: 'hand' + s, at: 0.4, own: new RegExp(`^foreArm.*${s}$`), beyond: new RegExp(`^(${hand.slice(8)}).*${s}$`) };
  limbs['leg' + s] = { bone: 'leg' + s, next: 'shin' + s, at: 0.5, own: new RegExp(`^(leg|knee)${s}$`), beyond: new RegExp(`^(shin|foot|toe)${s}$`) };
  limbs['shin' + s] = { bone: 'shin' + s, next: 'foot' + s, at: 0.35, own: new RegExp(`^shin${s}$`), beyond: new RegExp(`^(foot|toe)${s}$`) };
}
const nameOf = (m: Mesh) => ((m.userData.original ?? m.material) as MeshStandardMaterial).name;
const worn = /^(cloth|denim|leather|rubber|metal)$/;
/** What a corner is made of: a mesh may hold several classes, named by `_surface`. */
const stuff = (m: Mesh) => {
  const kind = classOf(nameOf(m)), own = kind === 'figure' ? m.geometry.attributes._surface : undefined, of = (c: string) => ({ skin: c === 'skin', soft: worn.test(c) });
  const whole = of(kind), list = own && classes.map(of);
  return own ? (i: number) => list![Math.round(own.getX(i)) % 16] : () => whole;
};
const wounded = (m: Mesh) => m.name.startsWith('wound');
const turns = 48, full = Math.PI * 2;

// A figure is split many times. Number coincident corners once on the immutable source mesh.
// A representative need not survive the split, so each piece still chooses its own first corner.
type Positions = BufferGeometry['attributes'][string];
const seams = new WeakMap<Positions, Uint32Array>();
function seamOf(at: Positions) {
  const known = seams.get(at);
  if (known) return known;
  const ids = new Uint32Array(at.count), spot = new Map<number, number>(), step = (x: number) => (Math.round(x * 5e4) + 65536) & 131071;
  for (let v = 0; v < at.count; v++) {
    const key = (step(at.getX(v)) * 131072 + step(at.getY(v) - 1.3)) * 131072 + step(at.getZ(v));
    let id = spot.get(key);
    if (id === undefined) spot.set(key, (id = v));
    ids[v] = id;
  }
  seams.set(at, ids);
  return ids;
}

/** A second cut uses the seam of what the first cut left. */
export function prepareSeam(g: BufferGeometry) {
  seamOf(g.attributes.position);
}

/** Takes out tiny pieces that hang on nothing any more: a thread of a fringe whose root is on the other side. */
function crumbs(at: Positions, from: number[], share: number[], out: number[], few = 14) {
  const up = new Uint32Array(from.length), root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const ids = seamOf(at), first = new Int32Array(at.count).fill(-1);
  for (let i = 0; i < from.length; i++) {
    up[i] = i;
    if (share[i]) continue;
    const id = ids[from[i]];
    if (first[id] < 0) first[id] = i;
    else up[i] = first[id];
  }
  for (let i = 0; i < out.length; i += 3) { up[root(out[i])] = root(out[i + 1]); up[root(out[i + 1])] = root(out[i + 2]); }
  const size = new Uint32Array(from.length), torn = new Uint8Array(from.length);
  for (let i = 0; i < out.length; i += 3) size[root(out[i])]++;
  for (let i = 0; i < share.length; i++) if (share[i]) torn[root(i)] = 1;
  let n = 0;
  for (let i = 0; i < out.length; i += 3) {
    const r = root(out[i]);
    if (!torn[r] || size[r] > few) for (let k = 0; k < 3; k++) out[n++] = out[i + k];
  }
  out.length = n;
}
/** A shape known by its corners only, a tenth of its weight, until somebody wants it. */
type Pattern = [Uint32Array, (readonly [number, number, number])[], Uint16Array | Uint32Array, boolean];
type Made = { pattern?: Pattern; triangles: number; get(): BufferGeometry };
/** The part of a mesh where `f` is below 0. New corners lie where an edge crosses 0. */
function split(m: SkinnedMesh, f: Float32Array, stiff = false): Made | null | undefined {
  // Most meshes lie entirely on one side, especially when cutting a second limb.
  let other = 1;
  while (other < f.length && (f[other] < 0) === (f[0] < 0)) other++;
  if (other === f.length) return f[0] < 0 ? undefined : null;
  const g = m.geometry, index = g.index!.array, from: number[] = [], to: number[] = [], share: number[] = [], out: number[] = [], count = f.length, seen = new Map<number, number>(), kept = new Int32Array(count).fill(-1);
  const old = (i: number) => {
    let n = kept[i];
    if (n < 0) { n = kept[i] = from.length; from.push(i); to.push(i); share.push(0); }
    return n;
  };
  const between = (a: number, b: number) => {
    if (a > b) [a, b] = [b, a];
    const key = a * count + b;
    let n = seen.get(key);
    if (n === undefined) { seen.set(key, (n = from.length)); from.push(a); to.push(b); share.push(f[a] / (f[a] - f[b])); }
    return n;
  };
  let whole = true;
  for (let i = 0; i < index.length; i += 3) {
    const A = index[i], B = index[i + 1], C = index[i + 2], in3 = +(f[A] < 0) + +(f[B] < 0) + +(f[C] < 0);
    if (in3 === 3) { out.push(old(A), old(B), old(C)); continue; }
    whole = false;
    if (!in3) continue;
    const t = [A, B, C], ring: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3];
      if (f[a] < 0) ring.push(old(a));
      if (f[a] < 0 !== f[b] < 0) ring.push(between(a, b));
    }
    for (let k = 2; k < ring.length; k++) out.push(ring[0], ring[k - 1], ring[k]);
  }
  if (whole) return undefined;
  if (seen.size) crumbs(g.attributes.position, from, share, out);
  if (!out.length) return null;
  const n = from.length, few = Uint32Array.from(from), index16 = n < 65536 ? Uint16Array.from(out) : Uint32Array.from(out), fresh = [...seen.values()].filter(i => share[i]).map(i => [i, to[i], share[i]] as const);
  return fromPattern(g,[few,fresh,index16,stiff]);
}
function fromPattern(g: BufferGeometry, pattern: Pattern): Made {
  let got: BufferGeometry | undefined;
  return {pattern, triangles: pattern[2].length / 3, get: () => (got ??= fill(g,...pattern))};
}
/** `from`: the old corner of each new one; `fresh`: those on the way to a second one, and how far. */
function fill(g: BufferGeometry, from: Uint32Array, fresh: (readonly [at: number, to: number, share: number])[], index: Uint16Array | Uint32Array, stiff: boolean) {
  const made = new BufferGeometry(), n = from.length;
  type Any = { itemSize: number; getComponent(i: number, k: number): number };
  const mix = (a: Any) => {
    const s = a.itemSize, d = new Float32Array(n * s);
    const old = flat(a);
    for (let i = 0; i < n; i++) for (let k = 0, v = from[i] * s; k < s; k++) d[i * s + k] = old[v + k];
    for (const [i, to, share] of fresh) for (let k = 0; k < s; k++) d[i * s + k] += (a.getComponent(to, k) - d[i * s + k]) * share;
    return new BufferAttribute(d, s);
  };
  const { skinIndex, skinWeight } = g.attributes;
  for (const [name, a] of Object.entries(g.attributes)) if (!/^skin/.test(name)) made.setAttribute(name, name === '_shape' ? new BufferAttribute(Float32Array.from(from, i => a.getX(i)), 1) : mix(a as Any));
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), J = flat(skinIndex), W = flat(skinWeight);
  for (let i = 0; i < n; i++) for (let k = 0, v = from[i] * 4; k < 4; k++) { si[i * 4 + k] = J[v + k]; sw[i * 4 + k] = W[v + k]; }
  for (const [i, to, share] of fresh) {
    const sum = new Map<number, number>();
    for (const [v, w] of [[from[i], 1 - share], [to, share]]) for (let k = 0; k < 4; k++) {
      const x = skinWeight.getComponent(v, k) * w;
      if (x) sum.set(skinIndex.getComponent(v, k), (sum.get(skinIndex.getComponent(v, k)) ?? 0) + x);
    }
    four(sum, si, sw, i);
  }
  made.setAttribute('skinIndex', new BufferAttribute(si, 4));
  made.setAttribute('skinWeight', new BufferAttribute(sw, 4));
  // Without a head there is no face to move.
  // Keep the whole body's shader layout. Negative indices already mean
  // a fixed corner in the face shader, including after a second cut.
  if (stiff && made.attributes._shape) made.attributes._shape.array.fill(-1);
  if (!stiff) for (const [name, list] of Object.entries(g.morphAttributes)) (made.morphAttributes as Record<string, BufferAttribute[]>)[name] = list!.map(a => Object.assign(mix(a as Any), { name: a.name }));
  made.morphTargetsRelative = g.morphTargetsRelative;
  made.setIndex(new BufferAttribute(index, 1));
  return made;
}
function four(sum: Map<number, number>, si: Uint16Array, sw: Float32Array, i: number) {
  const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = top.reduce((a, t) => a + t[1], 0) || 1;
  top.forEach(([j, w], k) => ((si[i * 4 + k] = j), (sw[i * 4 + k] = w / all)));
}
/** Small copies of colour maps. Reading one pixel of a large picture brings all of it back from the graphics card and holds the page for a fifth of a second. */
type Swatch = Pick<ImageData, 'data' | 'width' | 'height'>;
const swatches = new WeakMap<object, Swatch>();
/** A picture that is packed for the graphics card cannot be drawn any more, it brings a small plain copy along (filmpack). */
const brought = (image: object) => (image as { plain?: Swatch }).plain;
/** Makes the small copies for a figure, off the page's own thread. `cut` works without. */
export async function swatch(meshes: Mesh[]) {
  for (const m of meshes) {
    const image = ((m.userData.original ?? m.material) as MeshStandardMaterial).map?.image as (ImageBitmap | HTMLImageElement) | undefined, side = 256;
    if (!image?.width || swatches.has(image) || brought(image)) continue;
    const small = await createImageBitmap(image, { resizeWidth: side, resizeHeight: side }), flat = document.createElement('canvas');
    flat.width = flat.height = side;
    const x = flat.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(small, 0, 0);
    small.close();
    swatches.set(image, x.getImageData(0, 0, side, side));
  }
}
/** Painted colour of a vertex. */
function painted(m: Mesh, v: number) {
  const o = (m.userData.original ?? m.material) as MeshStandardMaterial, c = new Color(1, 1, 1), image = o.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined, uv = m.geometry.attributes.uv, paint = m.geometry.attributes.color;
  const small = image && (brought(image) ?? swatches.get(image));
  if (small && uv) {
    const at = (x: number, n: number) => Math.floor((x - Math.floor(x)) * n), i = (at(uv.getY(v), small.height) * small.width + at(uv.getX(v), small.width)) * 4;
    c.setRGB(small.data[i] / 255, small.data[i + 1] / 255, small.data[i + 2] / 255, SRGBColorSpace);
  } else if (image?.width && uv) {
    const flat = document.createElement('canvas'), wrap = (x: number) => x - Math.floor(x);
    flat.width = flat.height = 1;
    const x = flat.getContext('2d')!;
    x.drawImage(image, Math.floor(wrap(uv.getX(v)) * image.width), Math.floor(wrap(uv.getY(v)) * image.height), 1, 1, 0, 0, 1, 1);
    const [r, g, b] = x.getImageData(0, 0, 1, 1).data;
    c.setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
  }
  c.multiply(o.color);
  if (paint) c.multiply(new Color(paint.getX(v), paint.getY(v), paint.getZ(v)));
  return c;
}

type Place = { o: Vector3; a: Vector3; u: Vector3; v: Vector3; /** Outline of the cut by angle, metres. */ flesh: Float32Array; /** No sleeve around it. */ bare: boolean; size: number; tone: Color; weight: Map<number, number>; limb: string };
/** Radius over the angle: gaps filled, corners softened. */
const outline = (r: Float32Array) => {
  const got = [...r.keys()].filter(i => r[i] > 0);
  if (got.length < 5) return undefined;
  let out = r.map((x, i) => {
    if (x) return x;
    let a = 1, b = 1;
    while (!r[(i + a) % turns]) a++;
    while (!r[(i - b + turns * 2) % turns]) b++;
    return (r[(i + a) % turns] * b + r[(i - b + turns * 2) % turns] * a) / (a + b);
  });
  for (let n = 0; n < 2; n++) out = out.map((x, i) => x * 0.5 + (out[(i + 1) % turns] + out[(i + turns - 1) % turns]) * 0.25);
  return out;
};
/** `side` -1: what stays on the body, 1: on the part that flies off. */
/** `old`: from long ago, dark and dry, and nothing drips. */
function wound(p: Place, side: 1 | -1, skeleton: SkinnedMesh['skeleton'], old = false) {
  const { size: R, limb } = p, d = p.a.clone().multiplyScalar(-side), pos: number[] = [], col: number[] = [], index: number[] = [], x = new Vector3();
  const { flesh } = p, seed = limb.charCodeAt(0) + limb.length + side;
  const [red, deep, bright, bone, marrow] = (old ? ['#3a261b', '#1d1512', '#4b3423', '#9c8a66', '#35281f'] : ['#8c0d16', '#4a050b', '#b81822', '#f2dfb8', '#a8483c']).map(x => new Color(x)), c = new Color();
  const at = (angle: number, r: number, h: number, colour: Color) => {
    x.copy(p.o).addScaledVector(p.u, Math.cos(angle) * r).addScaledVector(p.v, Math.sin(angle) * r).addScaledVector(d, h);
    pos.push(x.x, x.y, x.z);
    col.push(colour.r, colour.g, colour.b);
    return pos.length / 3 - 1;
  };
  const near = (r: Float32Array, angle: number) => {
    const t = ((((angle / full) % 1) + 1) % 1) * turns, i = Math.floor(t);
    return r[i % turns] + (r[(i + 1) % turns] - r[i % turns]) * (t - i);
  };
  const quad = (a: number, b: number, e: number, f: number) => (side < 0 ? index.push(a, b, e, b, f, e) : index.push(a, e, b, b, e, f));
  /** Rings from the outside in; `n` corners each. */
  const lathe = (rings: ((angle: number, i: number) => [r: number, h: number, colour: Color])[], n = turns) => {
    const rows = rings.map(ring => Array.from({ length: n }, (_, i) => at((i / n) * full, ...ring((i / n) * full, i))));
    for (let k = 1; k < rows.length; k++) for (let i = 0; i < n; i++) quad(rows[k - 1][i], rows[k - 1][(i + 1) % n], rows[k][i], rows[k][(i + 1) % n]);
  };
  // Torn skin: an uneven lip that curls outwards. Under a sleeve the skin begins further back.
  const torn = (a: number) => 0.5 + 0.28 * Math.sin(a * 5 + seed) + 0.22 * Math.sin(a * 9 + seed * 2.3), sore = p.tone.clone().lerp(bright, 0.45), raw = p.tone.clone().lerp(red, 0.8);
  // The rigid base of a wound must stop short of the crease where the sleeve bends into the chest.
  const depth = p.bare ? 0.22 : side < 0 && limb.startsWith('arm') ? 0.6 : 1.1;
  lathe([
    a => [near(flesh, a) * (p.bare ? 0.96 : 0.72), -R * depth, p.tone],
    a => [near(flesh, a) * 1.0, -R * 0.14, p.tone],
    a => [near(flesh, a) * 1.07, -R * 0.02, sore],
    a => [near(flesh, a) * (1.06 + 0.1 * torn(a)), R * (0.04 + 0.16 * torn(a)), raw],
    a => [near(flesh, a) * (0.98 + 0.05 * torn(a)), R * (0.06 + 0.13 * torn(a)), raw],
    a => [near(flesh, a) * 0.92, R * 0.01, deep],
  ]);
  // Flesh: a raised, lumpy cushion with a dark groove around the bone.
  const lump = (a: number, q: number) => 0.055 * Math.sin(a * 3 + seed + q * 4) + 0.04 * Math.sin(a * 7 - seed * 1.7 + q * 9);
  lathe([0.95, 0.9, 0.8, 0.66, 0.5, 0.4, 0.34].map((q, k) => (a: number) => {
    const l = lump(a, q) * (k ? 1 : 0), h = [0.0, 0.16, 0.28, 0.34, 0.3, 0.2, 0.08][k];
    return [near(flesh, a) * q * (1 + l * 0.3), R * (h + l), c.copy([deep, red, bright, red, red, deep, deep][k]).lerp(deep, Math.max(0, -l * 5)).clone()];
  }));
  // Bone: a broken end that stands out, with its dark middle.
  const chip = (a: number) => 0.05 * Math.sin(a * 3 + seed) + 0.035 * Math.sin(a * 5 + 1), B = R * 0.3;
  lathe([() => [B * 0.9, 0, bone], () => [B * 0.94, R * 0.4, bone], a => [B * 1.06, R * (0.52 + chip(a)), bone], a => [B * 0.98, R * (0.6 + chip(a)), bone], a => [B * 0.66, R * (0.6 + chip(a)), bone], a => [B * 0.52, R * (0.55 + chip(a) * 0.5), marrow], () => [B * 0.01, R * 0.5, marrow]], 20);
  // Drips: thick drops that hang from the lip. The way down is away from the body, on a neck back over the skin.
  const down = side < 0 && limb === 'head' ? -1 : 1;
  for (const [a, long, fat] of old ? [] : side < 0 ? [[0.35, 0.75, 0.085], [1.5, 0.45, 0.07], [2.5, 0.95, 0.095], [3.9, 0.55, 0.075], [5.1, 0.8, 0.085]] : [[0.8, 0.4, 0.075], [2.9, 0.55, 0.085], [4.7, 0.35, 0.07]]) {
    const r0 = near(flesh, a) * (down < 0 ? 1.09 : 1.06), n = 9, m = 7, w = (t: number) => R * fat * (t < 0.08 ? 0.9 : 0.55 + 0.75 * Math.pow(t, 2.2)) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.82) / 0.18), 2)));
    const rows = Array.from({ length: n }, (_, k) => {
      const t = k / (n - 1), h = down * R * (0.12 + long * t) - (down < 0 ? -R * 0.24 : 0);
      return Array.from({ length: m }, (_, i) => {
        const q = (i / m) * full, s = w(t);
        return at(a + (Math.cos(q) * s) / r0, r0 + Math.sin(q) * s, h, t > 0.7 ? bright : red);
      });
    });
    for (let k = 1; k < n; k++) for (let i = 0; i < m; i++) if (down > 0) quad(rows[k - 1][(i + 1) % m], rows[k - 1][i], rows[k][(i + 1) % m], rows[k][i]); else quad(rows[k - 1][i], rows[k - 1][(i + 1) % m], rows[k][i], rows[k][(i + 1) % m]);
  }
  const g = new BufferGeometry(), n = pos.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) four(p.weight, si, sw, i);
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('skinIndex', new BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
  g.setIndex(index);
  indexedNormals(g);
  const m = new SkinnedMesh(g, old ? dried : everybody);
  m.name = 'wound_' + limb;
  m.frustumCulled = false;
  m.bind(skeleton, new Matrix4());
  return m;
}
const everybody = new MeshStandardMaterial({ vertexColors: true, roughness: 0.34 });
everybody.name = 'leather_wound';
everybody.userData.everybody = true;
const dried = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
dried.name = everybody.name;
dried.userData.everybody = true;
type Half = { limb: string; removed: Record<string, number>; place?: Place };
/** Where a limb is cut: the same for a figure that has lost another one. */
type Plan = { o: Vector3; reach: number; size: number; place?: Place };
/** Works out both halves; `body` and `part` are applied by the caller. `plan`: known from the whole figure. */
function halves(f: Pick<Figure, 'meshes'>, limb: string, plan?: Plan) {
  const { bone, next, at, own, beyond } = limbs[limb], meshes = (f.meshes as SkinnedMesh[]).filter(m => m.isSkinnedMesh && m.geometry.index && m.visible), bones = meshes[0].skeleton.bones;
  const joint = (n: string) => { const i = bones.findIndex(b => b.name === n); return new Vector3().setFromMatrixPosition(new Matrix4().copy(meshes[0].skeleton.boneInverses[i]).invert()); };
  // A joint of its own kind (cheek, tail of hair) goes where the joint it hangs on goes.
  const side = (b: Object3D | null): number => (!b ? 0 : beyond.test(b.name) ? 2 : own.test(b.name) ? 1 : bones.includes(b.parent as never) ? side(b.parent) : 0);
  const from = joint(bone), to = joint(next), a = to.clone().sub(from), o = from.clone().addScaledVector(a, at), long = a.length();
  a.normalize();
  const u = new Vector3(0, 0, 1).addScaledVector(a, -a.z).normalize(), v = new Vector3().crossVectors(a, u), x = new Vector3();
  const skin = new Float32Array(turns), hull = new Float32Array(turns), weight = new Map<number, number>(), tone = { d: 1e9, c: new Color('#c98a62'), at: undefined as undefined | [Mesh, number] };
  // The joints rarely run through the middle of the flesh: the wound sits in the middle of what is cut.
  const lo = [1e9, 1e9], hi = [-1e9, -1e9];
  if (plan) o.copy(plan.o);
  else for (const m of meshes) if (!wounded(m)) {
    const made = stuff(m);
    const rest = m.userData.rest as Float32Array, { skinIndex, skinWeight } = m.geometry.attributes, mine = m.skeleton.bones.map(side);
    for (let i = 0; i < rest.length / 3; i++) {
      if (!made(i).skin && (!made(i).soft || limb === 'head')) continue;
      x.fromArray(rest, i * 3).sub(o);
      if (Math.abs(x.dot(a)) > long * 0.14) continue;
      let w = 0;
      for (let k = 0; k < 4; k++) if (mine[skinIndex.getComponent(i, k)]) w += skinWeight.getComponent(i, k);
      const at = [x.dot(u), x.dot(v)];
      if (w > 0.5 && Math.hypot(...at) < long * 1.1) for (const k of [0, 1]) { lo[k] = Math.min(lo[k], at[k]); hi[k] = Math.max(hi[k], at[k]); }
    }
  }
  if (hi[0] > lo[0]) o.addScaledVector(u, (lo[0] + hi[0]) / 2).addScaledVector(v, (lo[1] + hi[1]) / 2);
  const data = meshes.map(m => {
    const rest = m.userData.rest as Float32Array, n = rest.length / 3, { skinIndex, skinWeight } = m.geometry.attributes, kind = m.skeleton.bones.map(side);
    const along = new Float32Array(n), angle = new Float32Array(n), mine = new Float32Array(n), far = new Float32Array(n), out = new Float32Array(n);
    // `_LOOSE` in the file: a skirt that follows the legs but belongs to the body.
    const loose = m.geometry.attributes._loose, made = stuff(m), J = flat(skinIndex), W = flat(skinWeight), healed = !wounded(m);
    let tint = -1;
    for (let i = 0; i < n; i++) {
      if (!loose || loose.getX(i) < 0.5) for (let k = 0; k < 4; k++) {
        const t = kind[J[i * 4 + k]], w = W[i * 4 + k];
        if (t) mine[i] += w;
        if (t === 2) far[i] += w;
      }
      if (!mine[i] && !far[i]) continue;
      x.fromArray(rest, i * 3).sub(o);
      along[i] = x.dot(a);
      const p = x.dot(u), q = x.dot(v);
      angle[i] = Math.atan2(q, p);
      out[i] = Math.sqrt(p * p + q * q);
      if (!plan && healed && mine[i] > 0.5 && made(i).skin && Math.abs(along[i]) + out[i] * 0.2 < tone.d) { tone.d = Math.abs(along[i]) + out[i] * 0.2; tint = i; }
    }
    if (plan) return { m, along, angle, mine, far, out };
    if (tint >= 0) tone.at = [m, tint];
    // The outline of the cut.
    const ix = m.geometry.index!.array;
    if (!wounded(m)) for (let i = 0; i < ix.length; i += 3) for (let k = 0; k < 3; k++) {
      const p = ix[i + k], q = ix[i + ((k + 1) % 3)];
      if (mine[p] < 0.5 || mine[q] < 0.5 || (along[p] < 0) === (along[q] < 0)) continue;
      const { skin: sk, soft: cl } = made(p);
      if (!sk && !cl) continue;
      if (cl && limb === 'head') continue;
      const t = along[p] / (along[p] - along[q]), r = out[p] + (out[q] - out[p]) * t, slot = Math.floor(((angle[p] / full + 1) % 1) * turns) % turns;
      if (r > long * 1.1) continue;
      if (sk) skin[slot] = Math.max(skin[slot], r);
      hull[slot] = Math.max(hull[slot], r);
      for (let e = 0; e < 4; e++) {
        const j = skinIndex.getComponent(p, e), w = skinWeight.getComponent(p, e);
        if (w) weight.set(j, (weight.get(j) ?? 0) + w);
      }
    }
    return { m, along, angle, mine, far, out };
  });
  let { reach, size, place } = plan ?? { reach: 0, size: 0 } as Plan;
  const margin = 1.4;
  if (!plan) {
    if (tone.at) tone.c = painted(...tone.at);
    // Cloth of the trunk that follows the limb a little (an armhole, a vest) lies far outside the outline: it stays.
    const wide = [...hull].filter(r => r > 0).sort((a, b) => a - b);
    reach = (wide[wide.length >> 1] ?? long) * margin;
    for (let i = 0; i < turns; i++) if (hull[i] > reach) hull[i] = 0;
    const bare = outline(skin), all = outline(hull);
    // A thin arm in a wide sleeve would leave a wound nobody sees: it fills the sleeve.
    const tight = bare && all && bare.every((r, i) => r > all[i] * 0.8), use = tight ? bare : all?.map((r, i) => Math.max(r * 0.8, Math.min(r * 0.92, bare?.[i] ?? 0)));
    size = use ? use.reduce((n, r) => n + r, 0) / turns : long * 0.3;
    place = use && { o, a, u, v, flesh: use, bare: !!tight, size, tone: tone.c, weight, limb };
  }
  /** Below 0: stays on the body. Cloth is torn away on both sides of the wound. */
  const field = ({ m, along, angle, mine, far, out }: (typeof data)[0], side: 1 | -1) => {
    const f = new Float32Array(along.length), made = stuff(m);
    // A wound further out belongs to the limb as a whole.
    const lost = wounded(m) && limb !== m.name.slice(6) ? 1 : 0;
    const sleeve = side < 0 && limb.startsWith('arm'), radius = reach / margin;
    for (let i = 0; i < f.length; i++) {
      // Far from the limb: well on the side of the body.
      if (!mine[i] && !far[i]) { f[i] = side < 0 ? -0.5 * long : 0.5 * long; continue; }
      const cl = made(i).soft && limb !== 'head', tear = made(i).skin ? 0.03 : cl ? 0.16 : 0;
      const w = angle[i], jag = tear * size * (Math.abs((((w * 11) / full + 9.3) % 1) * 2 - 1) * 1.4 + Math.sin(w * 4 + 1) * 0.6), shift = cl ? size * 0.3 * side : 0;
      // The underarm folds against the chest. Cut it on a slant and recess the lining behind the outer sleeve.
      const recess = sleeve && cl ? Math.max(0, out[i] * Math.sin(w) * Math.sign(a.x), radius - out[i]) : 0;
      const plane = along[i] - shift - jag * side + recess;
      f[i] = Math.min(Math.max(plane, (far[i] - 0.6) * long), lost && mine[i] > 0.5 ? long : (mine[i] - 0.5) * long, cl && far[i] < 0.5 && along[i] < size ? reach - out[i] : 1e9) || 1e-7;
      if (side > 0) f[i] = -f[i];
    }
    return f;
  };
  return { data, place, plan: { o, reach, size, place } as Plan, field, skeleton: meshes[0].skeleton };
}
function apply(f: Pick<Figure, 'meshes'>, limb: string, side: 1 | -1, h: ReturnType<typeof halves>) {
  const half: Half = { limb, removed: {}, place: h.place };
  const swap: { m: SkinnedMesh; g: Made | null }[] = [];
  for (const d of h.data) {
    const g = split(d.m, h.field(d, side), limb === 'head' && side < 0);
    if (g === undefined) continue;
    half.removed[nameOf(d.m)] = (half.removed[nameOf(d.m)] ?? 0) + Math.round(d.m.geometry.index!.count / 3 - (g?.triangles ?? 0));
    swap.push({ m: d.m, g });
  }
  return { half, swap };
}
/** Splits one limb off in place. `part`: keep the limb and drop the body. For the lab, before the figure is dressed. */
export function cut(f: Figure, names: string[], part = false) {
  return names.map(limb => {
    // Not dressed yet: the rest places have to be split too.
    for (const m of f.meshes) if (!m.geometry.attributes._rest) m.geometry.setAttribute('_rest', new BufferAttribute(m.userData.rest as Float32Array, 3));
    const h = halves(f, limb), side = part ? 1 : -1, { half, swap } = apply(f, limb, side, h);
    for (const m of [...f.meshes]) {
      const s = swap.find(s => s.m === m);
      if (s?.g) { m.geometry = s.g.get(); m.userData.rest = m.geometry.attributes._rest.array; }
      else if (s) { f.meshes = f.meshes.filter(x => x !== m); m.removeFromParent(); }
    }
    add(f, h, side, limb);
    return { limb, removed: half.removed, bare: h.place?.bare, widthCm: h.place && +(h.place.size * 200).toFixed(1) };
  });
}
function add(f: Figure, h: Pick<ReturnType<typeof halves>, 'place'|'skeleton'>, side: 1 | -1, limb: string, into = f.meshes[0].parent as Object3D, old = false) {
  if (!h.place) return void console.warn(`no wound at ${limb}: the cut meets no closed skin or cloth`);
  const w = wound(h.place, side, h.skeleton, old);
  into.add(w);
  w.updateMatrixWorld(true);
  w.bindMatrixInverse.copy(w.matrixWorld).invert();
  w.userData.rest = (w.geometry.attributes.position.array as Float32Array).slice();
  f.meshes.push(w);
  return w;
}
const bone = new Matrix4(), p = new Vector3(), q = new Vector3();
/** A skinned mesh as it stands now, as plain corners in the space of `inside`. */
function baked(m: SkinnedMesh, g: BufferGeometry, inside: Matrix4, crowd?: Shared['crowd']) {
  const { position, normal, tangent, skinIndex, skinWeight } = g.attributes, n = position.count, out = new BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), T = tangent && new Float32Array(n * 4);
  const skin = m.skeleton.bones.map((b, i) => new Matrix4().multiplyMatrices(b.matrixWorld, m.skeleton.boneInverses[i]).multiply(m.bindMatrix).premultiply(inside));
  const J = flat(skinIndex), W = flat(skinWeight), A = flat(position), B = flat(normal), C = tangent && flat(tangent), S = new Float64Array(12), shape = m.userData.weights && g.attributes._shape, morphs = (m.morphTargetInfluences ?? []).flatMap((w, k) => (Math.abs(w) < 1e-4 ? [] : [[w, g.morphAttributes.position?.[k], g.morphAttributes.normal?.[k]] as const]));
  const turn = (x: number, y: number, z: number, to: Float32Array, at: number) => {
    const a = S[0] * x + S[1] * y + S[2] * z, b = S[4] * x + S[5] * y + S[6] * z, c = S[8] * x + S[9] * y + S[10] * z, l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
    to[at] = a * l; to[at + 1] = b * l; to[at + 2] = c * l;
  };
  // Rigid islands (hair, hats and boots) can share a joint matrix
  // across thousands of consecutive vertices.
  let previous = -1;
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    const rigid = W[j] === 1 && !W[j+1] && !W[j+2] && !W[j+3] ? J[j] : -1;
    if (rigid >= 0) {
      if (rigid !== previous) {
        const e = skin[rigid].elements;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) S[r * 4 + c] = e[c * 4 + r];
      }
    } else {
      S.fill(0);
      for (let k = j; k < j + 4; k++) {
        const w = W[k];
        if (!w) continue;
        const e = skin[J[k]].elements;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) S[r * 4 + c] += e[c * 4 + r] * w;
      }
    }
    previous = rigid;
    p.set(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]); q.set(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]);
    for (const [w, a, b] of morphs) {
      if (a) { p.x += a.getX(i) * w; p.y += a.getY(i) * w; p.z += a.getZ(i) * w; }
      if (b) { q.x += b.getX(i) * w; q.y += b.getY(i) * w; q.z += b.getZ(i) * w; }
    }
    if (shape && shape.getX(i) >= 0) crowd?.bend(shape.getX(i), m.userData.weights as Float32Array, p, q);
    const { x, y, z } = p;
    for (let r = 0; r < 3; r++) P[i * 3 + r] = S[r * 4] * x + S[r * 4 + 1] * y + S[r * 4 + 2] * z + S[r * 4 + 3];
    turn(q.x, q.y, q.z, N, i * 3);
    if (T) { turn(C![i * 4], C![i * 4 + 1], C![i * 4 + 2], T, i * 4); T[i * 4 + 3] = C![i * 4 + 3]; }
  }
  for (const [name, a] of Object.entries(g.attributes)) {
    if (name === '_shape') out.setAttribute(name, new BufferAttribute(new Float32Array(n).fill(-1), 1));
    else if (!/^(position|normal|tangent|skin)/.test(name)) out.setAttribute(name, a);
  }
  out.setAttribute('position', new BufferAttribute(P, 3));
  out.setAttribute('normal', new BufferAttribute(N, 3));
  if (T) out.setAttribute('tangent', new BufferAttribute(T, 4));
  // It stays a skinned mesh, on one joint that never moves: then it is drawn by the shader of the whole figure and needs none of its own.
  const w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) w[i * 4] = 1;
  out.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(n * 4), 4));
  out.setAttribute('skinWeight', new BufferAttribute(w, 4));
  out.setIndex(g.index);
  return out;
}
const still = new Map<number, Skeleton>();
const lying = (joints: number) => {
  let s = still.get(joints);
  if (!s) still.set(joints, (s = new Skeleton(Array.from({ length: joints }, () => new Bone()))));
  return s;
};
/** What cuts leave is the same for all of a kind: worked out once, by the limbs in the order they went (`path`: "armR>head") and the number of the mesh. `own`: what no doll may throw away. */
export type Known = { done: Map<string, Done>; own: Set<unknown>; path?: string; /** Limbs this kind lost long ago. */ old?: readonly string[] };
type Done = { plan: Plan; place?: Place; stay: [number, Made | null][]; away?: [Mesh | number, Made][]; mine?: Mesh };
/** So many ways to lose limbs are kept per kind. */
const kept = 80;
/** One limb hangs on the other. */
const hangs = (a: string, b: string) => a.at(-1) === b.at(-1) && /arm/i.test(a) === /arm/i.test(b) && a !== 'head' && b !== 'head';
const as = (g: BufferGeometry): Made => ({ triangles: g.index!.count / 3, get: () => g });
// The worker partitions the triangles. Materials, skeletons and the lazy geometry
// closures belong to the page. A pattern only refers to local vertex numbers.
export function patterns(f: Pick<Figure, 'meshes'>, limb:string, fly:boolean) {
  const h=halves(f,limb);
  const piece=(side:1|-1)=>apply(f,limb,side,h).swap.map(({m,g})=>[f.meshes.indexOf(m),g?.pattern] as const);
  return {plan:h.plan, meshes:h.data.map(d=>f.meshes.indexOf(d.m)),stay:piece(-1),away:fly?piece(1):[]};
}
export type Patterns = ReturnType<typeof patterns>;
function restore(f:Figure,p:Patterns) {
  const mesh=(i:number)=>f.meshes[i] as SkinnedMesh;
  const swap=(list:Patterns['stay'])=>list.map(([i,x])=>({m:mesh(i),g:x?fromPattern(mesh(i).geometry,x):null}));
  const plan=p.plan, place=plan.place;
  plan.o=new Vector3().copy(plan.o);
  if(place){
    for(const k of ['o','a','u','v'] as const)place[k]=new Vector3().copy(place[k]);
    place.tone=new Color().copy(place.tone);
  }
  const data=p.meshes.map(i=>({m:mesh(i),along:{length:mesh(i).geometry.attributes.position.count}}));
  return {data,plan,place,skeleton:data[0].m.skeleton,stay:swap(p.stay),away:swap(p.away)};
}
/** Works a first cut out ahead of time; `f` is a whole figure and stays so. `fly`: false for a light body, whose limb never flies; it is made ready to be drawn, too. */
export function foresee(f: Figure, limb: string, shared: Shared, known: Known, fly = true, pattern?:Patterns, queue?: (() => BufferGeometry | undefined)[]) {
  if (known.done.has(limb)) return;
  const old = known.old?.includes(limb), done = work(f, limb, shared, undefined, fly && !old, old, pattern);
  known.done.set(limb, done);
  if (!fly && shared.crowd) {
    for (const [, part] of done.stay) if (part) {
      if (queue) queue.push(() => part.get());
      else ready(part.get());
    }
    if (queue) queue.push(() => done.mine?.geometry);
    else if (done.mine) ready(done.mine.geometry);
  }
}
/** `first`: what this limb leaves of a whole figure. Then the piece and the wound are those, and only what stays is new. `fly`: false if nobody wants the piece. */
function work(f: Figure, limb: string, shared: Shared, first?: Done, fly = true, old = false, pattern?:Patterns): Done {
  const at = (m: Mesh) => f.meshes.indexOf(m), h = pattern ? restore(f,pattern) : halves(f, limb, first?.plan), stay = "stay" in h ? h.stay : apply(f, limb, -1, h).swap, left = stay.map(({ m, g }): [number, Made | null] => [at(m), g]);
  if (first) {
    const now = first.away?.map(([m, g]): [Mesh | number, Made] => [typeof m === 'number' ? f.meshes.findIndex(x => x.userData.nth === m) : m, g]);
    const all = now?.every(([m]) => m !== -1);
    if (!fly || all) return { ...first, stay: left, away: all ? now : undefined };
  }
  const away = fly ? ("away" in h ? h.away : apply(f, limb, 1, h).swap) : undefined, holder = f.meshes[0].parent as Object3D;
  const wounds = ([1, -1] as const).map(side => {
    const one = { ...f, fitted: undefined, meshes: [] as Mesh[] }, own = add(one, h, side, limb, holder, old);
    if (own) dress(one, shared);
    own?.removeFromParent();
    return own;
  });
  return {
    plan: h.plan, place: h.place, mine: wounds[1], stay: left,
    away: away && [
      ...(wounds[0] ? [[wounds[0], as(wounds[0].geometry)] as [Mesh, Made]] : []),
      ...h.data.flatMap(({ m, along }): [number, Made][] => {
        const s = away.find(s => s.m === m);
        return (s ? s.g : along.length) ? [[at(m), s?.g ?? as(m.geometry)]] : [];
      }),
    ],
  };
}
/** Takes the limb off a dressed figure and gives back the piece, in the pose it has now, in the space of the figure's root's parent; its middle is the origin. `known`: with the limbs it has lost, this one last, as `path`. `fly`: false if nobody wants the piece. */
export function sever(f: Figure, limb: string, shared: Shared, known?: Known, fly = true) {
  const root = f.root.parent ?? f.root;
  root.updateWorldMatrix(true, true);
  const first = f.meshes[0] as SkinnedMesh, { skeleton } = first, holder = first.parent as Object3D, inside = new Matrix4().copy(root.matrixWorld).invert(), piece = new Group(), all = [...f.meshes] as SkinnedMesh[];
  const path = known?.path ?? limb, before = path.split('>').slice(0, -1);
  let done = known?.done.get(path), shares = !!done;
  if (!done || (fly && !done.away)) {
    done = work(f, limb, shared, before.length && !before.some(b => hangs(b, limb)) ? known?.done.get(limb) : undefined, fly, known?.old?.includes(limb));
    if (known && (shares ||= known.done.size < kept)) known.done.set(path, done);
  }
  if (known && shares) for (const g of [...done.stay.map(s => s[1]?.get()), ...(fly ? done.away! : []).map(a => a[1].get()), done.mine?.geometry]) if (g && !known.own.has(g)) for (const a of [g, g.index, ...Object.values(g.attributes)]) known.own.add(a);
  const lo = new Vector3(1e9, 1e9, 1e9), hi = lo.clone().negate();
  const solid = (fly ? done.away! : []).map(([from, g]) => {
    const m = typeof from === 'number' ? all[from] : from, shape = { skeleton, bindMatrix: typeof from === 'number' ? all[from].bindMatrix : new Matrix4(), morphTargetInfluences: m.morphTargetInfluences, userData: m.userData } as unknown as SkinnedMesh;
    const made = new SkinnedMesh(baked(shape, g.get(), inside, shared.crowd), m.material);
    made.bindMode = DetachedBindMode;
    made.bind(lying(skeleton.bones.length), new Matrix4());
    made.renderOrder = m.renderOrder;
    made.castShadow = m.castShadow; made.receiveShadow = m.receiveShadow;
    made.geometry.computeBoundingBox();
    lo.min(made.geometry.boundingBox!.min); hi.max(made.geometry.boundingBox!.max);
    return made;
  });
  const middle = lo.add(hi).multiplyScalar(0.5);
  for (const m of solid) { m.geometry.translate(-middle.x, -middle.y, -middle.z); m.frustumCulled = false; piece.add(m); }
  piece.position.copy(middle);
  for (const [k, g] of done.stay) {
    const m = all[k];
    if (g) { m.geometry = g.get(); m.userData.rest = m.geometry.attributes._rest.array as Float32Array; }
    else { f.meshes = f.meshes.filter(x => x !== m); m.removeFromParent(); }
  }
  if (done.mine) {
    const mine = new SkinnedMesh(done.mine.geometry, done.mine.material);
    mine.name = done.mine.name; mine.frustumCulled = false; mine.userData = { ...done.mine.userData };
    holder.add(mine);
    mine.updateMatrixWorld(true);
    mine.bind(skeleton, new Matrix4());
    f.meshes.push(mine);
  }
  const { place } = done, joint = skeleton.bones.find(b => b.name === limbs[limb].bone)!, inverse = skeleton.boneInverses[skeleton.bones.indexOf(joint)];
  return { piece, size: place?.size ?? 0.05, /** Where the blood comes from, now, in the same space: place and direction. */ source: (o: Vector3, d: Vector3) => {
    if (!place) return;
    bone.multiplyMatrices(joint.matrixWorld, inverse).premultiply(p2.copy(root.matrixWorld).invert());
    o.copy(place.o).applyMatrix4(bone);
    d.copy(place.a).transformDirection(bone);
  } };
}
const p2 = new Matrix4();
