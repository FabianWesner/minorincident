import { expect, test } from 'vitest';
import type { LevelViewHost } from '../../../src/render/levelView';
import { ShallowWater } from '../../../src/render/vfx/ShallowWater';
import { InstancedMesh } from 'three/webgpu';
import { crossings, waterHeight } from '../../../src/levels/L8/shallows';

test('the open channel is wet and each bridge deck stays dry', () => {
  const knee = waterHeight(0, -32);
  expect(knee).toBeGreaterThan(0.33);
  expect(knee).toBeLessThan(0.45);
  expect(waterHeight(13, -32)).toBe(0);
  for (const [x, z, yaw] of crossings) {
    expect(waterHeight(x, z)).toBe(0);
    expect(waterHeight(x + (yaw ? 5 : 0), z + (yaw ? 0 : 5))).toBeGreaterThan(0);
  }
});

test.each([false, true])('wading effects pool a crowd and forget wakes on restore, low=%s', low => {
  const actors = Array.from({ length: 40 }, (_, id) => ({
    id: id + 1,
    civilian: {},
    health: { current: 1 },
    transform: { x: 0, y: 0.7, z: -32 },
  }));
  const world = { tick: 0, entities: { restoreEpoch: 1, iterate: () => actors } };
  const host = { world, lighting: () => undefined } as unknown as LevelViewHost;
  const water = new ShallowWater(host, waterHeight, low, [-4, -36, 4, -28]);
  const pools = water.object.children.filter(o => o instanceof InstancedMesh);
  water.update(0);
  world.tick = 10;
  for (const a of actors) a.transform.x += 0.51;
  water.update(0);
  expect(pools.map(p => p.count)).toEqual(low ? [40] : [40, 200]);
  world.tick += 61;
  water.update(0);
  expect(pools.every(p => !p.count)).toBe(true);
  for (const a of actors) a.transform.x += 0.51;
  water.update(0);
  expect(pools[0].count).toBe(40);
  world.entities.restoreEpoch++;
  water.update(0);
  expect(pools.every(p => !p.count)).toBe(true);
  water.dispose();
  for (const p of pools) p.geometry.dispose();
});

test('a wader keeps an unfinished step when another actor in the same pool slot dries', () => {
  const actors = [1, 257].map(id => ({
    id,
    civilian: {},
    health: { current: 1 },
    transform: { x: 0, y: 0.7, z: -32 },
  }));
  const world = { tick: 0, entities: { restoreEpoch: 1, iterate: () => actors } };
  const host = { world, lighting: () => undefined } as unknown as LevelViewHost;
  const water = new ShallowWater(host, waterHeight, true, [-4, -36, 4, -28]);
  water.update(0);
  actors[0].transform.z = 0;
  for (world.tick = 10; world.tick <= 190; world.tick += 10) {
    actors[1].transform.x += 0.027;
    water.update(0);
  }
  expect((water.object.children[0] as InstancedMesh).count).toBe(1);
  water.dispose();
  (water.object.children[0] as InstancedMesh).geometry.dispose();
});

test('only the courier stepping into the water disables her crowd depth offset', () => {
  const actors = [1, 2].map(id => ({
    id, civilian: {}, health: { current: 1 }, transform: { x: 0, y: 0.7, z: -32 },
  }));
  const world = { tick: 0, entities: { restoreEpoch: 1, iterate: () => actors } };
  const lighting = { courierWading: false };
  const host = { world, lighting: () => lighting } as unknown as LevelViewHost;
  const water = new ShallowWater(host, waterHeight, true, [-4, -36, 4, -28]);
  water.update(0);
  expect(lighting.courierWading).toBe(true);
  actors[0].transform.y = 1.4;
  water.update(0);
  expect(lighting.courierWading).toBe(false);
  actors[0].transform.y = 0.7;
  water.update(0);
  expect(lighting.courierWading).toBe(true);
  water.dispose();
  expect(lighting.courierWading).toBe(false);
});
