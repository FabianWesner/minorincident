// Meshopt-compress layout GLBs (EXT_meshopt_compression + KHR_mesh_quantization), in place and
// idempotent. Blender exports float32 positions/normals/uvs: ~2 MB per L1 district before this step.
// Verifies that every named node keeps its world transform and every mesh its world bounds.
// Usage: tsx tools/layouts/compress.ts public/assets/layouts/D-RES.base.glb [...]
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { getBounds, meshopt, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Box3, Mesh, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder as ThreeMeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

async function parse(bytes: Uint8Array): Promise<Object3D> {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const { scene, parser } = await new GLTFLoader().setMeshoptDecoder(ThreeMeshoptDecoder).parseAsync(buffer, '');
  // Multi-primitive meshes get generated child names whose suffixes can change
  // when material primitives are reordered. Compare their union at the glTF node.
  scene.traverse(node => {
    const id = parser.associations.get(node)?.nodes;
    if (id !== undefined) node.userData.compressionNode = id;
  });
  scene.updateMatrixWorld(true);
  return scene;
}
/** Empties (placement/crown/anchor references) by traversal order; meshes as union world bounds per
 * name (quantization rescales mesh-bearing nodes by design, and GLTFLoader groups primitives),
 * since GLTFLoader may emit multi-primitive meshes as a group whose child order is not stable. */
function signature(scene: Object3D): Map<string, number[]> {
  const out = new Map<string, number[]>(),
    boxes = new Map<string, Box3>();
  let i = 0;
  scene.traverse(node => {
    if (node instanceof Mesh) {
      let owner: Object3D = node;
      while (owner.parent && owner.userData.compressionNode === undefined) owner = owner.parent;
      const key = `${owner.userData.compressionNode}:${owner.name}`;
      const box = boxes.get(key) ?? new Box3();
      box.union(new Box3().setFromObject(node));
      boxes.set(key, box);
    } else if (!node.children.some(child => child instanceof Mesh)) out.set(`${node.name}#${i++}`, node.matrixWorld.toArray());
  });
  for (const [name, box] of [...boxes].sort(([x], [y]) => x.localeCompare(y)))
    out.set(`mesh:${name}`, [...box.min.toArray(), ...box.max.toArray()]);
  return out;
}
export async function compressLayoutGlb(path: string): Promise<{ before: number; after: number; skipped: boolean }> {
  const input = readFileSync(path);
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const document = await io.readBinary(input);
  const used = new Set(
    document
      .getRoot()
      .listExtensionsUsed()
      .map(e => e.extensionName),
  );
  if (used.has('EXT_meshopt_compression') && used.has('KHR_mesh_quantization'))
    return { before: input.length, after: input.length, skipped: true };
  // Large extents retain exact positions below so bounds stay within the 1 cm visual tolerance.
  const bounds = document
      .getRoot()
      .listScenes()
      .map(scene => getBounds(scene)),
    extent = Math.max(0, ...bounds.flatMap(b => [0, 2].map(a => b.max[a] - b.min[a])));
  if (
    document
      .getRoot()
      .listNodes()
      .some(n => n.getExtras().terrainChunk) ||
    extent > 200
  ) {
    // Adjacent terrain/paint primitives must retain identical boundary positions.
    // Large horizon bounds exceed 16-bit position precision at the 1 cm visual tolerance; keep
    // positions exact there too while quantizing all other streams.
    await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(?!POSITION$)/ }));
    document
      .createExtension(EXTMeshoptCompression)
      .setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  } else await document.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  // Some terrain-only GLBs have no quantizable non-position attributes. Keep their exact
  // positions and declare the same quantization decoder contract as the rest of the pipeline.
  if (
    !document
      .getRoot()
      .listExtensionsUsed()
      .some(e => e.extensionName === 'KHR_mesh_quantization')
  )
    document.createExtension(KHRMeshQuantization).setRequired(true);
  const output = await io.writeBinary(document);
  const [a, b] = [signature(await parse(input)), signature(await parse(output))];
  // Quantization inserts no nodes; it rescales mesh nodes. Compare by traversal order and name.
  if (a.size !== b.size) throw new Error(`${path}: node count changed ${a.size} -> ${b.size}`);
  const tolerance = 0.01; // metres; 16-bit positions over a 60 m district quantize to ~1 mm
  for (const [[key, x], [key2, y]] of [...a].map((entry, i) => [entry, [...b][i]] as const)) {
    if (key !== key2) throw new Error(`${path}: node order changed at ${key} / ${key2}`);
    const error = Math.max(...x.map((v, i) => Math.abs(v - y[i])));
    if (error > tolerance) throw new Error(`${path}: ${key} moved by ${error.toFixed(4)}`);
  }
  writeFileSync(path, output);
  return { before: input.length, after: output.length, skipped: false };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const path of process.argv.slice(2)) console.log(path, await compressLayoutGlb(path));
}
