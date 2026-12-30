// Draws what a figure has with it besides a weapon (core/carried.ts): the box on its back, which is part of its file, and the shield or the stick from files of their own.
import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Quaternion, Skeleton, SkinnedMesh, Vector3, type MeshStandardMaterial } from 'three/webgpu';
import type { Crowd } from '../../filmlab/crowd';
import { dress, loadFigure, type Figure as Model } from '../../filmlab/figure';
import { pixar } from '../../filmlab/root';
import type { Shared } from '../../filmlab/surfaces';
import { isLoad, type Thing } from '../core/carried';
import type { Figure } from '../core/figure';

export type Hand = 'shield' | 'stick';
/** Their files; the light ones lie beside them as `.lod1.glb` and `.lod2.glb`. */
export const hands: Record<Hand, string> = { shield: `/file${pixar}/step4/shield/riot-shield.glb`, stick: `/file${pixar}/step4/cane/cane.glb` };
type Made = { cloud: Float32Array; sizes: Mesh[][] };
const stock = new WeakMap<Shared, Partial<Record<Hand, Promise<Made>>>>();
/** Loads a thing once for all who carry it. */
export function prepare(kind: Hand, shared: Shared) {
  const all = stock.get(shared) ?? stock.set(shared, {}).get(shared)!;
  return (all[kind] ??= Promise.all(['', '.lod1', '.lod2'].map(async size => {
    const m = await loadFigure(hands[kind].replace(/\.glb$/, size + '.glb'));
    for (const x of m.meshes as Mesh[]) x.material = (x.material as MeshStandardMaterial).clone();
    dress(m, shared, false, !!size);
    return m;
  })).then(all => {
    const points: number[] = [], v = new Vector3();
    for (const x of all[0].meshes as Mesh[]) { const p = x.geometry.attributes.position; for (let i = 0; i < p.count; i++) points.push(...v.fromBufferAttribute(p, i).applyMatrix4(x.matrixWorld)); }
    return { cloud: Float32Array.from(points), sizes: all.map(m => m.meshes as Mesh[]) };
  }).catch(e => ((all[kind] = undefined), Promise.reject(e))));
}
/** The box when nobody wears it: it hangs on two joints, itself on the first, its straps on the second. For each shape once. */
const loose = new WeakMap<BufferGeometry, BufferGeometry>();
function unworn(g: BufferGeometry, bind: Matrix4, edge: number) {
  let made = loose.get(g);
  if (made) return made;
  made = new BufferGeometry();
  const { position: p } = g.attributes, joint = new Uint16Array(p.count * 4), weight = new Float32Array(p.count * 4), v = new Vector3();
  for (let i = 0; i < p.count; i++) { joint[i * 4] = +(v.fromBufferAttribute(p, i).applyMatrix4(bind).z > edge); weight[i * 4] = 1; }
  for (const [name, a] of Object.entries(g.attributes)) made.setAttribute(name, a);
  made.setAttribute('skinIndex', new BufferAttribute(joint, 4)); made.setAttribute('skinWeight', new BufferAttribute(weight, 4));
  made.setIndex(g.index);
  loose.set(g, made);
  return made;
}
const m4 = new Matrix4(), strap = new Matrix4(), at = new Vector3(), one = new Vector3(1, 1, 1), qa = new Quaternion(), qb = new Quaternion();
/** Seconds in which the straps sink down, and what is left of how far they stand off. */
const sink = 0.35, left = 0.07;
type Way = { thing: Thing; was: number[]; now: number[] };
export class Things {
  readonly root = new Group();
  private load?: Way; private hand?: Way;
  private made?: Made;
  /** The box lies about: its corners go by a row of their own, in which every joint stands where the box is. */
  private row = -1; private laid = false;
  private readonly unworn = new Map<Mesh, Mesh>(); private since = 0;
  private readonly plain = new Map<Mesh, Mesh>();
  constructor(private readonly model: Model) {}
  /** A new life of its figure. */
  begin(f: Figure, made?: Made) {
    this.laid = false; this.since = 0; this.made = made;
    for (const m of this.plain.values()) m.removeFromParent();
    this.plain.clear();
    const box = (this.model.meshes as Mesh[]).filter(m => isLoad(m.name)), cloud: number[] = [], kind = f.sheet.carries;
    for (const m of box) { m.visible = true; cloud.push(...(m.userData.rest as Float32Array)); }
    f.carried.wear(cloud);
    if (kind && made) f.carried.take(kind, made.cloud);
    const way = (thing?: Thing): Way | undefined => thing && { thing, was: [0, 0, 0, 0, 0, 0, 1], now: [0, 0, 0, 0, 0, 0, 1] };
    this.load = way(f.carried.load); this.hand = way(kind ? f.carried[kind] : undefined);
  }
  /** Remembers this tick and the one before. */
  keep() {
    if (this.load?.thing.lost) this.since += 1 / 60;
    for (const w of [this.load, this.hand]) if (w) {
      const { now, was, thing } = w;
      for (let k = 0; k < 7; k++) { was[k] = now[k]; now[k] = k < 3 ? thing.at[k] : thing.turn[k - 3]; }
    }
  }
  private matrix({ was, now }: Way, t: number) {
    return m4.compose(at.set(was[0] + (now[0] - was[0]) * t, was[1] + (now[1] - was[1]) * t, was[2] + (now[2] - was[2]) * t), qa.fromArray(was, 3).slerp(qb.fromArray(now, 3), t), one);
  }
  /** From where it lay on his back the straps fall flat onto it. `way`: where the box is. */
  private straps(way: Matrix4) {
    const { mid, half } = this.load!.thing, edge = mid[2] + half[2], u = Math.min(1, this.since / sink), k = 1 - (1 - left) * u * u * (3 - 2 * u);
    return strap.makeScale(1, 1, k).setPosition(0, 0, edge * (1 - k)).premultiply(way);
  }
  private off(m: Mesh) { return this.row >= 0 && !!this.load?.thing.lost && isLoad(m.name); }
  /** The row by which this mesh is drawn: the figure's own, but for a box that has come off. */
  rowOf(m: Mesh, own: number) { return this.off(m) ? this.row : own; }
  /** And in which shape. */
  shapeOf(m: Mesh) {
    if (!this.off(m)) return m;
    let to = this.unworn.get(m);
    if (!to) { this.unworn.set(m, (to = new Mesh(this.bare(m as SkinnedMesh), m.material))); to.name = m.name; to.renderOrder = m.renderOrder; }
    return to;
  }
  private bare(m: SkinnedMesh) { const { mid, half } = this.load!.thing; return unworn(m.geometry, m.bindMatrix, mid[2] + half[2]); }
  /** Call before the figure's meshes are added. */
  write(t: number, c: Crowd) {
    const lost = this.load?.thing.lost;
    if (!lost || (this.laid && lost.rests)) return;
    if (this.row < 0) this.row = c.take();
    const way = this.matrix(this.load!, t), all = [way.elements, this.straps(way).elements], from = this.row * c.stride;
    for (let j = 0; j < 2; j++) for (let k = 0; k < 3; k++) for (let n = 0; n < 4; n++) c.data[from + j * 12 + k * 4 + n] = all[j][n * 4 + k];
    this.laid = lost.rests && this.since > sink;
  }
  /** `size`: see `Crowd.sees`. */
  crowd(t: number, c: Crowd, size: number, by: number) {
    if (!this.hand || !this.made) return;
    const where = this.matrix(this.hand, t).clone();
    for (const m of this.made.sizes[size >= 2 ? 0 : size >= 1 ? 1 : 2]) c.put(m, m4.multiplyMatrices(where, m.matrixWorld), undefined, by);
  }
  /** Without a crowd: meshes of their own. */
  show(t: number) {
    const set = (from: Mesh, way: Way, also: Matrix4) => {
      let m = this.plain.get(from);
      if (!m) { this.plain.set(from, (m = new Mesh(from.geometry, from.material))); m.userData = { ...from.userData }; m.castShadow = m.receiveShadow = true; m.frustumCulled = m.matrixAutoUpdate = false; this.root.add(m); }
      m.matrix.copy(this.matrix(way, t)).multiply(also);
    };
    if (this.load?.thing.lost) for (const m of this.model.meshes as SkinnedMesh[]) if (isLoad(m.name)) {
      let to = this.plain.get(m) as SkinnedMesh | undefined;
      if (!to) {
        this.plain.set(m, (to = new SkinnedMesh(this.bare(m), m.material)));
        to.userData = { ...m.userData }; to.castShadow = to.receiveShadow = true; to.frustumCulled = false;
        // Its joints hang below it, so they go along with whatever the figure stands in.
        const joints = [new Bone(), new Bone()];
        for (const b of joints) { b.matrixAutoUpdate = false; to.add(b); }
        to.bind(new Skeleton(joints, [new Matrix4(), new Matrix4()]), m.bindMatrix.clone());
        this.root.add(to);
      }
      m.visible = false;
      const way = this.matrix(this.load, t), [a, b] = to.skeleton.bones;
      a.matrix.copy(way); b.matrix.copy(this.straps(way));
      to.updateMatrixWorld(true);
    }
    if (this.hand && this.made) for (const m of this.made.sizes[0]) set(m, this.hand, m.matrixWorld);
  }
  /** Gives its row back. */
  end(c?: Crowd) {
    if (this.row >= 0) c?.give(this.row);
    this.row = -1;
    this.root.removeFromParent();
  }
}
