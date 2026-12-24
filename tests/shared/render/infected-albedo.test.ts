import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DataTexture, Group, LinearFilter, type Node, Scene, TextureNode } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import deliveries from '../../../src/assets/civilianBakes.json' with { type: 'json' };
import { alphaLookAssets, alphaLooks } from '../../../src/data/alphaLooks';
import { animalInfected } from '../../../src/data/infected';
import { levelConfig } from '../../../src/presentation/levelPresentation';
import { levelPackages } from '../../../src/sim/level/levelRegistry';
import { decodeCivilianBake } from '../../../src/render/assets/civilianBakeData';
import { crowdAlbedoPath } from '../../../src/render/assets/figure';
import { albedoUrl } from '../../../src/render/assets/figureAlbedo';
import { AssetRegistry } from '../../../src/render/assets/registry';
import { CrowdPosePalette } from '../../../src/render/characters/CrowdPosePalette';
import { CrowdMaterials } from '../../../src/render/crowd/CrowdMaterials';
import { type BatchLook, crowdDefinitions } from '../../../src/render/crowd/shared';
import { crowdBakeId } from '../../../src/render/crowdModels';
import { Lighting } from '../../../src/render/Lighting';
import { Materials } from '../../../src/render/Materials';
import { civilianMaterial } from '../../../src/render/npc/CivilianMaterial';

type Test = Node & { op?: string; bNode?: Node & { value?: unknown } };
type Branch = Node & { condNode?: Test & { node?: Test }; elseNode?: Node };
type Channels = Node & { components?: string; nodes?: Node[] };
type Call = Node & { shaderNode?: { jsFunc(builder: unknown): Node }; rawInputs?: unknown[] | null };

/**
 * What the colour of the living skin is made of below a node: the body of a shader function counts, the raw end of a
 * lost limb and the alpha channel (the eye mask) do not.
 */
function* partsOf(node: Node): Iterable<Node> {
  const { condNode, elseNode } = node as Branch;
  const test = condNode?.node ?? condNode;
  if (test?.op === '>=' && test.bNode?.value === 1024) return yield elseNode!;
  const { components, nodes } = node as Channels;
  if (components === 'w' || components === 'a') return;
  if (nodes?.length === 2) return yield nodes[0];
  yield* node.getChildren();
  const { shaderNode, rawInputs } = node as Call;
  if (shaderNode && !rawInputs?.length) yield shaderNode.jsFunc({});
}

// Check the lit base, not just a map in the registry or a sampler used only for glowing eyes.
function samples(root: Node, atlas: DataTexture) {
  const nodes = new Set<Node>([root]);
  for (const node of nodes) {
    if (node instanceof TextureNode && node.value === atlas) return true;
    for (const child of partsOf(node)) nodes.add(child);
  }
  return false;
}

test('living infected keep their lit albedo in every campaign crowd preset', async () => {
  const registry = new AssetRegistry(() => {});
  const shading = new Materials(new Lighting(new Scene()));
  const shaded = vi.spyOn(shading, 'shaded');
  const residents = new Set(
    Object.keys(deliveries)
      .filter(k => k.startsWith('npc.') && k.endsWith(':lod0:infected'))
      .map(k => k.split(':')[0]),
  );
  const presets = levelPackages().map(pkg => levelConfig(pkg).crowd);
  const model = new Group();
  const materials = new CrowdMaterials({ shading, sharedSkinMaterials: new Map() });
  function checkBase(atlas: DataTexture, label: string) {
    const [base, , masks] = shaded.mock.calls[0];
    expect(samples(base, atlas), label).toBe(true);
    expect(masks?.threat, label).toBeUndefined();
    expect(masks?.emissiveOnly, label).toBeUndefined();
    shaded.mockClear();
  }
  const definitions = crowdDefinitions(residents, []);
  const looks = new Set(definitions.map(crowdBakeId));
  for (const key of Object.keys(deliveries)) {
    if (/^(inf|npc)\..+:lod0:infected$/.test(key)) expect(looks, key).toContain(key.split(':')[0]);
  }
  let checkedSharedLayout = false;
  for (const def of definitions) {
    const id = crowdBakeId(def);
    const key = id + ':lod0:infected';
    const path = (deliveries as Record<string, string>)[key];
    const bytes = gunzipSync(readFileSync('public' + path));
    const baked = decodeCivilianBake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    for (const lod of ['lod0', 'lod1', 'lod2'] as const) {
      const file = crowdAlbedoPath(registry, id, lod, lod === 'lod0' && !!baked.geometry.userData.portraitAtlas);
      expect(file, id).toBeTruthy();
      for (const tier of ['low', 'high'] as const) expect(existsSync('public' + albedoUrl(file!, tier)), file).toBe(true);
    }
    const atlas = new DataTexture();
    atlas.name = crowdAlbedoPath(registry, id, 'lod0', !!baked.geometry.userData.portraitAtlas)!;
    baked.texture = atlas;
    const poses = new CrowdPosePalette(baked.clip, 1);
    // Outbreak dressing also assigns these bodies to newly spawned runners.
    if (residents.has(id)) {
      const body = civilianMaterial(shading, baked.doubleSided, poses.texture, { atlas, bindRow: poses.bindRow, sculpted: true });
      checkBase(atlas, id);
      body.release();
    }
    const human = !animalInfected.some(animal => animal.asset === def.asset);
    for (const crowd of presets) {
      const look: BatchLook = {
        crowd,
        def,
        key,
        model,
        atlas,
        human,
        asset: def.asset,
        lod: 'lod0',
        corpseLod: 'lod2',
        capacity: 1,
        role: def.id,
        healthy: false,
        textured: true,
        skinAlbedo: !!atlas.name,
        infectedAtlas: human,
        alpha: alphaLookAssets.includes(id),
        regularAlpha: alphaLooks['inf.alpha'].includes(id) || alphaLooks['inf.mega-alpha'].includes(id),
        enclosureBoss: !!def.enclosureAnimal,
      };
      const spec = materials.batchSurface(look, baked, poses);
      if (spec.materialKey && !checkedSharedLayout) {
        const linear = atlas.clone();
        linear.minFilter = linear.magFilter = LinearFilter;
        const filtered = materials.batchSurface({ ...look, atlas: linear }, { ...baked, texture: linear }, poses);
        expect(filtered.materialKey).not.toBe(spec.materialKey);
        linear.dispose();
        checkedSharedLayout = true;
      }
      const color = materials.surfaceColor(look, spec, baked);
      const material = materials.surfaceMaterial(look, spec, color, materials.surfaceGlow(look, spec, color));
      checkBase(atlas, id);
      material.dispose();
    }
    poses.texture.dispose();
    atlas.dispose();
    baked.geometry.dispose();
  }
  expect(checkedSharedLayout).toBe(true);
  await registry.dispose();
});
