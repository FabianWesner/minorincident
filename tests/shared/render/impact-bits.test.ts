import { expect, test, vi } from 'vitest';
import { Matrix4, BoxGeometry, Group, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import { bitLimit, ImpactBits } from '../../../src/render/district/ImpactBits';
import { SceneryView } from '../../../src/render/district/SceneryView';
import { SceneryHits } from '../../../src/sim/combat/SceneryHits';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import { stateHash } from '../../../src/sim/world/stateHash';
import type { SimWorld as SimWorldType } from '../../../src/sim/root/SimWorld';

const left = new Matrix4();

test('loose impact bits stay a bounded ring buffer, seat on the ground and reset for a checkpoint', () => {
  const pool = new ImpactBits();
  pool.add(0, 0, bitLimit + 30, 1.2, ['#9d5337', '#d9c6a5'], () => 0.5);
  expect(pool.mesh.count).toBe(bitLimit);
  expect(pool.total).toBe(bitLimit);
  // Every drawn clod sits at the sampled ground height, never floating far above or below it.
  const matrix = pool.mesh.instanceMatrix.array;
  for (let i = 0; i < pool.mesh.count; i++) {
    const y = matrix[i * 16 + 13];
    expect(y).toBeGreaterThan(0.5);
    expect(y).toBeLessThan(0.55);
  }
  pool.reset();
  expect(pool.total).toBe(0);
  // The one instance left keeps the shader ready and has no size.
  expect(pool.mesh.count).toBe(1);
  pool.mesh.getMatrixAt(0, left);
  expect(left.getMaxScaleOnAxis()).toBe(0);
  const dispose = vi.spyOn(pool.mesh, 'dispose');
  pool.dispose();
  expect(dispose).toHaveBeenCalledOnce();
});

test('bullets, heavy blows and blasts drop loose chips that a checkpoint clears; no added wall discs', () => {
  const geometry = new BoxGeometry(6, 4, 0.1),
    material = new MeshBasicNodeMaterial(),
    scene = new Group(),
    wall = new Mesh(geometry, material);
  wall.userData.scenery = 'bld.mainstreet-brick';
  scene.add(wall);
  scene.updateMatrixWorld();
  const scenery = new SceneryHits(),
    world = { entities: { restoreEpoch: 0 }, tick: 1, systems: { combat: { scenery } } } as unknown as SimWorldType,
    view = new SceneryView(),
    eye = new Vector3(0, 0, 2);
  view.ground = () => 0;
  scenery.ray('weapon.pistol', eye, { x: 0, z: -1 }, 4);
  view.update(scene, world, eye, null);
  expect(view.bits.total).toBeGreaterThanOrEqual(0);
  for (let i = 0; i < 4; i++) scenery.ray('weapon.pistol', eye, { x: 0, z: -1 }, 4);
  scenery.ray('weapon.fire-axe', eye, { x: 0.4, z: -1 }, 4);
  (world as { tick: number }).tick = 2;
  view.update(scene, world, eye, null);
  const afterHits = view.bits.total;
  expect(afterHits).toBeGreaterThan(0);
  expect(view.children.some(c => c.name.includes('dent'))).toBe(false);
  scenery.explosion('weapon.rocket-launcher', { x: 0, z: 0 }, 1, 5, 180);
  (world as { tick: number }).tick = 3;
  view.update(scene, world, eye, null);
  expect(view.bits.total).toBeGreaterThan(afterHits);
  (world.entities as { restoreEpoch: number }).restoreEpoch = 1;
  (world as { tick: number }).tick = 4;
  view.update(scene, world, eye, null);
  expect(view.bits.total).toBe(0);
  // The one instance left keeps the shader ready and has no size.
  expect(view.bits.mesh.count).toBe(1);
  view.bits.mesh.getMatrixAt(0, left);
  expect(left.getMaxScaleOnAxis()).toBe(0);
  view.dispose();
  geometry.dispose();
  material.dispose();
});

test('presentation chip updates leave the simulation state hash unchanged', async () => {
  async function replay(withView: boolean) {
    const world = new SimWorld();
    await world.init();
    world.loadScenario('survivor', 42);
    const view = new SceneryView(),
      scene = new Group(),
      eye = new Vector3(0, 0, 2);
    view.ground = () => 0;
    const hashes: string[] = [];
    try {
      for (let tick = 0; tick < 60; tick++) {
        world.update();
        if (withView) {
          view.update(scene, world, eye, null);
          view.bits.add(0, 0, 2, 0.3, ['#d9c6a5'], () => 0);
        }
        if (tick % 10 === 0) hashes.push(stateHash(world.getState()));
      }
      expect((view.bits.total > 0) === withView).toBe(true);
      return hashes;
    } finally {
      view.dispose();
      world.dispose();
    }
  }
  expect(await replay(true)).toEqual(await replay(false));
});
