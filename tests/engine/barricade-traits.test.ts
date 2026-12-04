import { expect, test } from 'vitest';
import { barricadeTraitsOf } from '../../src/data/barricades';

test('barricade package overrides retain ordinary trait defaults', () => {
  expect(barricadeTraitsOf('l4.wire-wall')).toMatchObject({
    braceHeightFactor: 0.8,
    attackCooldownTicks: 0,
    render: { asset: 'prop.barricade', skip: true },
  });
  expect(barricadeTraitsOf('l6.service-gate')).toMatchObject({
    braceHeightFactor: 0.25,
    attackCooldownTicks: 60,
    render: { asset: 'prop.barricade', skip: false },
  });
});

test('unknown barricade archetypes fail loudly', () => {
  expect(() => barricadeTraitsOf('l6.unknown-barrier')).toThrow('Unknown barricade archetype: l6.unknown-barrier');
});
