import { readFileSync, existsSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Mesh, Texture, Triangle, Vector3 } from 'three/webgpu';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { SceneryView } from '../../src/render/district/SceneryView';
import { SceneryHits } from '../../src/sim/combat/SceneryHits';
import type { SimWorld } from '../../src/sim/root/SimWorld';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(() => ({ name: 'geometry-only', loadTexture: () => Promise.resolve(new Texture()) }) as never);
export const weapons = ['handgun', 'shotgun', 'fire-axe', 'bat', 'rocket-launcher'];
const cache = new Map<string, boolean[]>();
/** One isolated close, normal-incidence hit on the largest triangle of each shipped prototype.
 * This measures visible-surface support, independently of street access, aim and occlusion by neighbours. */
export async function probe(id: string): Promise<boolean[]> {
  const memo = cache.get(id);
  if (memo) return memo;
  const asset = manifest.find(a => a.id === id);
  const file = asset?.lods?.lod1 ?? asset?.glb;
  if (!file || !existsSync(file)) {
    console.warn('Missing', id);
    return weapons.map(() => false);
  }
  const { scene } = await loader.parseAsync(Uint8Array.from(readFileSync(file)).buffer, '');
  scene.updateMatrixWorld();
  const triangle = new Triangle(),
    centre = new Vector3(),
    normal = new Vector3();
  let area = 0;
  scene.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh)) return;
    mesh.userData.scenery = id;
    const pos = mesh.geometry.getAttribute('position'),
      index = mesh.geometry.index;
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      triangle.setFromAttributeAndIndices(pos, index?.getX(i) ?? i, index?.getX(i + 1) ?? i + 1, index?.getX(i + 2) ?? i + 2);
      if (triangle.getArea() <= area) continue;
      area = triangle.getArea();
      triangle.getMidpoint(centre).applyMatrix4(mesh.matrixWorld);
      triangle.getNormal(normal).transformDirection(mesh.matrixWorld);
    }
  });
  const origin = centre.clone().addScaledVector(normal, 0.45);
  const direction = normal.negate();
  const scenery = new SceneryHits(),
    view = new SceneryView();
  const world = { entities: { restoreEpoch: 0 }, systems: { combat: { scenery } } } as unknown as SimWorld;
  const result = weapons.map(name => {
    view.reset();
    scenery.ray('weapon.' + name, origin, direction, 0.8, name === 'rocket-launcher' ? 5 : 0);
    view.update(scene, world, origin, null);
    return view.stamps.length > 0;
  });
  view.dispose();
  if (!result.every(Boolean)) console.warn(id, result);
  cache.set(id, result);
  return result;
}
