/** Moving clearance follows live poses and exempts only occupants with an admitted supporting hull. */
import { expect, test } from 'vitest';
import { ClearanceVolumes, clearanceFootprint } from '../../src/sim/world/ClearanceVolumes';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

const entity = (id: number, x = 0, z = 0): EntitySnapshot =>
  ({ id, archetype: 'human', transform: { x, y: 0.7, z, yaw: 0 }, health: { current: 100, max: 100 } }) as EntitySnapshot;

test('expanded hull queries track motion, yaw and visibility and ignore supported passengers', () => {
  const hull = entity(10),
    body = entity(20),
    entities = new Map([[hull.id, hull]]),
    clearance = new ClearanceVolumes({ entities } as unknown as SimWorld),
    at = { x: 2, y: 0.7, z: 0 };
  clearance.hulls.set(10, { length: 4, width: 1, marginM: 0.3 });
  expect(clearance.clear(at, 0.35, body)).toBe(false);
  hull.transform.x = 10;
  expect(clearance.clear(at, 0.35, body)).toBe(true);
  hull.transform.x = 0;
  hull.transform.yaw = Math.PI / 2;
  expect(clearance.clear(at, 0.35, body)).toBe(true);
  hull.transform.yaw = 0;
  body.hidden = true;
  clearance.passengers.set(body.id, hull.id);
  expect(clearance.clear(at, 0.35, body)).toBe(true);
  body.pendingAdmission = { ...body.transform, writer: 'test' };
  expect(clearance.clear(at, 0.35, body)).toBe(false);
  delete body.pendingAdmission;
  body.hidden = false;
  expect(clearance.clear(at, 0.35, body)).toBe(false);
  hull.hidden = true;
  expect(clearance.clear(at, 0.35, body)).toBe(true);
  clearance.reset();
  expect(clearance.passengers.size + clearance.hulls.size + clearance.actorRadii.size).toBe(0);
});

test('numeric body envelopes include seated offsets while preserving explicit actor radii', () => {
  const body = entity(20),
    dimensions = { humanoidM: 0.9, quadrupedM: 0.95, seatOffsetMaxM: 1.2 };
  body.civilian = {
    state: 'calm',
    activityUntil: 100,
    schedule: [{ seat: { x: 0.6, z: 0.8 } }],
  } as EntitySnapshot['civilian'];
  expect(clearanceFootprint(body, dimensions)).toBe(1.9);
  expect(clearanceFootprint(body, dimensions, 0.4)).toBe(0.4);
  body.civilian!.pet = 'dog';
  expect(clearanceFootprint(body, dimensions)).toBe(1.95);
  body.civilian!.state = 'flee';
  expect(clearanceFootprint(body, dimensions)).toBe(0.95);
});
