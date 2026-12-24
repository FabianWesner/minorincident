import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { infectedSurface } from '../../src/render/assets/figure';
import { crowdBakeVariants, crowdSkinName } from '../../src/render/crowdModels';
import { bindNeighbor } from '../../src/render/npc/paintedCivilian';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { DataTexture, type Group } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { AssetDef } from '../../src/assets/types';
import { encodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { bakeInfected } from '../../src/render/characters/bakeInfected';
import { alphaCrowdClips, infectedClips } from '../../src/render/characters/crowdClipNames';
import { settleFalls } from './drawn-contact';
import { settleKnuckles } from './knuckle-walker';
import { healthyMonkey, monkey } from './monkey-motion';
import { assetViewTraits } from '../../src/assets/viewTraits';
import { alphaLooks } from '../../src/data/alphaLooks';
import { prepareCivilianGeometry, prepareCivilianRig, restoreStanding } from '../../src/render/npc/prepareCivilianGeometry';
import { AssetRegistry } from '../../src/render/assets/registry';
import { deinterleaveGeometry } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeCrowdVertices } from '../../src/render/characters/mergeCrowdVertices';

/** Offline form of the production preparations; textures remain owned by AssetRegistry. */
export async function skinCrowdBakes(
  def: AssetDef,
  lods: readonly ('lod0' | 'lod1' | 'lod2')[] = ['lod0', 'lod1', 'lod2'],
  inspect?: (lod: string, baked: ReturnType<typeof bakeInfected>) => void,
  only?: string,
): Promise<Record<string, string>> {
  const files: Record<string, string> = {},
    directory = 'public/assets/civilians';
  mkdirSync(directory, { recursive: true });
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({
    name: 'KHR_texture_basisu',
    loadTexture: async () => new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1),
  }));
  const registry = new AssetRegistry(
    event => {
      throw Error(JSON.stringify(event));
    },
    {
      manifest: [def, ...(manifest as AssetDef[]).filter(row => row.vertexSkin)],
      load: async url => {
        const data = readFileSync(`public${url}`),
          parsed = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
        parsed.scene.animations = parsed.animations;
        parsed.scene.traverse(node => {
          const index = parsed.parser.associations.get(node)?.nodes;
          if (index !== undefined) node.name = parsed.parser.json.nodes[index].name ?? node.name;
        });
        return parsed.scene;
      },
    },
  );
  try {
    for (const id of crowdBakeVariants(def.id, registry).filter(id => !only || id === only))
      for (const lod of lods)
        for (const civilian of def.id.startsWith('npc.') ? [false, true] : [false]) {
          const surface = civilian ? await registry.loadSkin(crowdSkinName(id), lod) : await infectedSurface(registry, id, lod);
          // The tiers of an authored resident share one skeleton. The old distant bodies are fitted to other heights,
          // which would put the joints, and the face drawn from the head joint, centimetres beside the drawn body.
          const root = (await registry.loadAsset(def.id, surface && def.id.startsWith('npc.') ? 'lod0' : lod)) as Group;
          if (civilian) prepareCivilianRig(root, def.id);
          else if (def.id.startsWith('npc.')) restoreStanding(root);
          const baked = civilian
            ? await prepareCivilianGeometry(root, def.id)
            : bakeInfected(
                root,
                def.animatedNodes,
                def.id === 'inf.crawler',
                alphaLooks['inf.alpha'].includes(def.id) ? alphaCrowdClips : undefined,
                undefined,
                true,
                true,
                surface,
              );
          if (civilian && surface) bindNeighbor(baked, surface, id);
          if (!civilian) {
            deinterleaveGeometry(baked.geometry);
            const merged = mergeCrowdVertices(baked.geometry);
            baked.geometry.dispose();
            baked.geometry = merged;
            const names = alphaLooks['inf.alpha'].includes(def.id) ? alphaCrowdClips : infectedClips;
            if (def.id === 'inf.gorilla' || def.id === 'amb.gorilla') settleKnuckles(baked.clip, merged, names);
            // The monkeys walk on the same rig at a little over half its size. The healthy one keeps its grooming and climbing.
            if (def.id === 'inf.monkey') settleKnuckles(baked.clip, merged, names, monkey);
            if (def.id === 'amb.monkey')
              settleKnuckles(
                baked.clip,
                merged,
                names.map(name => (/^(swing|windup)$/.test(name) ? 'npc-' + name : name)),
                healthyMonkey,
              );
            settleFalls(baked.clip, merged, names, assetViewTraits[def.id]?.heavyBelly);
            inspect?.(lod, baked as ReturnType<typeof bakeInfected>);
          }
          const bytes = gzipSync(encodeCivilianBake({ ...baked, rig: root }), { level: 9 });
          const filename = `${id}.${lod}${civilian ? '' : '.infected'}.${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.bin.gz`;
          writeFileSync(`${directory}/${filename}`, bytes);
          files[`${id}:${lod}${civilian ? '' : ':infected'}`] = `/assets/civilians/${filename}`;
          baked.geometry.dispose();
        }
  } finally {
    await registry.dispose();
  }
  return files;
}
