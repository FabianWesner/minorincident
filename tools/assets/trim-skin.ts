// Bring an authored skin inside its triangle budget: npx tsx tools/assets/trim-skin.ts <model.glb> <triangles>
// Only triangles go, where the surface is flattest; every kept vertex keeps its place, UV, weights and role, so the atlas
// stays valid. Eyes with a role of their own are never touched. Then: optimize.ts <skin id> and bake-figure.ts <figure id>.
import { prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { assetIO } from './io';

const [path, wanted] = process.argv.slice(2);
if (!path || !Number(wanted)) throw Error('Usage: trim-skin.ts <model.glb> <triangles>');
const eyeRole = 2;
const io = await assetIO(),
  document = await io.read(path);
await MeshoptSimplifier.ready;
const primitives = document
  .getRoot()
  .listMeshes()
  .flatMap(mesh => mesh.listPrimitives());
const [body] = [...primitives].sort((a, b) => b.getIndices()!.getCount() - a.getIndices()!.getCount());
const rest = primitives.reduce((sum, p) => sum + (p === body ? 0 : p.getIndices()!.getCount()), 0);
const read = (name: string) => body.getAttribute(name)!;
const count = read('POSITION').getCount(),
  positions = new Float32Array(count * 3),
  looks = new Float32Array(count * 5),
  locked = new Uint8Array(count);
for (let i = 0; i < count; i++) {
  positions.set(read('POSITION').getElement(i, []), i * 3);
  looks.set([...read('NORMAL').getElement(i, []), ...read('TEXCOORD_0').getElement(i, [])], i * 5);
  locked[i] = Number(read('_ROLE').getScalar(i) === eyeRole);
}
const source = Uint32Array.from(body.getIndices()!.getArray()!);
const [kept, error] = MeshoptSimplifier.simplifyWithAttributes(
  source,
  positions,
  3,
  looks,
  5,
  [0.3, 0.3, 0.3, 1, 1],
  locked,
  Number(wanted) * 3 - rest,
  0.05,
  [],
);
body.getIndices()!.setArray(kept);
const height = MeshoptSimplifier.getScale(positions, 3);
await document.transform(prune({ keepLeaves: true, keepExtras: true, keepAttributes: true }));
// Drop the vertices no triangle uses any more.
const used = [...new Set(kept)].sort((a, b) => a - b),
  slot = new Map(used.map((vertex, i) => [vertex, i]));
for (const name of body.listSemantics()) {
  const attribute = body.getAttribute(name)!,
    size = attribute.getElementSize(),
    from = attribute.getArray()!,
    to = new (from.constructor as new (n: number) => typeof from)(used.length * size);
  for (const [i, vertex] of used.entries()) for (let k = 0; k < size; k++) to[i * size + k] = from[vertex * size + k];
  attribute.setArray(to);
}
body.getIndices()!.setArray(Uint32Array.from(kept, i => slot.get(i)!));
await io.write(path, document);
console.log(
  `${path}: ${(source.length + rest) / 3} > ${(kept.length + rest) / 3} triangles, off by up to ${(error * height * 1000).toFixed(1)} mm (model units)`,
);
