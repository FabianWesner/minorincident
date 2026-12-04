import { fract, normalWorld, positionWorld, vec2 } from 'three/tsl';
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

function prepare(object: Object3D): void {
  const copies = new Set<PaletteMaterial>();
  object.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const swap = (material: import('three').Material) => {
      if (!(material instanceof PaletteMaterial)) return material;
      const copy = material.frozenCopy().seeThrough(false);
      if (material.name === 'pal_picketWhite') {
        // The infill is a steel grid; the frame and fittings remain solid.
        const along = positionWorld.xz.dot(vec2(normalWorld.z.negate(), normalWorld.x));
        copy.maskNode = fract(along.mul(5))
          .lessThan(0.2)
          .or(fract(positionWorld.y.mul(5)).lessThan(0.2))
          .or(normalWorld.y.abs().greaterThan(0.7));
      }
      copies.add(copy);
      return copy;
    };
    node.material = Array.isArray(node.material) ? node.material.map(swap) : swap(node.material);
  });
  object.userData.occluders = [...copies];
}

/** Frees the frozen material copies prepare() installed on one loaded model. */
export function releaseGateLeaf(object: Object3D): void {
  for (const material of (object.userData.occluders as PaletteMaterial[] | undefined) ?? []) material.dispose();
  object.userData.occluders = undefined;
  object.removeFromParent();
}
