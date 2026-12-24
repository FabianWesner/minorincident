import { TextureLoader, SRGBColorSpace } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { AssetRegistry } from '../../src/render/assets/registry';
import { decodeCivilianBake, decompressCivilianBake } from '../../src/render/assets/civilianBakeData';
import { fitFigure } from '../../src/render/characters/fitFigure';
import { tiers, type Tier } from './catalog';
import { outfitRigs } from '../../src/render/crowdModels';

const loading = new Map<string, (data: string[]) => void>();
Object.assign(window, { figureData: (id: string, data: string[]) => loading.get(id)?.(data) });
function read(id: string) {
  return new Promise<string[]>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = './' + id + '.js';
    const finish = () => {
      script.remove();
      loading.delete(id);
    };
    script.onerror = () => {
      finish();
      reject(Error('Missing pack ' + id));
    };
    loading.set(id, data => {
      finish();
      resolve(data);
    });
    document.head.append(script);
  });
}
const binary = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export async function loadPack(id: string, tier: Tier) {
  const data = await read(id === 'inf.dog-k9' ? 'inf.dog' : id);
  const i = tiers.indexOf(tier) * 3;
  const texture = await new TextureLoader().loadAsync('data:image/webp;base64,' + data[i + 1]);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, source: binary(data[i]), near: i ? binary(data[0]) : undefined, extras: JSON.parse(atob(data[i + 2])), bank: data[tiers.length * 3] };
}
type Pack = Awaited<ReturnType<typeof loadPack>>;
async function body(id: string, source: ArrayBuffer, pack: Pack) {
  const baked = decodeCivilianBake(await decompressCivilianBake(source));
  if (!id.startsWith('npc.')) {
    const bank = new Uint8Array(await decompressCivilianBake(binary(pack.bank)));
    const m = baked.clip.matrices;
    if (!(m instanceof Float32Array)) throw Error('Expected float matrix palette');
    const indices = new Uint32Array(m.buffer, m.byteOffset, m.length / 16);
    const bytes = new Uint8Array(m.buffer, m.byteOffset, m.byteLength);
    // Expand in reverse so the output never overwrites an unread index.
    for (let i = indices.length - 1; i >= 0; i--) {
      const key = indices[i];
      for (let j = 0; j < 64; j++) bytes[64 * i + j] = bank[j * (bank.length / 64) + key];
    }
  }
  return baked;
}
export async function unpack(id: string, pack: Pack) {
  const baked = await body(id, pack.source, pack);
  // A coarser level takes its poses from the nearest one, as in a build of the game.
  const near = pack.near && fitFigure(await body(id, pack.near, pack), id);
  const model = baked.rig!;
  // As in the game, the rig keeps its donor's id: an outfit has no view traits of its own.
  model.userData.assetId = outfitRigs[id] ?? id;
  Object.assign(model.getObjectByName('root')!.userData, pack.extras);
  model.updateMatrixWorld(true);
  baked.texture = pack.texture;
  return { model, baked, near };
}
export function localRegistry(source: ArrayBuffer) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return new AssetRegistry(
    event => {
      throw Error(JSON.stringify(event));
    },
    {
      load: async () => {
        const parsed = await loader.parseAsync(source, '');
        parsed.scene.traverse(node => {
          const index = parsed.parser.associations.get(node)?.nodes;
          if (index !== undefined) node.name = parsed.parser.json.nodes[index].name ?? node.name;
        });
        return parsed.scene;
      },
    },
  );
}
