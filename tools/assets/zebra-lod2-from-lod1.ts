/**
 * Rebuild the amb.zebra distance tier from the production LOD1 surface (which matches LOD0's extents and silhouette):
 * the skinned body is simplified with its UVs and skin weights, every extremity of the body is vertex-locked so
 * tail, ears and muzzle keep their reach, and the LOD1 atlas, skeleton, stump caps and eyes are carried over unchanged.
 * Usage: tsx tools/assets/zebra-lod2-from-lod1.ts <lod1.glb> <out.glb> [targetBodyTriangles]
 */
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, reorder } from '@gltf-transform/functions';
import { assetIO } from './io';

const [lod1, out, targetArg] = process.argv.slice(2);
if (!lod1 || !out) throw new Error('Usage: zebra-lod2-from-lod1.ts <lod1.glb> <out.glb> [targetBodyTriangles]');
const target = Number(targetArg ?? 580),
  uvWeight = Number(process.env.UV_WEIGHT ?? 1),
  maxError = Number(process.env.MAX_ERROR ?? 0.2);
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const io = await assetIO();
const doc = await io.read(lod1);
const body = doc
  .getRoot()
  .listMeshes()
  .flatMap(m => m.listPrimitives())
  .find(p => p.getAttribute('TEXCOORD_0') && (p.getIndices()?.getCount() ?? 0) > 300)!;
const position = body.getAttribute('POSITION')!,
  count = position.getCount();
const pos = new Float32Array(count * 3),
  tmp: number[] = [0, 0, 0];
for (let i = 0; i < count; i++) {
  position.getElement(i, tmp);
  pos.set(tmp, i * 3);
}
const uv = body.getAttribute('TEXCOORD_0')!,
  weights = body.getAttribute('WEIGHTS_0')!;
const attrs = new Float32Array(count * 6),
  w4: number[] = [0, 0, 0, 0],
  t2: number[] = [0, 0];
for (let i = 0; i < count; i++) {
  uv.getElement(i, t2);
  weights.getElement(i, w4);
  attrs.set([t2[0], t2[1], w4[0], w4[1], w4[2], 0], i * 6);
}
// Lock the extreme vertices on every axis, and each axis again within the head/tail thirds of the body.
const lock = new Uint8Array(count);
const idx = body.getIndices()!.getArray() as Uint32Array | Uint16Array;
for (let axis = 0; axis < 3; axis++)
  for (const dir of [-1, 1]) {
    for (const [lo, hi] of [
      [0, 1],
      [0, 0.33],
      [0.67, 1],
    ]) {
      let best = -1;
      let min = Infinity,
        max = -Infinity;
      for (let i = 0; i < count; i++) {
        min = Math.min(min, pos[i * 3]);
        max = Math.max(max, pos[i * 3]);
      }
      for (let i = 0; i < count; i++) {
        const along = (pos[i * 3] - min) / (max - min);
        if (along < lo || along > hi) continue;
        if (best < 0 || pos[i * 3 + axis] * dir > pos[best * 3 + axis] * dir) best = i;
      }
      if (best >= 0) lock[best] = 1;
    }
  }
const [simplified, error] = MeshoptSimplifier.simplifyWithAttributes(
  Uint32Array.from(idx),
  pos,
  3,
  attrs,
  6,
  [uvWeight, uvWeight, 0.5, 0.5, 0.5, 0],
  lock,
  target * 3,
  maxError,
  (process.env.FLAGS ?? '').split(',').filter(Boolean) as never[],
);
const [remap, unique] = MeshoptSimplifier.compactMesh(simplified);
const names = body.listSemantics();
for (const semantic of names) {
  // Copy the raw (possibly normalized-integer) components; getElement would hand back floats.
  const accessor = body.getAttribute(semantic)!,
    size = accessor.getElementSize(),
    raw = accessor.getArray()!;
  const dst = new (raw.constructor as new (n: number) => Float32Array)(unique * size);
  for (let i = 0; i < count; i++) {
    const j = remap[i];
    if (j === 0xffffffff) continue;
    for (let k = 0; k < size; k++) dst[j * size + k] = raw[i * size + k];
  }
  accessor.setArray(dst);
}
// compactMesh already rewrote `simplified` to the compacted vertex numbering.
body.getIndices()!.setArray(Uint32Array.from(simplified));
await doc.transform(prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }));
// Same codec settings as the crowd skin pipeline: positions stay in the bind frame, the stream is meshopt-quantized.
doc
  .createExtension(EXTMeshoptCompression)
  .setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
console.log(JSON.stringify({ bodyTriangles: simplified.length / 3, vertices: unique, error }));
