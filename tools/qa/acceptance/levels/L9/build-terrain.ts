/** Split the retained greybox into independently unloadable local cells and a
 * coarse horizon. No Blender rebuild or change to the gameplay layout is needed. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cloneDocument, join, prune, simplify } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { packStatic } from '../../../../assets/pack-static';
import { layoutTerrainChunks } from '../../../../../src/sim/world/TerrainChunks';
import type { DistrictLayout } from '../../../../../src/content/districts/types';
const district = process.argv[2] ?? 'D-CROSSING';
if (!['D-CROSSING', 'D-CURE'].includes(district)) throw Error(`Unsupported streamed district ${district}`);
const layout = JSON.parse(readFileSync(`public/assets/layouts/${district}.layout.json`, 'utf8')) as DistrictLayout;
const chunks = layoutTerrainChunks(layout);

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const source = await io.read(`public/assets/layouts/${district}.base.glb`);
for (const extension of source.getRoot().listExtensionsUsed()) extension.dispose();
const out = `public/assets/layouts/${district}.chunks`;
mkdirSync(out, { recursive: true });
const counts: Record<string, number> = {};
for (const cell of chunks) {
  const doc = cloneDocument(source);
  for (const node of doc.getRoot().listNodes()) {
    if (node.getExtras().terrainChunk !== cell.id) node.dispose();
    else node.setTranslation([0, 0, 0]); // origin belongs to the runtime cell, not the geometry
  }
  await doc.transform(prune());
  const triangles = doc
    .getRoot()
    .listMeshes()
    .reduce(
      (sum, mesh) =>
        sum + mesh.listPrimitives().reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')!.getCount()) / 3, 0),
      0,
    );
  if (triangles > 800) throw Error(`${cell.id}: ${triangles} exceeds the terrain LOD2 cap`);
  counts[cell.id] = triangles;
  await io.write(`${out}/${cell.id}.glb`, doc);
}
/** Materials that only the detail overlays use (layouts/D-CROSSING/dress.py): the coarse horizon keeps the plain ground.
 * D-CURE (look-l10): verge/road wear patches fragment the ground, so its horizon is one coarse ground sheet plus the road. */
const nearField = new Set([
  'pal_picketWhite',
  'pal_canvasTan',
  'pal_leather',
  'pal_mustard',
  'pal_mustardLight',
  'pal_apronOlive',
  'pal_olive',
  'pal_oliveLight',
  'pal_trouserLight',
  'pal_uiDark',
  'pal_pantsDark',
  'pal_pantsLight',
  'pal_leatherShadow',
  'pal_silver',
  'pal_capTan',
  'pal_khakiSeam',
  'pal_oliveSeam',
  'pal_pantsCargo',
]);
const horizon = cloneDocument(source);
for (const node of horizon.getRoot().listNodes()) {
  if (!node.getMesh()) {
    node.dispose();
    continue;
  }
  if (node.getExtras().terrainChunk) {
    const mesh = node.getMesh()!;
    for (const p of mesh.listPrimitives()) {
      const name = p.getMaterial()?.getName() ?? '';
      if (nearField.has(name) || (district === 'D-CURE' && name !== 'pal_asphalt')) p.dispose();
    } // paint and gravel ruts are near-field detail; D-CURE keeps only the road over its ground sheet
    const [x, y, z] = node.getTranslation();
    node.setTranslation([x, y - 0.01, z]); // no coplanar fighting; even 1 cm fork arrows stay within the 2 cm seam budget
    node.setExtras({});
  }
}
if (district === 'D-CURE') {
  const grass = horizon
    .getRoot()
    .listMaterials()
    .find(m => m.getName() === 'pal_grass');
  if (!grass) throw Error('D-CURE horizon: no pal_grass material for the ground sheet');
  const xs = layout.bounds.map(p => p[0]),
    zs = layout.bounds.map(p => p[1]),
    [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const buffer = horizon.getRoot().listBuffers()[0];
  const position = horizon
    .createAccessor()
    .setType('VEC3')
    .setArray(new Float32Array([x0, -0.03, z0, x1, -0.03, z0, x1, -0.03, z1, x0, -0.03, z1]))
    .setBuffer(buffer);
  const normal = horizon
    .createAccessor()
    .setType('VEC3')
    .setArray(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]))
    .setBuffer(buffer);
  const indices = horizon
    .createAccessor()
    .setType('SCALAR')
    .setArray(new Uint16Array([0, 2, 1, 0, 3, 2]))
    .setBuffer(buffer);
  const sheet = horizon
    .createMesh('horizon-ground')
    .addPrimitive(
      horizon.createPrimitive().setAttribute('POSITION', position).setAttribute('NORMAL', normal).setIndices(indices).setMaterial(grass),
    );
  horizon.getRoot().listScenes()[0].addChild(horizon.createNode('horizon-ground').setMesh(sheet));
}
await horizon.transform(join(), prune());
// D-CROSSING's distant static horizon can discard coplanar subdivisions;
// detailed resident cells retain their full geometry.
if (district === 'D-CROSSING') {
  await MeshoptSimplifier.ready;
  await horizon.transform(simplify({ simplifier: MeshoptSimplifier, ratio: 0.9, error: 0.001 }), prune());
}
const horizonTriangles = horizon
  .getRoot()
  .listMeshes()
  .reduce(
    (sum, mesh) =>
      sum + mesh.listPrimitives().reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')!.getCount()) / 3, 0),
    0,
  );
if (horizonTriangles > 10_000) throw Error(`Horizon: ${horizonTriangles} exceeds 10,000`);
await io.write(`public/assets/layouts/${district}.horizon.glb`, horizon);
await packStatic(`public/assets/layouts/${district}.horizon.glb`);
writeFileSync(
  `${out}/manifest.json`,
  JSON.stringify({ sourceHash: layout.geometryHash, horizonTriangles, triangles: counts }, null, 2) + '\n',
);
console.log(`${chunks.length} local cells (max ${Math.max(...Object.values(counts))} triangles), horizon ${horizonTriangles} triangles`);
