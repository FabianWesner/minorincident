import { Mesh, type Object3D } from 'three/webgpu';
import type { AssetQuality } from '../../../assets/types';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { AssetRegistry } from '../../../render/assets/registry';
import { PaletteMaterial } from '../../../render/PaletteMaterial';
import type { InteractionObjectFactory, InteractionObjectView, MaterialCopies } from '../../../render/levelView';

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
    if (!leaf) return;
    const b = entity.barricade;
    leaf.rotation.y = b?.intact ? 0 : -Math.PI / 2;
    // PO 12-16 telegraph: a shut gate jolts on every blow and buckles as it loses HP.
    const data = object.userData as { hitTick?: number; jolt?: number };
    if (b?.intact && b.hitTick !== data.hitTick) {
      data.jolt = data.hitTick === undefined ? 0 : 8;
      data.hitTick = b.hitTick;
    }
    const jolt = b?.intact && data.jolt ? data.jolt-- : 0;
    const damage = b?.intact && entity.health.max > 0 ? 1 - entity.health.current / entity.health.max : 0;
    leaf.rotation.z = b?.intact ? -damage * 0.1 + Math.sin(jolt * 1.7) * 0.012 * jolt : 0;
  },
};

export const serviceGateObjects: InteractionObjectFactory = {
  forArchetype: archetype => archetype === 'l6.service-gate' ? gateLeaf : undefined,
  async prewarm(registry, low, parent, copies) {
    const lods: AssetQuality[] = low ? ['lod1', 'lod2'] : ['lod0', 'lod1', 'lod2'];
    const models = await Promise.all(lods.map(lod => registry.loadAsset(assetId, lod)));
    for (const model of models) {
      prepare(model, copies);
      model.visible = false;
      parent.add(model);
    }
    return () => models.forEach(releaseGateLeaf);
  },
};

/** Frozen, solid (no see-through) copies of the gate materials. They come from InteractionView's shared copies: the
 * prewarmed LODs, each LOD swap and each checkpoint restore draw the same instances, so no swap builds the graphs again
 * during play (fresh copies per model rebuilt all four leaf materials on every LOD change, 60 builds in one L6 run).
 * The view disposes them with itself. */
function prepare(object: Object3D, copies: MaterialCopies): void {
  object.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const swap = (material: import('three').Material) =>
      material instanceof PaletteMaterial ? copies(material, 'gate-leaf', source => source.frozenCopy().seeThrough(false)) : material;
    node.material = Array.isArray(node.material) ? node.material.map(swap) : swap(node.material);
  });
}

/** Removes one prewarmed gate model; its material copies belong to the view's shared copies. */
export function releaseGateLeaf(object: Object3D): void {
  object.removeFromParent();
}
