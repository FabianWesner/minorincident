import { afterAll, beforeAll, expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import type { SimWorld } from '../../src/sim/root/SimWorld';

let world: SimWorld;
beforeAll(async () => {
  world = await loadLevel('L2', 1);
  world.update();
}, 120_000);
afterAll(() => world?.dispose());

let attack = 9_000;
const strike = (targetId: number, type: 'melee' | 'bullet' | 'explosive') => {
  const target = world.entities.get(targetId)!,
    origin = { x: target.transform.x, y: 0.7, z: target.transform.z + 1.5 };
  world.requireCombat().damage.apply({
    sourceId: 1,
    targetId,
    attackId: ++attack,
    actionId: 'weapon.fire-axe',
    origin,
    direction: { x: 0, z: -1 },
    base: 500,
    multiplier: 1,
    type,
    knockback: 0,
    stagger: 0,
  });
};
// PO 2026-12-31: "There is a car in front of me but not shown. It was there and then disappeared". Two swings of the axe took the
// whole police car away; of the parked cars only those with their own damage parts were safe.
test('no blow, shot or blast makes a parked vehicle vanish', () => {
  const props = world.systems.props!,
    cars = props.items.filter(p => p.assetId.startsWith('veh.'));
  expect(cars.filter(c => !world.entities.get(c.entityId)!.environmentObject).length, 'cars without damage parts').toBeGreaterThan(3);
  for (const car of cars) for (const type of ['melee', 'bullet', 'explosive'] as const) strike(car.entityId, type);
  world.update();
  expect(cars.filter(c => !c.body.isEnabled()).map(c => c.id)).toEqual([]);
  expect(cars.filter(c => !props.navWalls.has(c.entityId)).map(c => c.id), 'each still stands in the way').toEqual([]);
});

test('a swing next to a parked police car does not pick the car as its target', () => {
  const car = world.systems.props!.items.find(p => p.id === 'D-GROVE/l2-checkpoint-57')!,
    [x, , z] = car.pose.p;
  const hit = world.requireCombat().query.melee(1, { x, z: z + 1.5 }, { x: 0, z: -1 }, 2.4, 160, 9);
  expect(hit.map(e => e.id)).not.toContain(car.entityId);
});

test('furniture with a breaking point still breaks', () => {
  const item = world.systems.props!.items.find(p => p.metadata.breakable && !world.entities.get(p.entityId)!.environmentObject)!;
  expect(item).toBeDefined();
  strike(item.entityId, 'melee');
  strike(item.entityId, 'melee');
  expect(item.body.isEnabled()).toBe(false);
});
