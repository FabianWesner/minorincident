// Draws many figures at once: whoever wears the same shape and material is one draw. The bones of all lie in one picture, a row for
// each figure, written once and read by the shadows, the corners and the picture alike. In that row also stand the shapes of its face.
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DataUtils, DynamicDrawUsage, FloatType, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, InterleavedBuffer,
  InterleavedBufferAttribute, Matrix4, Mesh, Plane, NearestFilter, RGBAFormat, SkinnedMesh, Sphere, Vector3, Frustum, type Camera, type Material,
} from 'three/webgpu';
import * as TSL from 'three/tsl';
// @ts-expect-error It comes without types.
import { MeshoptSimplifier as simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { isLoad } from '../filmmotion/core/carried';
import type { Figure } from './figure';
import { dim } from './surfaces';
import { thin, type Limit } from './thin';

/** A shader node: everything on it is one again. The types of three's shading language do not follow what is built here. */
interface Chain { (...args: unknown[]): Chain; [part: string]: Chain }
const { Fn, If, Loop, attribute, dot, int, ivec2, normalGeometry, normalLocal, positionGeometry, screenCoordinate, tangentGeometry, tangentLocal, textureLoad, vec2, vec3, vec4 } = TSL as unknown as Record<string, Chain>;

/** Shapes a face may have, by the names in the files; the place in this list is their number everywhere. */
export const faces = ['blinkL', 'blinkR', 'lookUp', 'lookDown', 'browUp', 'browDown', 'smile', 'open', 'closed', 'sneer', 'fear', 'press', 'bare', 'frown', 'wide', 'blinkMidL', 'blinkMidR'];
/** What of a figure may wear another colour, by its number: `_surface.x` = class + 16 * number (+ 256 * strength of the shared grain in a packed file) in a mesh of several classes. 0 keeps the colour of its picture. */
export const areas = ['fixed', 'skin', 'hair', 'top', 'top2', 'bottom', 'shoes', 'extras'] as const;
export type Area = (typeof areas)[number];
/** Texels of a row: three for each joint, then the shapes that are on, two to a texel, then one for each area: from the colour of the picture to the new one. */
const joints = 120, most = 12, tones = joints * 3 + most / 2, wide = tones + areas.length, across = 120, long = across * faces.length * 2;
/** How much of somebody is there travels behind the point of the whole number that tells where his bones begin: up to this. */
const there = 0.9;
/** What the shader has no use for. */
const idle = /^(skinIndex|skinWeight|_sway|_piece|_loose|_flow|_FLOW|uv1)$/;
const table = (t: DataTexture) => textureLoad(t) as Chain & { value: DataTexture };
const plain = (data: Float32Array | Uint16Array, w: number, h: number, type: typeof FloatType | typeof HalfFloatType) => {
  const t = new DataTexture(data as never, w, h, RGBAFormat, type);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
};
const m4 = new Matrix4();
/** The shapes that move a face the most, for `shorten`. */
const moving = ['blinkL', 'blinkR', 'open', 'smile', 'sneer', 'browUp', 'browDown', 'lookDown'].map(n => faces.indexOf(n));
type Batch = { mesh: Mesh; geometry: InstancedBufferGeometry; slots: InstancedBufferAttribute; n: number };

/** `film`: as in the page. `picture`: too small to show threads and pores, and seen by the camera alone; its shadow and its dark corners
 * come from a light body in its place, drawn as `shade`. `small`: the same with the light body itself. `veil`: like `picture`, for somebody
 * who is only partly there (`Crowd.veil`): in a grain of points, with a shader of its own, so that the others keep their speed. */
export type Way = 'film' | 'picture' | 'small' | 'shade' | 'veil';
const ways: Way[] = ['film', 'picture', 'small', 'shade', 'veil'];
/** Layers: what only throws shadows and dark into corners, and what is only for the eye (see Stage.render). */
export const layers = { shade: 1, picture: 2 };
/** How far within its skin a body in place of another one stays, metres: else the skin of the other would lie in its shadow. */
const thinner = 0.006;
type Numbers = { array: ArrayLike<number>; count: number; itemSize: number; normalized: boolean; isBufferAttribute?: boolean; getComponent(i: number, k: number): number };
/** The numbers of an attribute in a row, without a call for each. */
export const flat = (a: unknown): ArrayLike<number> => {
  const { array, count, itemSize: s, normalized, isBufferAttribute } = a as Numbers;
  if (isBufferAttribute && !normalized) return array;
  const values = new Float32Array(count * s);
  for (let i = 0, at = 0; i < count; i++) for (let k = 0; k < s; k++) values[at++] = (a as Numbers).getComponent(i, k);
  return values;
};
/** The same corners with far fewer triangles, for shadows and dark corners: whatever lies in one box of `box` metres on the same bone becomes one. */
function coarse(g: BufferGeometry, box: number) {
  const index = g.index!.array, { position, skinIndex, skinWeight } = g.attributes, n = position.count, P = flat(position), J = flat(skinIndex), W = flat(skinWeight), first = new Map<number, number>(), to = new Int32Array(n), out = new Uint16Array(index.length);
  for (let i = 0; i < n; i++) {
    let k = i * 4;
    for (let m = k + 1; m < i * 4 + 4; m++) if (W[m] > W[k]) k = m;
    const key = ((J[k] * 1024 + Math.round(P[i * 3] / box) + 512) * 1024 + Math.round(P[i * 3 + 1] / box) + 512) * 1024 + Math.round(P[i * 3 + 2] / box) + 512, one = first.get(key);
    if (one === undefined) first.set(key, i);
    to[i] = one ?? i;
  }
  const seen = new Set<number>();
  let at = 0;
  for (let t = 0; t < index.length; t += 3) {
    const a = to[index[t]], b = to[index[t + 1]], c = to[index[t + 2]];
    if (a === b || b === c || c === a) continue;
    const low = Math.min(a, b, c), key = a === low ? (a * n + b) * n + c : b === low ? (b * n + c) * n + a : (c * n + a) * n + b;
    if (!seen.has(key)) { seen.add(key); out[at] = a; out[at + 1] = b; out[at + 2] = c; at += 3; }
  }
  return out.subarray(0, at);
}
type Packed = { attributes: [string, InterleavedBufferAttribute][]; index: BufferAttribute };
/** The corners an index uses, in a third of the room: the graphics card reads them for each figure, and spent much of its time on that. `bare`: enough for a shadow; `all`: also what only whole bodies have. It stays with the shape. */
type Layout = 'light' | 'bare' | 'all';
function pack(from: BufferGeometry, how: Layout): Packed {
  const kept = from.userData.packed?.[how];
  if (kept) return kept;
  const result = interleave(from, how, false).next();
  if (!result.done) throw Error('Incomplete packed geometry');
  return result.value;
}
export async function packLater(from: BufferGeometry, how: Layout, pause: () => Promise<unknown>) {
  const work = interleave(from, how, true);
  for (;;) {
    const next = work.next();
    if (next.done) return;
    await pause();
  }
}
function* interleave(from: BufferGeometry, how: Layout, split: boolean): Generator<void, Packed> {
  const kept = (from.userData.packed ??= {}) as Record<string, Packed>, bare = how === 'bare';
  if (kept[how]) return kept[how];
  const index = bare ? coarse(from, 0.03) : from.index?.array ?? Uint32Array.from({ length: from.attributes.position.count }, (_, i) => i), a = from.attributes, to = new Int32Array(a.position.count).fill(-1), corners = new Uint32Array(Math.min(index.length, to.length)), out = new (to.length < 65536 ? Uint16Array : Uint32Array)(index.length), attributes: Packed['attributes'] = [];
  if (split) yield;
  let n = 0;
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (to[v] < 0) { corners[n] = v; to[v] = n++; }
    out[i] = to[v];
  }
  /** One buffer for all of a kind of number; each takes a whole number of four bytes. */
  const names = (all: string[]) => all.filter(x => a[x]), lay = (buffer: InterleavedBuffer, name: string, size: number, at: number, normalized: boolean) => attributes.push([name, new InterleavedBufferAttribute(buffer, size, at, normalized)]);
  const short = ['normal', ...(bare ? [] : ['tangent', 'color'])];
  const floats = how === 'all' ? ['position', ...Object.keys(a).filter(x => x !== 'position' && !short.includes(x) && !idle.test(x))] : names(['position', ...(bare ? [] : ['uv', '_surface', '_shape'])]), wide = floats.reduce((s, x) => s + a[x].itemSize, 0), F = new Float32Array(n * wide), first = new InterleavedBuffer(F, wide);
  let at = 0;
  for (const name of floats) {
    if (split) yield;
    const s = a[name].itemSize, d = flat(a[name]);
    for (let i = 0, o = at; i < n; i++, o += wide) for (let k = 0, v = corners[i] * s; k < s; k++) F[o + k] = d[v + k];
    lay(first, name, s, at, false);
    at += s;
  }
  const shorts = names(short), stride = shorts.length * 4, H = new Int16Array(n * stride), second = new InterleavedBuffer(H, stride);
  for (const [j, name] of shorts.entries()) {
    if (split) yield;
    const s = a[name].itemSize, d = flat(a[name]);
    for (let i = 0, o = j * 4; i < n; i++, o += stride) for (let k = 0, v = corners[i] * s; k < s; k++) { const x = d[v + k]; H[o + k] = Math.round((x > 1 ? 1 : x < -1 ? -1 : x) * 32767); }
    lay(second, name, 4, j * 4, true);
  }
  if (split) yield;
  const B = new Uint8Array(n * 8), third = new InterleavedBuffer(B, 8), J = a.skinIndex && flat(a.skinIndex), W = a.skinWeight && flat(a.skinWeight);
  for (let i = 0; i < n; i++) {
    const v = corners[i] * 4, o = i * 8;
    let most = 0, rest = 255;
    for (let k = 0; k < 4; k++) {
      if (J) B[o + k] = J[v + k];
      const w = (B[o + 4 + k] = Math.round((W ? W[v + k] : +!k) * 255));
      rest -= w;
      if (w > B[o + 4 + most]) most = k;
    }
    // The shares of a corner have to come to exactly one: a hundredth less would pull it metres towards the middle of the world.
    B[o + 4 + most] += rest;
  }
  lay(third, '_joint', 4, 0, true); lay(third, '_weight', 4, 4, true);
  return (kept[how] = { attributes, index: new BufferAttribute(out, 1) });
}
/** Works out ahead what `batch` needs of a light body, so that the picture which first shows it does not wait. */
export function ready(g: BufferGeometry) { pack(g, 'light'); pack(g, 'bare'); }
/** Colours by area as the shader takes them: `was` is what the pictures show, `to` what is worn instead. */
export function turned(to: Partial<Record<Area, string>>, was: Partial<Record<Area, string>>) {
  const out = new Float32Array(areas.length * 4), a = new Color(), b = new Color();
  areas.forEach((name, i) => {
    if (!i || !to[name] || !was[name]) return;
    a.set(to[name]!); b.set(was[name]!);
    out.set([a.r - b.r, a.g - b.g, a.b - b.b, 1 / (0.2126 * b.r + 0.7152 * b.g + 0.0722 * b.b + dim)], i * 4);
  });
  return out;
}
/** The same clothes, skin and hair in the shade, `share` of their light left: under a roof, whose shadow the light of the figures does not know. */
export function shaded(colours: Float32Array | undefined, was: Partial<Record<Area, string>>, share: number) {
  const out = colours ? colours.slice() : new Float32Array(areas.length * 4), b = new Color();
  areas.forEach((name, i) => {
    if (!i || !was[name]) return;
    b.set(was[name]!);
    [b.r, b.g, b.b].forEach((x, k) => (out[i * 4 + k] = share * (x + out[i * 4 + k]) - x));
    out[i * 4 + 3] ||= 1 / (0.2126 * b.r + 0.7152 * b.g + 0.0722 * b.b + dim);
  });
  return out;
}
export class Crowd {
  /** Everything that is drawn. */
  readonly root = new Group();
  private rows = 64;
  /** The rows of all figures; `row` tells where one begins. */
  data = new Float32Array(this.rows * wide * 4);
  private readonly bones = table(plain(this.data, wide, this.rows, FloatType));
  private readonly free: number[] = [];
  private used = 0;
  /** How each corner of a face moves with each shape: way and slope, in half numbers. */
  private bends = new Uint16Array(long * 4);
  private readonly bent = table(plain(this.bends, long, 1, HalfFloatType));
  private corners = 0;
  /** Who has just been hit, by row, in hundredths of full light. Travels with the pupil, whole steps of four, so it costs no room. Set before anything is drawn, or not at all. */
  flashes?: Map<number, number>;
  /** By way of drawing, then by shape. */
  protected readonly batches: Record<Way, Map<BufferGeometry, Batch>> = { film: new Map(), picture: new Map(), small: new Map(), shade: new Map(), veil: new Map() };
  /** How much of whoever is added next is there, 0 to 1. His shadow stays whole. */
  veil = 1;
  /** Before play, rehearse fading the light bodies and carried weapons too. Neither necessarily visits `picture`. */
  rehearses = false;
  private readonly twins = new WeakMap<Material, Material[]>();
  /** The first material of each look. */
  private readonly looks = new Map<string, Material>();
  private readonly places = [false, true].map(t => [false, true].map(face => [false, true].map(thin => this.place(t, face, thin))));
  /** Rows for loose things, four texels each, and how many are in this picture. They stay: each picture begins with the first again. */
  private readonly loose = { rows: [] as number[], n: 0 };

  /** A row for a figure, and where its numbers begin in `data`. */
  take() {
    const row = this.free.pop() ?? this.used++;
    if (row >= this.rows) {
      const more = new Float32Array((this.rows += 32) * wide * 4);
      more.set(this.data);
      this.data = more;
      this.bones.value.dispose();
      this.bones.value = plain(more, wide, this.rows, FloatType);
    }
    return row;
  }
  give(row: number) { this.free.push(row); }
  /** Numbers in a row. */
  readonly stride = wide * 4;
  static at = (row: number) => row * wide * 4;
  /** Colours for a row, as `turned` made them; nothing: those of the pictures. */
  wear(row: number, colours?: Float32Array, pale = 0) {
    const at = Crowd.at(row) + tones * 4;
    if (colours) this.data.set(colours, at); else this.data.fill(0, at, at + areas.length * 4);
    if (pale) {
      // Cool the skin in this row alone. Several neighbours may share the same palette.
      const skin = at + areas.indexOf('skin') * 4;
      this.data[skin + 1] += 0.065 * pale;
      this.data[skin + 2] += 0.08 * pale;
      this.data[skin + 3] ||= 2;
    }
  }
  /** Writes the shapes that are on into the row; gives back how many. */
  face(row: number, weights: ArrayLike<number>) {
    const { data } = this, from = Crowd.at(row) + joints * 12;
    let n = 0;
    for (let i = 0; i < faces.length && n < most; i++) if (Math.abs(weights[i]) > 0.004) { data[from + n * 2] = i; data[from + n * 2 + 1] = weights[i]; n++; }
    return n;
  }

  /** Corner to its place in the world. */
  private place(tangent: boolean, face: boolean, thin: boolean) {
    return Fn(() => {
      const slot = attribute('_slot', 'vec4').toVar(), x = int(slot.x).toVar(), y = int(slot.y).toVar();
      const p = positionGeometry.toVar(), n = normalGeometry.toVar();
      if (face) {
        const id = attribute('_shape', 'float').toVar();
        If(id.greaterThanEqual(0), () => {
          const v = int(id.add(0.5)).toVar(), row = v.div(across).toVar(), col = v.sub(row.mul(across)).mul(faces.length * 2).toVar();
          Loop(int(slot.w).bitAnd(15), ({ i }: Chain) => {
            const two = this.bones.load(ivec2(int(joints * 3).add(i.div(2)), y)).toVar(), one = i.bitAnd(1).equal(0).select(two.xy, two.zw).toVar(), c = col.add(int(one.x).mul(2)).toVar();
            p.addAssign(this.bent.load(ivec2(c, row)).xyz.mul(one.y));
            n.addAssign(this.bent.load(ivec2(c.add(1), row)).xyz.mul(one.y));
          });
        });
      }
      const J = attribute('_joint', 'vec4').mul(255).toVar(), W = attribute('_weight', 'vec4').toVar(), a = vec4(0).toVar(), b = vec4(0).toVar(), c = vec4(0).toVar();
      for (const k of ['x', 'y', 'z', 'w']) If(W[k].greaterThan(0), () => {
        const at = x.add(int(J[k].add(0.5)).mul(3)).toVar();
        a.addAssign(this.bones.load(ivec2(at, y)).mul(W[k]));
        b.addAssign(this.bones.load(ivec2(at.add(1), y)).mul(W[k]));
        c.addAssign(this.bones.load(ivec2(at.add(2), y)).mul(W[k]));
      });
      const turn = (v: Chain) => vec3(dot(a.xyz, v), dot(b.xyz, v), dot(c.xyz, v));
      if (thin) p.subAssign(n.mul(thinner));
      normalLocal.assign(turn(n));
      if (tangent) tangentLocal.assign(turn(tangentGeometry.xyz));
      return turn(p).add(vec3(a.w, b.w, c.w));
    })();
  }

  /** The same material, placed by the rows. */
  private twin(own: Material, geometry: BufferGeometry, way: Way) {
    const list = this.twins.get(own) ?? this.twins.set(own, []).get(own)!, tangent = +(!!geometry.attributes.tangent && way !== 'shade'), face = +(!!geometry.attributes._shape && way !== 'shade'), at = ways.indexOf(way) * 4 + tangent * 2 + face;
    let m = list[at];
    if (m) return m;
    // Whoever is dressed the same but for his pictures and colours takes over the finished shader (surfaces.ts, `alike`).
    const { sort, alike: like, maps } = own.userData as { sort?: string; alike?: string; maps?: object }, key = sort && like && `${sort} ${at} ${like}`, first = key ? this.looks.get(key) : undefined;
    if (first) {
      const kept = first.userData;
      first.userData = {};
      m = first.clone();
      first.userData = kept;
      m.userData = { cut: own.userData.cut, maps, threat: own.userData.threat };
      return (list[at] = m);
    }
    const again = (own.userData as { again?: (pupil: unknown, plain: 0 | 1 | 2, wear?: (area: Chain) => unknown, flash?: unknown) => Material }).again;
    const z = attribute('_slot', 'vec4').z.toVarying(), steps = z.add(1).div(4).floor();
    m = again ? again(this.flashes ? z.sub(steps.mul(4)) : z, way === 'film' ? 0 : way === 'small' || way === 'shade' ? 2 : 1, way === 'shade' ? undefined : (area: Chain) => {
      // The row of who wears it: a limb that flies has its bones elsewhere.
      const turn = this.bones.load(ivec2(int(area).add(tones), int(attribute('_slot', 'vec4').w).shiftRight(4))).toVarying();
      return turn.setInterpolation('flat');
    }, this.flashes && way !== 'shade' ? steps.div(100) : undefined) : own.clone();
    m.userData = { cut: own.userData.cut, maps, threat: own.userData.threat };
    if (key) this.looks.set(key, m);
    if (way === 'veil') {
      const grain = dot(screenCoordinate.xy.floor(), vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract();
      (m as unknown as { maskNode: unknown }).maskNode = grain.lessThan(attribute('_slot', 'vec4').x.fract().toVarying().div(there));
    }
    (m as unknown as { positionNode: unknown }).positionNode = this.places[tangent][face][+(way === 'shade')];
    return (list[at] = m);
  }
  protected batch(m: Mesh, way: Way) {
    const from = m.geometry, geometry = new InstancedBufferGeometry(), { attributes, index } = pack(from, way === 'shade' ? 'bare' : way === 'small' ? 'light' : 'all');
    // `film` and `picture` take the same numbers: they lie on the graphics card once.
    for (const [name, a] of attributes) geometry.setAttribute(name, a);
    geometry.setIndex(index);
    // Leave room for a group to cross the camera boundary without replacing the GPU attribute.
    const slots = new InstancedBufferAttribute(new Float32Array((way === 'small' || way === 'shade' ? 64 : 32) * 4), 4);
    slots.setUsage(DynamicDrawUsage);
    geometry.setAttribute('_slot', slots);
    const mesh = new Mesh(geometry, this.twin(m.material as Material, from, way));
    if (way !== 'film') mesh.layers.set(way === 'shade' ? layers.shade : layers.picture);
    mesh.name = m.name;
    mesh.userData.preRenderShared = true;
    mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    mesh.renderOrder = m.renderOrder;
    this.root.add(mesh);
    const b = { mesh, geometry, slots, n: 0 };
    this.batches[way].set(from, b);
    return b;
  }

  readonly view = new Frustum();
  private readonly ball = new Sphere();
  private readonly depth = new Plane();
  private scale = 1;
  /** Heights in the picture from which on a figure is drawn whole; a little less is needed to stay so. */
  whole = 300;
  /** Giants, from 2 m on, count as taller by this: three times as broad as others, they show their corners much earlier. */
  giants = 1.8;
  /** Below which the smallest body is enough. Giants are few, and one sees more of their folds. */
  speck = 260;
  /** And from which on with threads, pores and strands. */
  near = 420;
  /** Whether the one last asked for by `sees` is in the picture itself, not only its shadow. */
  inside = false;
  /** And how tall it stands there, pixels. */
  tall = 0;
  /** Who is in the picture, and how large: 0 not even with the shadow, 0.5 tiny, 1 small, 2 large, 3 near. `before`: what it was. `rows`: height of the picture. */
  sees(at: ArrayLike<number>, height: number, before = 0) {
    this.ball.center.set(at[0], at[1], at[2]);
    // Whoever stands outside may still throw a shadow into it.
    this.ball.radius = height * 1.7;
    if (!this.view.intersectsSphere(this.ball)) return 0;
    this.ball.radius = height * 0.8;
    this.inside = this.view.intersectsSphere(this.ball);
    const tall = (this.tall = ((height < 2 ? 1 : this.giants) * height * this.scale) / Math.max(0.2, this.depth.distanceToPoint(this.ball.center)));
    if (tall < this.whole * (before > 1 ? 0.95 : 1) || !this.inside) return (tall < this.speck * (before < 1 ? 1 : 0.95) && height < 2) || !this.inside ? 0.5 : 1;
    return tall < this.near * (before > 2 ? 0.95 : 1) ? 2 : 3;
  }
  /** A new picture: nobody is in it yet. */
  begin(camera: Camera, rows: number) {
    this.view.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    // Projected size depends on forward depth. A face at the edge can be very
    // close to the lens even while its hips are a metre to the side and below.
    const m = camera.matrixWorldInverse.elements;
    this.depth.setComponents(-m[2], -m[6], -m[10], -m[14]);
    this.scale = (camera.projectionMatrix.elements[5] * rows) / 2;
    for (const all of Object.values(this.batches)) for (const b of all.values()) b.n = 0;
    this.loose.n = 0;
  }
  /** One more of this mesh, by the bones of a row. `shapes`: what `face` gave back. `by`: whose colours it wears, if not of that row. */
  add(m: Mesh, row: number, pupil = 0.42, shapes = 0, x = 0, way: Way = 'film', by = row) {
    if (way !== 'shade' && way !== 'veil') {
      if (this.rehearses && !this.batches.veil.has(m.geometry)) this.add(m, row, pupil, shapes, x + 0.01, 'veil', by);
      if (this.veil < 1) {
        if (this.veil > 0.02) this.add(m, row, pupil, shapes, x + there * this.veil, 'veil', by);
        return;
      }
    }
    const b = this.batches[way].get(m.geometry) ?? this.batch(m, way);
    if ((b.n + 1) * 4 > b.slots.array.length) {
      const more = new Float32Array(b.slots.array.length * 2);
      more.set(b.slots.array);
      b.geometry.setAttribute('_slot', (b.slots = new InstancedBufferAttribute(more, 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute));
    }
    const s = b.slots.array, i = b.n++ * 4;
    s[i] = x; s[i + 1] = row; s[i + 2] = pupil + 4 * (this.flashes?.get(by) ?? 0); s[i + 3] = shapes + by * 16;
  }
  /** One more of a thing without bones, where the matrix says. */
  put(m: Mesh, { elements: e }: Matrix4, pupil = 0.42, by = -1) {
    const { rows } = this.loose, n = this.loose.n++, x = (n % joints) * 3;
    if (n === rows.length * joints) { rows.push(this.take()); this.wear(rows[rows.length - 1]); }
    const row = rows[Math.floor(n / joints)], at = Crowd.at(row) + x * 4, d = this.data;
    for (let k = 0; k < 3; k++) for (let c = 0; c < 4; c++) d[at + k * 4 + c] = e[c * 4 + k];
    this.add(m, row, pupil, 0, x, 'film', by < 0 ? row : by);
  }
  /** Hands the picture's numbers to the graphics card. */
  end() {
    for (const all of Object.values(this.batches)) for (const b of all.values()) {
      b.mesh.visible = b.n > 0;
      b.geometry.instanceCount = b.n;
      if (b.n) b.slots.needsUpdate = true;
    }
    this.bones.value.needsUpdate = true;
  }
  /** A whole body that nobody near wears gives its room on the graphics card back; drawn again, also by its shadow, it comes back by itself. Not with WebGL2: there three.js goes on asking for the numbers it had. */
  rest(g: BufferGeometry) {
    const { film, picture, veil } = this.batches, both = [film.get(g), picture.get(g), veil.get(g)];
    // They share their numbers: only when nobody draws any of them.
    if (!both.some(b => b?.n)) for (const b of both) b?.geometry.dispose();
  }
  /** A shape that is not worn any more. */
  forget(g: BufferGeometry) {
    for (const all of Object.values(this.batches)) {
      const b = all.get(g);
      if (!b) continue;
      all.delete(g);
      b.mesh.removeFromParent();
      b.geometry.dispose();
    }
  }

  /** Gives the graphics memory back: after this it draws nothing more. */
  dispose() {
    this.root.removeFromParent();
    for (const all of Object.values(this.batches)) {
      for (const { mesh, geometry } of all.values()) { mesh.removeFromParent(); (mesh.material as Material).dispose(); geometry.dispose(); }
      all.clear();
    }
    this.bones.value.dispose();
    this.bent.value.dispose();
  }

  /** Room for the shapes of one more corner. */
  private corner() {
    const v = this.corners++, rows = this.bends.length / long / 4;
    if (Math.floor(v / across) >= rows) {
      // A quarter more at a time: all of it lies on the graphics card, used or not.
      const more = new Uint16Array((rows + Math.max(4, rows >> 2)) * long * 4);
      more.set(this.bends);
      this.bends = more;
    }
    return v;
  }
  /** Where the shapes of the next corner will stand: for `settle`. */
  get filled() { return this.corners; }
  /**
   * After `shorten` most corners of a face are gone, but not their shapes: those of `meshes` move together, from row `from` to `to`, all that this figure alone has
   * brought. Before anything is packed or cut, and only while no other figure has come after it.
   */
  settle(meshes: Mesh[], from: number, to: number) {
    if (this.corners !== to) return;
    const size = faces.length * 8, now = new Map<number, number>(), was = this.bends.slice(from * size, to * size), lists = new Set(meshes.map(m => m.geometry.attributes._shape as BufferAttribute | undefined));
    let at = from;
    for (const a of lists) if (a) for (let i = 0; i < a.count; i++) {
      const old = a.getX(i);
      if (old < from) continue;
      let v = now.get(old);
      if (v === undefined) {
        now.set(old, (v = at++));
        this.bends.set(was.subarray((old - from) * size, (old - from + 1) * size), v * size);
      }
      a.setX(i, v);
    }
    this.corners = at;
    this.bends.fill(0, at * size, to * size);
    this.bent.value.needsUpdate = true;
  }
  /** Shapes a corner as the graphics card does. */
  bend(id: number, weights: ArrayLike<number>, p: Vector3, n: Vector3) {
    const at = id * faces.length * 8, d = this.bends, get = DataUtils.fromHalfFloat;
    faces.forEach((_, s) => {
      const w = weights[s], i = at + s * 8;
      if (Math.abs(w) < 0.004) return;
      p.x += get(d[i]) * w; p.y += get(d[i + 1]) * w; p.z += get(d[i + 2]) * w;
      n.x += get(d[i + 4]) * w; n.y += get(d[i + 5]) * w; n.z += get(d[i + 6]) * w;
    });
  }
  /**
   * Gives a mesh a shape of fewer triangles: the same corners, pictures and shapes of the face, only those left out that lie within the limits
   * of the straight way between their neighbours, also with the face moved (thin.ts). For everybody but her whom one looks in the eyes: a crowd of whole bodies cost the card 30 ms.
   */
  async shorten(m: Mesh, limit: Limit) {
    const { geometry: g } = m;
    if (!g.index || !g.attributes.normal) return;
    const index = await this.fewer(m, limit);
    const [to, left] = simplifier.compactMesh(index) as [Uint32Array, number], made = new BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const s = a.itemSize, d = flat(a), out = new (name === 'skinIndex' ? Uint16Array : Float32Array)(left * s);
      to.forEach((v, i) => { if (v !== 0xffffffff) for (let k = 0; k < s; k++) out[v * s + k] = d[i * s + k]; });
      made.setAttribute(name, new BufferAttribute(out, s));
    }
    made.setIndex(new BufferAttribute(index, 1));
    g.dispose();
    m.geometry = made;
    if (made.attributes._rest) m.userData.rest = made.attributes._rest.array;
  }
  /** The triangles that `shorten` leaves; filmpack/fit.ts asks for them when a figure is packed. */
  async fewer({ geometry: g }: Mesh, limit: Limit) {
    const { position, normal, _shape: shape, skinIndex, skinWeight, _surface: surface } = g.attributes, n = position.count, wide = moving.length * 3, by = shape && new Float32Array(n * wide), given = surface && flat(surface);
    for (let i = 0; by && i < n; i++) {
      const id = shape.getX(i);
      if (id >= 0) moving.forEach((f, j) => { for (let k = 0; k < 3; k++) by[i * wide + j * 3 + k] = DataUtils.fromHalfFloat(this.bends[(id * faces.length + f) * 8 + k]); });
    }
    return thin({
      P: Float32Array.from(flat(position)), N: flat(normal), J: skinIndex && flat(skinIndex), W: skinWeight && flat(skinWeight), F: Uint32Array.from(g.index!.array), face: by && { by, wide },
      // Cloth and denim, by their place in `classes` (surfaces.ts).
      cloth: given && (i => { const own = Math.floor(given[i * 2] + 0.5) % 16; return own === 2 || own === 3; }),
    }, limit);
  }
  /** Joins the meshes of a dressed figure that wear the same material, and keeps the shapes of the face here. */
  join(f: Figure) {
    const parts = this.joinParts(f, false);
    parts.next();
  }
  async joinLater(f: Figure, pause: () => Promise<unknown>) {
    const parts = this.joinParts(f, true);
    for (;;) {
      const part = parts.next();
      if (part.done) return;
      await pause();
    }
  }
  private *joinParts(f: Figure, split: boolean) {
    const groups = new Map<unknown, SkinnedMesh[]>();
    for (const m of f.meshes as SkinnedMesh[]) {
      if (!m.isSkinnedMesh || !m.visible || !m.geometry.index) continue;
      // What may come loose stays a mesh of its own.
      const key = isLoad(m.name) ? m : m.material;
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
    const before = this.corners;
    for (const list of groups.values()) {
      const [first] = list, made = new BufferGeometry(), count = list.reduce((n, m) => n + m.geometry.attributes.position.count, 0), known: Record<string, number> = {};
      for (const name of Object.keys(first.geometry.attributes)) {
        if (list.some(m => !m.geometry.attributes[name])) continue;
        const s = first.geometry.attributes[name].itemSize, d = name === 'skinIndex' ? new Uint16Array(count * s) : new Float32Array(count * s);
        let at = 0;
        for (const m of list) {
          const a = m.geometry.attributes[name];
          if (a instanceof BufferAttribute && !a.normalized && a.itemSize === s) {
            d.set(a.array, at);
            at += a.array.length;
          } else for (let i = 0; i < a.count; i++) for (let k = 0; k < s; k++) d[at++] = a.getComponent(i, k);
        }
        made.setAttribute(name, new BufferAttribute(d, s));
        if (split) yield;
      }
      const id = new Float32Array(count).fill(-1), index = new Uint32Array(list.reduce((n, m) => n + m.geometry.index!.count, 0));
      let from = 0, cursor = 0;
      for (const m of list) {
        if (split) yield;
        const g = m.geometry, shapes = faces.map(n => m.morphTargetDictionary?.[n] ?? -1), n = g.attributes.position.count;
        for (const k of g.index!.array) index[cursor++] = from + k;
        shapes.forEach((k, s) => k >= 0 && (known[faces[s]] = s));
        if (g.morphAttributes.position) for (let i = 0; i < n; i++) {
          if (split && i % 192 === 0) yield;
          let v = -1;
          shapes.forEach((k, s) => {
            if (k < 0) return;
            const a = g.morphAttributes.position![k], b = g.morphAttributes.normal?.[k];
            if (Math.abs(a.getX(i)) + Math.abs(a.getY(i)) + Math.abs(a.getZ(i)) < 1e-5) return;
            if (v < 0) v = id[from + i] = this.corner();
            const o = v * faces.length * 8 + s * 8, half = DataUtils.toHalfFloat;
            this.bends.set([half(a.getX(i)), half(a.getY(i)), half(a.getZ(i)), 0, b ? half(b.getX(i)) : 0, b ? half(b.getY(i)) : 0, b ? half(b.getZ(i)) : 0, 0], o);
          });
        }
        from += n;
      }
      if (Object.keys(known).length) made.setAttribute('_shape', new BufferAttribute(id, 1));
      made.setIndex(new BufferAttribute(index, 1));
      const m = new SkinnedMesh(made, first.material);
      m.name = first.name; m.renderOrder = first.renderOrder; m.frustumCulled = false;
      m.userData = { ...first.userData, rest: made.attributes._rest.array };
      m.position.copy(first.position); m.quaternion.copy(first.quaternion); m.scale.copy(first.scale);
      first.parent!.add(m);
      m.updateMatrixWorld(true);
      m.bind(first.skeleton, first.bindMatrix.clone());
      m.morphTargetDictionary = known; m.morphTargetInfluences = undefined;
      for (const o of list) o.removeFromParent();
      f.meshes = [...f.meshes.filter(o => !list.includes(o as SkinnedMesh)), m];
    }
    if (this.corners === before) return;
    // Keep the existing binding for streamed faces that fit. Include the
    // partially filled row shared with the last figure in the upload.
    const texture = this.bent.value;
    if (texture.image.data === this.bends) {
      const row = Math.floor(before / across);
      texture.addUpdateRange(row * long * 4, (Math.ceil(this.corners / across) - row) * long * 4);
      texture.needsUpdate = true;
    } else {
      this.bent.value.dispose();
      this.bent.value = plain(this.bends, long, this.bends.length / long / 4, HalfFloatType);
    }
  }
}
