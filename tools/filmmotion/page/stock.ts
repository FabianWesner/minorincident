// One finished copy of each figure is kept; every doll in the page is a cheap copy of it that shares geometry, pictures and shaders.
import { BufferAttribute, BufferGeometry, Mesh, Skeleton as Bones, SkinnedMesh, type InterleavedBufferAttribute, type Object3D, type Texture } from 'three/webgpu';
import type { Known } from '../../filmlab/cut';
import type { Figure as Model } from '../../filmlab/figure';
import type { Skeleton } from '../core/skeleton';
import type { prepare } from './things';

export type Stock = { initialCuts?: { full?: Mesh[]; light?: Mesh[] }; lightDigest?: string; /** The thing in its hand (things.ts). */ carried?: Awaited<ReturnType<typeof prepare>>; model: Model; skeleton: Skeleton; /** What a doll may not throw away. */ own: Set<unknown>; /** The same body with few triangles, for figures that are small in the picture; its corners know the joints of the whole one. */ light?: Mesh[]; /** And with fewer still. */ speck?: Mesh[]; /** What a first cut leaves, whole and light. */ cuts: Known; lightCuts: Known };
type Any = BufferAttribute | InterleavedBufferAttribute;

/** Triangles of a mesh with their own plain corners. One layout everywhere: a cut mesh then draws with the shader of the whole one. */
function take(g: BufferGeometry, triangles: number[], shapes: boolean) {
  const index = g.index!.array, seen = new Map<number, number>(), from: number[] = [], out = new Uint32Array(triangles.length * 3);
  triangles.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const v = index[t * 3 + k];
      let n = seen.get(v);
      if (n === undefined) { seen.set(v, (n = from.length)); from.push(v); }
      out[i * 3 + k] = n;
    }
  });
  const plain = (a: Any, name = '') => {
    const s = a.itemSize, d = name === 'skinIndex' ? new Uint16Array(from.length * s) : new Float32Array(from.length * s);
    for (let i = 0; i < from.length; i++) for (let k = 0; k < s; k++) d[i * s + k] = a.getComponent(from[i], k);
    return Object.assign(new BufferAttribute(d, s), { name: a.name });
  };
  const made = new BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) made.setAttribute(name, plain(a, name));
  if (shapes) for (const [name, list] of Object.entries(g.morphAttributes)) (made.morphAttributes as Record<string, BufferAttribute[]>)[name] = list!.map(a => plain(a));
  made.morphTargetsRelative = g.morphTargetsRelative;
  made.setIndex(new BufferAttribute(out, 1));
  return made;
}
/** Face shapes stay with the triangles they move. The rest is a mesh of its own, so that a lost arm does not touch the face: shapes make a shader that fits one geometry only. */
export function part(f: Model) {
  for (const m of [...f.meshes] as SkinnedMesh[]) {
    const g = m.geometry;
    if (!m.isSkinnedMesh || !g.index || !g.attributes._rest) continue;
    const moved = new Uint8Array(g.attributes.position.count), all = [...(g.morphAttributes.position ?? []), ...(g.morphAttributes.normal ?? [])];
    for (const a of all) for (let i = 0; i < moved.length; i++) if (Math.abs(a.getX(i)) + Math.abs(a.getY(i)) + Math.abs(a.getZ(i)) > 1e-5) moved[i] = 1;
    const face: number[] = [], still: number[] = [], index = g.index.array;
    for (let t = 0; t < index.length / 3; t++) (moved[index[t * 3]] || moved[index[t * 3 + 1]] || moved[index[t * 3 + 2]] ? face : still).push(t);
    const set = (x: SkinnedMesh, made: BufferGeometry) => { x.geometry = made; x.userData = { ...m.userData, rest: made.attributes._rest.array }; };
    if (face.length && still.length) {
      const x = new SkinnedMesh(g, m.material);
      set(x, take(g, still, false));
      x.name = m.name; x.renderOrder = m.renderOrder; x.castShadow = m.castShadow; x.receiveShadow = m.receiveShadow; x.frustumCulled = false;
      x.position.copy(m.position); x.quaternion.copy(m.quaternion); x.scale.copy(m.scale);
      m.parent!.add(x);
      x.updateMatrixWorld(true);
      x.bind(m.skeleton, m.bindMatrix.clone());
      f.meshes.push(x);
      set(m, take(g, face, true));
    } else set(m, take(g, face.length ? face : still, face.length > 0));
  }
}
/** Dressed meshes of a light file, on the joints of the whole one. */
export function lighten(light: Model, whole: Model) {
  const { skeleton } = whole.meshes.find(m => (m as SkinnedMesh).isSkinnedMesh) as SkinnedMesh, names = skeleton.bones.map(b => b.name);
  for (const m of light.meshes as SkinnedMesh[]) {
    const { skinIndex: a } = m.geometry.attributes, to = m.skeleton.bones.map(b => names.indexOf(b.name));
    if (to.includes(-1)) throw Error(`light version: unknown joint ${m.skeleton.bones[to.indexOf(-1)].name}`);
    if (to.some((v, i) => v !== i)) {
      const joints = new Uint16Array(a.count * 4);
      for (let i = 0; i < joints.length; i++) joints[i] = to[a.getComponent(i >> 2, i & 3)];
      m.geometry.setAttribute('skinIndex', new BufferAttribute(joints, 4));
    }
    m.bind(skeleton, m.bindMatrix.clone());
  }
  return light.meshes;
}
export function stock(model: Model, skeleton: Skeleton, light?: Mesh[], speck?: Mesh[]): Stock {
  const own = new Set<unknown>();
  // Its number stays with a mesh when others are gone: see `Known`.
  for (const all of [model.meshes, light ?? []]) all.forEach((m, i) => (m.userData.nth = i));
  for (const m of [...model.meshes, ...(light ?? []), ...(speck ?? [])]) for (const a of [m.geometry, m.geometry.index, ...Object.values(m.geometry.attributes)]) own.add(a);
  return { model, skeleton, own, light, speck, cuts: { done: new Map(), own }, lightCuts: { done: new Map(), own } };
}
/** A figure of its own: bones and weights are new, everything heavy is shared. */
export function copy(f: Model): Model {
  // `clone` writes the extras out as text and reads them in again, millions of numbers: they are handed over by hand.
  const all: Object3D[] = [], kept: Record<string, unknown>[] = [], to = new Map<Object3D, Object3D>();
  f.root.traverse(o => (all.push(o), kept.push(o.userData), (o.userData = {})));
  const root = f.root.clone(true);
  let i = 0;
  root.traverse(o => (to.set(all[i], o), (o.userData = { ...kept[i] }), i++));
  all.forEach((o, k) => (o.userData = kept[k]));
  const same = new Map<Bones, Bones>();
  for (const o of all) {
    if (!(o instanceof SkinnedMesh)) continue;
    let s = same.get(o.skeleton);
    if (!s) same.set(o.skeleton, (s = new Bones(o.skeleton.bones.map(b => to.get(b) as never), o.skeleton.boneInverses)));
    (to.get(o) as SkinnedMesh).bind(s, o.bindMatrix.clone());
  }
  const model = to.get(f.model)!;
  root.updateMatrixWorld(true);
  return { ...f, root: root as Model['root'], stage: to.get(f.stage) as Model['stage'], model, meshes: f.meshes.map(m => to.get(m) as Mesh), bone: name => model.getObjectByName(name) };
}
/** Gives the graphics memory of a used doll back, but nothing that the stock still needs. */
export function drop(meshes: Mesh[], used: Iterable<BufferGeometry>, { own }: Stock) {
  // Shape and material live on in the other copies, so the renderer has to be told for each mesh that it may forget it.
  for (const m of meshes) m.dispose();
  for (const g of new Set([...used, ...meshes.map(m => m.geometry)])) {
    if (own.has(g)) continue;
    for (const [name, a] of Object.entries(g.attributes)) if (own.has(a)) g.deleteAttribute(name);
    if (own.has(g.index)) g.setIndex(null);
    g.dispose();
  }
  for (const s of new Set(meshes.map(m => (m as SkinnedMesh).skeleton).filter(Boolean))) s.dispose();
}
export function pictures(meshes: Mesh[]) {
  const all = new Set<Texture>();
  for (const m of meshes) for (const x of Object.values((m.userData.original ?? m.material) as object)) if ((x as Texture | null)?.isTexture) all.add(x as Texture);
  return all;
}
