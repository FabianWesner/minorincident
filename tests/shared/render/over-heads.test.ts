import { expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { OverHeads } from '../../../src/render/game/overHeads';

const her = { x: 0, z: 0 };
const crowd = (...at: [number, number][]) => {
  const list = at.map(([x, z], i) => ({ id: i + 2, civilian: {}, health: { current: 100 }, transform: { x, y: 0.72, z } }));
  return { entities: { iterate: () => list }, list } as unknown as Pick<SimWorld, 'entities'> & { list: { transform: { x: number } }[] };
};
const run = (lens: OverHeads, world: Pick<SimWorld, 'entities'>, ticks: number, room = true) => {
  let most = 0;
  for (let i = 0; i < ticks; i++) {
    const was = lens.share;
    lens.update(world, her, 0, 1 / 60, false, () => room);
    most = Math.max(most, Math.abs(lens.share - was));
  }
  return most;
};

test('the lens rises over a group at her back without a jump, and not for one companion', () => {
  const lens = new OverHeads();
  run(lens, crowd([-1.2, 0.3]), 120);
  expect(lens.share).toBe(0);
  expect(run(lens, crowd([-1.2, 0.3], [-1, -0.6], [-1.8, 0]), 150)).toBeLessThan(0.07);
  expect(lens.share).toBe(1);
});

test('it stays up while they shuffle, and sinks when they are gone', () => {
  const lens = new OverHeads(),
    group = crowd([-1.2, 0.3], [-1, -0.6], [-1.8, 0]);
  run(lens, group, 200);
  for (let i = 0; i < 6; i++) {
    run(lens, crowd([-1.2, 0.3]), 20);
    run(lens, group, 20);
  }
  expect(lens.share).toBe(1);
  run(lens, crowd([9, 0]), 400);
  expect(lens.share).toBe(0);
});

test('under a roof it stays where it is', () => {
  const lens = new OverHeads();
  run(lens, crowd([-1.2, 0.3], [-1, -0.6], [-1.8, 0]), 200, false);
  expect(lens.share).toBe(0);
});

test('the boom starts lifting before two approaching heads reach the lens', () => {
  const lens = new OverHeads();
  run(lens, crowd([-3.1, 0.45], [-3.1, -0.45]), 15);
  expect(lens.share).toBeGreaterThan(0.55);
});
