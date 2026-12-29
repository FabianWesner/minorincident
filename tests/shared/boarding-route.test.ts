import { expect, test } from 'vitest';
import { carTransitionPose, type BoardingRoute } from '../../src/render/characters/carTransition';
import type { SimWorld } from '../../src/sim/root/SimWorld';

test('boarding approaches follow their timed points before the normal entry', () => {
  const player = { health: { current: 1 }, survivor: {}, transform: { x: 0, y: 0.7, z: 0 } };
  const car = { entity: { transform: { x: 10, z: 20, yaw: 0 }, vehicle: { speed: 0 } },
    physics: { def: { width: 2, stepHeight: 1, doorX: 0 } } };
  const transition = { kind: 'enter', tick: 0, carId: 3, side: 1, from: { x: 0, z: 0 } };
  const world = { tick: 10, entities: { get: () => player }, systems: { vehicles: { transition, cars: new Map([[3, car]]) } } } as unknown as SimWorld;
  const route: BoardingRoute = [{ x: 7.2, z: 18.3, yaw: Math.PI / 2, ticks: 20 },
    { x: 7.2, z: 21.7, yaw: Math.PI / 2, ticks: 40 }];
  const halfway = carTransitionPose(world, 1, route)!;
  expect(halfway.x).toBeCloseTo(3.6); expect(halfway.z).toBeCloseTo(9.15); expect(halfway.pose.animation).toBe('walk');
  world.tick = 40;
  expect(carTransitionPose(world, 1, route)?.z).toBeCloseTo(20);
  expect(carTransitionPose(world, 1, route)?.pose.velocity.x).toBe(0);
  expect(carTransitionPose(world, 1, route)?.pose.velocity.z).toBeCloseTo(3.4 * 1.5 * 60 / 40);
  world.tick = 60;
  const entry = carTransitionPose(world, 1, route)!;
  expect(entry.x).toBeCloseTo(7.2); expect(entry.z).toBeCloseTo(21.7); expect(entry.pose.animation).toBe('enter-car');
  expect(entry.pose.animationTick).toBe(60);
  expect(carTransitionPose(world, 1, [])).toBeNull();
  world.tick = 72;
  expect(carTransitionPose(world, 1, route)?.z).toBeCloseTo(21.7);
  transition.kind = 'exit';
  world.tick = 48;
  const landing = carTransitionPose(world, 1)!;
  expect(landing.y).toBeCloseTo(0);
  expect(landing.crouch).toBeGreaterThan(0);
});
