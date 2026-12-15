import { Mesh, type Object3D } from 'three/webgpu';
import type { AssetQuality } from '../../../assets/types';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { AssetRegistry } from '../../../render/assets/registry';
import { PaletteMaterial } from '../../../render/PaletteMaterial';
import type { InteractionObjectFactory, InteractionObjectView } from '../../../render/levelView';

const assetId = 'prop.service-gate';

const gateLeaf: InteractionObjectView = {
  assetId,
  async create(_entity: EntitySnapshot, lod: AssetQuality, registry: AssetRegistry) {
    // InteractionView calls prepare() once after the load; preparing here too leaked the first frozen copies.
    return registry.loadAsset(assetId, lod);
  },
  prepare,
  pose(entity, object) {
    object.position.set(entity.transform.x, entity.transform.y, entity.transform.z);
    object.rotation.y = entity.transform.yaw;
    const leaf = object.getObjectByName('gate');
    if (leaf) leaf.rotation.y = entity.barricade?.intact ? 0 : -Math.PI / 2;
  },
};

export const serviceGateObjects: InteractionObjectFactory = {
  forArchetype: archetype => archetype === 'l6.service-gate' ? gateLeaf : undefined,
  async prewarm(registry, low, parent) {
    const lods: AssetQuality[] = low ? ['lod1', 'lod2'] : ['lod0', 'lod1', 'lod2'];
    const models = await Promise.all(lods.map(lod => registry.loadAsset(assetId, lod)));
    for (const model of models) {
      prepare(model);
      model.visible = false;
      parent.add(model);
    }
    return () => models.forEach(releaseGateLeaf);
  },
};

/** Frozen copies shared by every gate model of a source material: the prewarmed LODs, each LOD swap and each checkpoint
 * restore draw the same material instances, so no swap builds the graphs again during play (it rebuilt all four leaf
 * materials synchronously on every LOD change before, 60 builds in one L6 run). Kept as long as the source material. */
const sharedCopies = new WeakMap<PaletteMaterial, PaletteMaterial>();
function prepare(object: Object3D): void {
  object.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const swap = (material: import('three').Material) => {
      if (!(material instanceof PaletteMaterial)) return material;
      let copy = sharedCopies.get(material);
      if (!copy) sharedCopies.set(material, (copy = material.frozenCopy().seeThrough(false)));
      return copy;
    };
    node.material = Array.isArray(node.material) ? node.material.map(swap) : swap(node.material);
  });
}

/** Removes one prewarmed gate model; its shared material copies stay for the models drawn during play. */
export function releaseGateLeaf(object: Object3D): void {
  object.removeFromParent();
}
