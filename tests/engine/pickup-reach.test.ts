import { expect, it } from 'vitest';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { TrapRescue } from '../../src/sim/steering/TrapRescue';
import { WalkGrid } from '../../src/sim/world/WalkGrid';

function corridor() {
  const nav = new WalkGrid([0, 0], [40, 1]);
  nav.cells.fill(1);
  const world = {
    systems: { districts: { nav, groundHeights: () => new Float32Array(40) } },
    entities: { get: () => ({ health: { current: 1 }, transform: { x: 39.5, z: 0.5 } }) },
  } as unknown as SimWorld;
  return { nav, rescue: new TrapRescue(world, [{ x: 0.5, z: 0.5 }]) };
}

it.each([0, 1])('discards lookahead across a door closed %i ticks before a pickup query', ticks => {
  const { nav, rescue } = corridor();
  rescue.update();
  nav.block(1, { x: 3.5, z: 0.5, halfX: 0.1, halfZ: 0.1 });
  for (let i = 0; i < ticks; i++) rescue.update();
  expect(rescue.reachable(5.5, 0.5)).toBe(false);
  expect(rescue.reachable(1.5, 0.5)).toBe(true);
});

it('starts the rescue timer only after all twenty original slices', () => {
  const { nav, rescue } = corridor();
  nav.cells[20] = 0;
  for (let i = 1; i < 20 + TrapRescue.waitTicks; i++) rescue.update();
  expect(rescue.fading).toBe(false);
  rescue.update();
  expect(rescue.fading).toBe(true);
});
