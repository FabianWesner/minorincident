/** R12-m1 / g-shader-warm: the L6 service-gate leaf is prepared once per load, and every gate model (prewarmed LODs, LOD swaps,
 * checkpoint restores) shares one frozen copy per source material, so no swap builds the leaf graphs again during play. */
import { describe, expect, test } from 'vitest';
import { BoxGeometry, Mesh } from 'three/webgpu';
import { PaletteMaterial } from '../../src/render/PaletteMaterial';
import { releaseGateLeaf, serviceGateObjects } from '../../src/levels/L6/views/serviceGateLeaf';
import type { AssetRegistry } from '../../src/render/assets/registry';
import type { EntitySnapshot } from '../../src/sim/world/types';

/** A palette material that counts the frozen copies prepare() creates and their disposal. */
function paletteSource() {
  const counts = { frozen: 0, disposed: 0 };
  const source = Object.create(PaletteMaterial.prototype) as PaletteMaterial;
  Object.defineProperty(source, 'name', { value: 'pal_wall' });
  Object.assign(source, {
    frozenCopy: () => {
      counts.frozen++;
      const copy = Object.create(PaletteMaterial.prototype) as PaletteMaterial & {
        seeThrough(keep?: boolean): PaletteMaterial;
        dispose(): void;
      };
      copy.seeThrough = () => copy;
      copy.dispose = () => counts.disposed++;
      return copy;
    },
  });
  return { source, counts };
}

describe('L6 service gate leaf diagnostics', () => {
  test('one prepare per load; every model of a source material shares one frozen copy', async () => {
    const { source, counts } = paletteSource();
    const object = new Mesh(new BoxGeometry(1, 1, 1), source);
    const registry = { loadAsset: async () => object } as unknown as AssetRegistry;
    const gate = serviceGateObjects.forArchetype('l6.service-gate')!;
    expect(serviceGateObjects.forArchetype('prop.other')).toBeUndefined();
    // create() loads only: InteractionView calls prepare() itself after the load.
    await gate.create({} as EntitySnapshot, 'lod0', registry);
    expect(counts.frozen).toBe(0);
    gate.prepare?.(object);
    expect(counts.frozen).toBe(1);
    const copy = object.material;
    expect(copy).not.toBe(source);
    // A LOD swap / restore loads another model of the same source material: it reuses the warmed copy.
    const swapped = new Mesh(new BoxGeometry(1, 1, 1), source);
    gate.prepare?.(swapped);
    expect(counts.frozen).toBe(1);
    expect(swapped.material).toBe(copy);
    // Releasing a prewarmed model only detaches it; the shared copy stays for the models drawn during play.
    releaseGateLeaf(object);
    expect(counts.disposed).toBe(0);
  });
});
