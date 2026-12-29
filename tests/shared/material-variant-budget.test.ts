import { expect, test } from 'vitest';
import { nightFillVariant } from '../../src/render/crowd/materialVariantBudget';

test('night-fill material grouping respects its variant budget', () => {
  const fills = ['plain', 'heavy', 'armored'] as const;
  expect(fills.map(fill => nightFillVariant(fill, 1))).toEqual([0, 0, 0]);
  expect(fills.map(fill => nightFillVariant(fill, 2))).toEqual([0, 1, 1]);
  expect(fills.map(fill => nightFillVariant(fill, 3))).toEqual([0, 1, 2]);
});
