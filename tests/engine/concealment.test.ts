/** Cover data controls the same point and crossing-ray queries, including translated districts and model selection. */
import { expect, test } from 'vitest';
import { concealedAt, coverBlocksSight } from '../../src/sim/targeting/concealment';
import { levelRules } from '../../src/sim/level/levelRules';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { DistrictLayout } from '../../src/content/districts/types';

const layout = {
  placements: [
    { assetId: 'crop', visualAabb: { min: [0, 0, 0], max: [4, 3, 4] } },
    { assetId: 'crate', visualAabb: { min: [8, 0, 0], max: [12, 3, 4] } },
  ],
} as DistrictLayout;
const world = (models: string[], minX = 0, maxX = Infinity) =>
  ({
    rules: levelRules({ perception: { concealingAreas: [{ district: 'field', models, minX, maxX }] } }),
    systems: { districts: { districts: [{ id: 'field', origin: [100, 50], layout }] } },
  }) as unknown as SimWorld;

test('cover uses authored models, local placement bounds and the inclusive authored strip', () => {
  const w = world(['crop'], 101, 103);
  expect(concealedAt(w, 101, 50)).toBe(true);
  expect(concealedAt(w, 103, 54)).toBe(true);
  expect(concealedAt(w, 100, 52)).toBe(false);
  expect(concealedAt(w, 104, 52)).toBe(false);
  expect(concealedAt(w, 102, 54.01)).toBe(false);
  expect(concealedAt(w, 110, 52)).toBe(false);
});

test('crossing cover blocks a longer ray with both ends outside, while close awareness stays clear', () => {
  const w = world(['crop']);
  expect(coverBlocksSight(w, [98, 52], [106, 52])).toBe(true);
  expect(coverBlocksSight(w, [98, 56], [106, 56])).toBe(false);
  expect(coverBlocksSight(w, [101, 52], [104, 52])).toBe(false);
  expect(coverBlocksSight(world([]), [98, 52], [106, 52])).toBe(false);
  expect(concealedAt(world(['crate']), 110, 52)).toBe(true);
  expect(concealedAt(w, 110, 52)).toBe(false);
});
