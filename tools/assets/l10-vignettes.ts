/** Reuse production frozen corpse poses, then pack the Blender-authored L10 field props.
 * Run after assets/l10-vignettes/build.py --batch. No browser or living sim entity is used. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Document } from '@gltf-transform/core';
import { getBounds, prune, compactPrimitive, transformMesh } from '@gltf-transform/functions';
import { Quaternion, Vector3 } from 'three';
import { MeshLambertNodeMaterial } from 'three/webgpu';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import bakes from '../../src/assets/civilianBakes.json' with { type: 'json' };
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { packCrowdParts } from '../../src/render/assets/crowdParts';
import { repairDeathPoses } from '../../src/render/characters/deathPose';
import { framesPerClip, infectedClips } from '../../src/render/characters/crowdClipNames';
import type { AssetDef } from '../../src/assets/types';
import { assetIO } from './io';
import { optimizeAsset } from './optimize';
import { triangleCount } from './delivery';
import { validateDocument } from './validate';

Object.assign(globalThis, { __QA_HOOKS__: false });
const { StaticCorpses } = await import('../../src/render/characters/StaticCorpses');
const io = await assetIO();
await MeshoptSimplifier.ready;
function footprint(id: string) {
  const entry = manifest.find(a => a.id === id);
  if (!entry) throw Error('Missing source footprint ' + id);
  const { x, y, z } = entry.dimensions;
  return [x, y, z] as const;
}
const poses = ['death-back', 'death-side', 'death-crumple'] as const;
const sourcePath = 'public' + bakes['inf.common-worker:lod0:infected'];
const bytes = gunzipSync(readFileSync(sourcePath));
const baked = decodeCivilianBake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
repairDeathPoses(baked.clip, baked.geometry);
packCrowdParts(baked.geometry);
const frozen = new StaticCorpses(),
  material = new MeshLambertNodeMaterial();
const dimensions: Record<string, number[]> = {};
const reused = [
  ['prop.l10-abandoned-sedan-blue', 'veh.touring', 'wrecked'],
  ['prop.l10-abandoned-sedan-white', 'veh.taxi', 'wrecked'],
  ['prop.l10-crashed-helicopter', 'veh.helicopter-military', ''],
] as const;
for (const [id, base, decay] of reused)
  for (const suffix of ['', '.lod1', '.lod2']) {
    const doc = await io.read(`assets/${base}/model${decay ? '.' + decay : ''}${suffix}.glb`),
      scene = doc.getRoot().listScenes()[0];
    if (decay)
      for (const [name, angle] of [
        ['doorL', 1.1],
        ['doorR', -0.85],
      ] as const) {
        const node = doc
          .getRoot()
          .listNodes()
          .find(n => n.getName() === name);
        if (node)
          node.setRotation(
            new Quaternion()
              .fromArray(node.getRotation())
              .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), angle))
              .toArray(),
          );
      }
    else {
      const assembly = doc.createNode('crashTilt').setRotation(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1.05).toArray());
      for (const child of scene.listChildren()) assembly.addChild(child);
      scene.addChild(assembly);
      const rotor = doc
        .getRoot()
        .listNodes()
        .find(n => n.getName() === 'mainRotor');
      if (rotor) {
        scene.addChild(rotor);
        rotor.setTranslation([0, 0.15, 3]).setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4).toArray());
      }
      // Ground the rolled hull independently: a detached blade must never prop the hull up in mid-air.
      const hullBounds = getBounds(assembly);
      assembly.setTranslation([0, -hullBounds.min[1], 0]);
      for (const material of doc.getRoot().listMaterials())
        if (material.getEmissiveFactor().some(v => v > 0))
          material.setName('pal_uiDark').setEmissiveFactor([0, 0, 0]).setBaseColorFactor([0.025, 0.03, 0.025, 1]);
    }
    const b = getBounds(scene);
    const [x, y, z] = footprint(id);
    const fit = doc.createNode('fit').setScale([x / (b.max[0] - b.min[0]), y / (b.max[1] - b.min[1]), z / (b.max[2] - b.min[2])]);
    const shift = doc.createNode('resting').setTranslation([-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2]);
    for (const child of scene.listChildren()) shift.addChild(child);
    fit.addChild(shift);
    scene.addChild(fit);
    if (!decay) {
      // The aircraft is permanently on its side. Bake the roll into the
      // vertices so broad-phase bounds cannot include the upright rotor.
      const meshes = doc
        .getRoot()
        .listNodes()
        .filter(n => n.getMesh());
      const transforms = meshes.map(n => n.getWorldMatrix());
      for (const [i, node] of meshes.entries()) {
        const mesh = node.getMesh()!;
        transformMesh(mesh, transforms[i]);
        node.setMesh(null);
        scene.addChild(doc.createNode('wreck-' + i).setMesh(mesh));
      }
    }
    for (const node of doc.getRoot().listNodes()) if (node.getName() === 'front') node.setName('source-front');
    scene.addChild(doc.createNode('front').setTranslation([x / 2 + 0.5, 0.1, 0]));
    dimensions[id] = [x, y, z];
    const directory = `assets/${id}`;
    mkdirSync(directory, { recursive: true });
    await io.write(`${directory}/model${suffix}.glb`, doc);
  }
for (const pose of poses)
  for (const [suffix, cap] of [
    ['', 1000],
    ['.lod1', 830],
    ['.lod2', 410],
  ] as const) {
    const id = `prop.l10-corpse-${pose.slice(6)}`;
    const geometry = frozen.prepare(
      pose,
      baked.geometry,
      material,
      baked.clip,
      infectedClips.indexOf(pose) * framesPerClip + framesPerClip - 1,
    ).geometry;
    const doc = new Document(),
      buffer = doc.createBuffer(),
      primitive = doc.createPrimitive();
    for (const [key, name] of [
      ['position', 'POSITION'],
      ['normal', 'NORMAL'],
      ['color', 'COLOR_0'],
    ] as const) {
      const a = geometry.getAttribute(key),
        size = 3;
      const values = new Float32Array(a.count * size);
      for (let i = 0; i < a.count; i++) for (let j = 0; j < size; j++) values[i * size + j] = a.getComponent(i, j);
      primitive.setAttribute(name, doc.createAccessor().setType('VEC3').setArray(values).setBuffer(buffer));
    }
    const positions = primitive.getAttribute('POSITION')!.getArray() as Float32Array;
    const source = geometry.index
      ? Uint32Array.from(geometry.index.array)
      : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
    const [triangles] = MeshoptSimplifier.simplify(source, positions, 3, cap * 3, 0.06, ['Permissive']);
    if (triangles.length > cap * 3) throw Error('Pose over budget ' + id + suffix + ' ' + triangles.length / 3);
    primitive.setIndices(doc.createAccessor().setType('SCALAR').setArray(triangles).setBuffer(buffer));
    compactPrimitive(primitive);
    primitive.setMaterial(doc.createMaterial('pal_canvasTan').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(1));
    const root = doc.createNode('root'),
      body = doc.createNode('body').setMesh(doc.createMesh().addPrimitive(primitive));
    root.addChild(body).addChild(doc.createNode('front').setTranslation([0.5, 0.1, 0]));
    doc.createScene().addChild(root);
    const b = getBounds(body),
      [x, y, z] = footprint(id);
    const sx = x / (b.max[0] - b.min[0]),
      sy = y / (b.max[1] - b.min[1]),
      sz = z / (b.max[2] - b.min[2]);
    body.setScale([sx, sy, sz]).setTranslation([(-sx * (b.min[0] + b.max[0])) / 2, -sy * b.min[1], (-sz * (b.min[2] + b.max[2])) / 2]);
    dimensions[id] = [x, y, z];
    await doc.transform(prune());
    const directory = `assets/${id}`;
    mkdirSync(directory, { recursive: true });
    await io.write(`${directory}/model${suffix}.glb`, doc);
  }
frozen.dispose();
material.dispose();
baked.geometry.dispose();
writeFileSync('assets/l10-vignettes/corpse-source.json', JSON.stringify({ sourcePath, poses, dimensions }, null, 2) + '\n');
const ids = [
  'prop.l10-grave-cross',
  'decay.body-bag',
  'prop.l10-quarantine-tape',
  'prop.l10-cow-carcass',
  'prop.l10-shovel',
  ...poses.map(p => `prop.l10-corpse-${p.slice(6)}`),
  ...reused.map(r => r[0]),
];
const rows: unknown[] = [];
for (const id of ids) {
  const def = (manifest as AssetDef[]).find(a => a.id === id);
  if (!def) {
    console.log(`${id}: frozen source ready; register dimensions ${dimensions[id]?.map(n => +n.toFixed(4))}`);
    continue;
  }
  for (const [lod, suffix] of [
    [0, ''],
    [1, '.lod1'],
    [2, '.lod2'],
  ] as const) {
    const out = lod === 0 ? def.glb : lod === 1 ? def.lods!.lod1! : def.lods!.lod2!;
    await optimizeAsset(`assets/${id}/model${suffix}.glb`, out, def);
    const doc = await io.read(out),
      bytes = readFileSync(out).length;
    const result = validateDocument(doc, def, bytes, lod);
    if (result.errors.length) throw Error(`${id} LOD${lod}: ${result.errors.join('; ')}`);
    rows.push({ id, lod, triangles: triangleCount(doc), bytes, errors: result.errors });
  }
}
writeFileSync('assets/l10-vignettes/delivery-report.json', JSON.stringify(rows, null, 2) + '\n');

console.log(`L10 vignette delivery: ${rows.length} tiers validated`);
