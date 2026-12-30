// What the street works out of each packed figure, always with the same result, is worked out here once and laid into its file: which corners are
// left of a whole body (Crowd.shorten), where its skin bends, how its hair lies (filmlab/prepare.ts), its eyes, lids and joints. The game only
// reads it: that was half a second for each figure. The numbers of the corners that stay do not change.
import { readFileSync } from 'node:fs';
import type { Mesh, MeshStandardMaterial, SkinnedMesh } from 'three/webgpu';
import { Box3, BufferAttribute, Matrix4, Vector3 } from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { Crowd } from '../filmlab/crowd';
import type { Figure } from '../filmlab/figure';
import { balls, lidEdge, prepare, restPositions, type Ball } from '../filmlab/prepare';
import { classOf } from '../filmlab/surfaces';
import { nearby } from '../filmlab/thin';
import { skeletonOf } from '../filmmotion/page/joints';
import { markOf, measures, tell } from './fitted';
import { type Json, type Numbers, open, read, writer } from './pack';

/** The shapes of a file as three.js reads them, without its pictures. */
export async function shapes(j: Json, bin: Buffer): Promise<GLTF> {
  const bare = structuredClone(j) as Json & { materials: object[] };
  bare.images = []; bare.textures = [];
  bare.materials = bare.materials.map(m => Object.fromEntries(Object.entries(m).filter(([k]) => !/Texture$|^pbr/.test(k))));
  const text = Buffer.from(JSON.stringify(bare)), pad = -text.length & 3, head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + pad + bin.length, 8); head.writeUInt32LE(text.length + pad, 12); head.write('JSON', 16);
  mid.writeUInt32LE(bin.length, 0); mid.write('BIN\0', 4);
  const all = Buffer.concat([head, text, Buffer.alloc(pad, ' '), mid, bin]);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer, '');
}
const mark = markOf(measures.map(n => readFileSync(new URL(`../filmmotion/${n === 'joints' ? 'page' : 'core'}/${n}.ts`, import.meta.url), 'utf8')));
/** `kg`: what the figure weighs, by its recipe. `far`: a file with few triangles, which keeps all of them. */
export async function fit(file: Buffer, kg: number, far: boolean): Promise<Buffer> {
  const { json: j, bin } = open(file), gltf = await shapes(j, bin), model = gltf.scene, meshes: SkinnedMesh[] = [], still = new Matrix4();
  model.updateMatrixWorld(true);
  model.traverse(o => (o as Mesh).isMesh && meshes.push(o as SkinnedMesh));
  const box = new Box3(), v = new Vector3(), kindOf = (m: Mesh) => classOf((m.material as MeshStandardMaterial).name);
  for (const m of meshes) {
    const rest = (m.userData.rest = restPositions(m, still));
    for (let i = 0; i < rest.length; i += 3) box.expandByPoint(v.fromArray(rest, i));
  }
  const figure = { root: model, stage: model, model, meshes, eyes: [], bone: (n: string) => model.getObjectByName(n) } as unknown as Figure;
  const skeleton = far ? undefined : skeletonOf(figure, kg);
  const eyes = meshes.filter(m => /^(eye|emissive)$/.test(kindOf(m))).flatMap(m => balls(m.userData.rest as Float32Array)).filter(b => !!b) as Ball[];
  const skins = meshes.filter(m => kindOf(m) === 'skin').map(m => m.userData.rest as Float32Array);
  const lids = eyes.length === 2 ? eyes.map(b => lidEdge(b, skins)) : [];
  /** Curvature of skin, and the way hair lies, for each corner. */
  const more = new Map<SkinnedMesh, Record<string, { type: string; x: Float32Array | Int16Array }>>();
  const at = new Map(meshes.map(m => { const o = gltf.parser.associations.get(m) as { meshes: number; primitives: number }; return [m, j.meshes[o.meshes].primitives[o.primitives]]; }));
  const made = new Map<string, MeshStandardMaterial>();
  meshes.forEach((m, k) => {
    const kind = kindOf(m), own = m.material as MeshStandardMaterial, n = m.geometry.attributes.position.count;
    prepare(m, still, m.userData.rest as Float32Array, kind, eyes, own.userData.splay as number, far);
    const { _info: info, tangent } = m.geometry.attributes, extra: Record<string, { type: string; x: Float32Array | Int16Array }> = {};
    if (kind === 'skin') extra._CURVE = { type: 'SCALAR', x: Float32Array.from({ length: n }, (_, i) => info.getX(i)) };
    if (tangent && kind !== 'eye' && kind !== 'emissive') extra._LIE = { type: 'VEC4', x: Int16Array.from(tangent.array, x => Math.round(Math.max(-1, Math.min(1, x)) * 32767)) };
    more.set(m, extra);
    // Joined by material, as in the street, and told where each corner comes from.
    const key = [kind, own.name].join();
    m.material = made.get(key) ?? made.set(key, Object.assign(own.clone(), { name: 'film_' + kind })).get(key)!;
    m.geometry.setAttribute('_from', new BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i & 1 ? i >> 1 : k)), 2));
  });
  /** The triangles of each mesh that stay. */
  const kept = new Map(meshes.map(m => [m, [] as number[]]));
  if (!far) {
    const all = [...meshes], crowd = new Crowd();
    crowd.join(figure);
    for (const m of figure.meshes) {
      const from = m.geometry.attributes._from, index = await crowd.fewer(m, nearby[(m.material as MeshStandardMaterial).name] ?? nearby.film_figure);
      for (let t = 0; t < index.length; t += 3) {
        const own = from.getX(index[t]);
        if (from.getX(index[t + 1]) !== own || from.getX(index[t + 2]) !== own) throw Error(`a triangle hangs between two meshes of ${m.name}`);
        kept.get(all[own])!.push(from.getY(index[t]), from.getY(index[t + 1]), from.getY(index[t + 2]));
      }
    }
    crowd.dispose();
  } else for (const m of meshes) kept.get(m)!.push(...m.geometry.index!.array);
  const { put, squeezed, numbers, done, views, accessors } = writer();
  for (const [m, p] of at) {
    const triangles = kept.get(m)!, to = new Map<number, number>(), index = Uint32Array.from(triangles, v => to.get(v) ?? (to.set(v, to.size), to.size - 1)), from = [...to.keys()];
    const some = (x: Numbers, k: number) => { const y = new (x.constructor as Float32ArrayConstructor)(from.length * k); from.forEach((v, i) => { for (let c = 0; c < k; c++) y[i * k + c] = x[v * k + c]; }); return y; };
    const place = (name: string, i: number) => { const a = j.accessors[i], x = read(j, bin, a), y = some(x, x.length / a.count); return numbers({ ...a, count: from.length }, name, y, true); };
    p.attributes = Object.fromEntries(Object.entries(p.attributes).map(([n, i]) => [n, place(n, i)]));
    if (p.targets) p.targets = p.targets.map(t => Object.fromEntries(Object.entries(t).map(([n, i]) => [n, place('shape ' + n, i)])));
    for (const [name, { type, x }] of Object.entries(more.get(m)!)) {
      const k = x.length / m.geometry.attributes.position.count, y = some(x, k), whole = y instanceof Int16Array;
      p.attributes[name] = accessors.push({ bufferView: squeezed(new Uint8Array(y.buffer), from.length, y.BYTES_PER_ELEMENT * k, 'ATTRIBUTES'), componentType: whole ? 5122 : 5126, ...(whole ? { normalized: true } : {}), count: from.length, type }) - 1;
    }
    const wide = from.length > 65535, data = wide ? index : Uint16Array.from(index);
    p.indices = accessors.push({ bufferView: squeezed(new Uint8Array(data.buffer), data.length, wide ? 4 : 2, 'TRIANGLES'), componentType: wide ? 5125 : 5123, count: data.length, type: 'SCALAR' }) - 1;
  }
  for (const s of j.skins) s.inverseBindMatrices = numbers(j.accessors[s.inverseBindMatrices], 'joints', read(j, bin, j.accessors[s.inverseBindMatrices]), true);
  for (const image of j.images ?? []) {
    const { byteOffset = 0, byteLength } = j.bufferViews[image.bufferView], data = bin.subarray(byteOffset, byteOffset + byteLength);
    image.bufferView = views.push({ buffer: 0, byteOffset: put(data), byteLength }) - 1;
  }
  tell(j, { height: box.max.y, lowest: box.min.y, eyes, lids, skeleton, kg, mark });
  return done(j);
}
