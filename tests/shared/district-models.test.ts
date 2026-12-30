import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Scene } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DistrictAssets } from '../../src/render/assets/DistrictAssets';
import { Lighting } from '../../src/render/Lighting';
import { Materials } from '../../src/render/Materials';
import { levelOnePresentation } from '../../src/levels/L1/presentation';
import { levelTwoPresentation } from '../../src/levels/L2/presentation';
import { buildingDoors } from '../../src/data/buildingDoors';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function source(url: string) {
  const bytes = readFileSync(`public${url}`),
    parsed = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  parsed.scene.traverse(node => {
    const index = parsed.parser.associations.get(node)?.nodes;
    if (index !== undefined) node.name = parsed.parser.json.nodes[index].name ?? node.name;
  });
  return parsed.scene;
}

// L1 and L2 are the same town: whoever opened L1 after L2 got L2's Annex, whose doors are part of the wall.
test('a level gets its own building after another level of the same town', async () => {
  const id = 'bld.clinic-annex', doors = buildingDoors[id].leaves.map(leaf => leaf.node).sort();
  const lighting = new Lighting(new Scene()), materials = new Materials(lighting), registry = new DistrictAssets(materials, undefined, source);
  const leaves = async (lod: 'lod1' | 'lod2') => (await registry.asset(id, true, lod)).children.flatMap(mesh => mesh.userData.door ?? []);
  try {
    registry.useModels(levelTwoPresentation.config?.district?.modelAssets);
    const other = await registry.asset(id, true, 'lod2');
    registry.useModels(levelOnePresentation.config?.district?.modelAssets);
    const own = await registry.asset(id, true, 'lod2');
    expect(own).not.toBe(other);
    for (const lod of ['lod1', 'lod2'] as const) expect([...new Set(await leaves(lod))].sort()).toEqual(doors);
    expect(await registry.asset(id, true, 'lod2')).toBe(own);
  } finally {
    registry.dispose();
    materials.dispose();
    lighting.dispose();
  }
});
