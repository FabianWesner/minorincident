import { expect, test, vi } from 'vitest';
import type { AftermathLayout } from '../../src/sim/district/layoutGeometryStrategy';
import { levelIds } from '../../src/sim/level/level';
import { declaredSupplier, registerLevels } from '../../src/sim/level/levelRegistry';
import { prepareLevelLayouts } from '../../src/sim/level/prepareLevelLayouts';

test('supplier resolution rejects zero and multiple suppliers and delivers only to declared readers', () => {
  const prepare = vi.fn(layouts => layouts);
  const prepareWithAftermath = vi.fn(layouts => layouts);
  const supplier = { prepare: layouts => layouts, retires: () => false, shellAssets: [] } satisfies AftermathLayout;
  const install = (count: number) => registerLevels(Object.fromEntries(levelIds.map(id => [id, {
    id,
    hooks: { layout: { geometry: { prepare, ...(id === 'L7' ? { prepareWithAftermath } : {}) } } },
    ...((count === 1 ? id === 'L5' : count > 1 && (id === 'L1' || id === 'L2')) ? { aftermathLayout: supplier } : {}),
  }])) as unknown as Parameters<typeof registerLevels>[0]);
  install(0);
  expect(declaredSupplier('aftermathLayout', 'L5')).toBeUndefined();
  expect(() => declaredSupplier('aftermathLayout', 'L7')).toThrow('found 0');
  install(2);
  expect(declaredSupplier('aftermathLayout', 'L5')).toBeUndefined();
  expect(() => declaredSupplier('aftermathLayout', 'L7')).toThrow('found 2');
  install(1);
  prepareLevelLayouts('L7', []);
  expect(prepareWithAftermath).toHaveBeenLastCalledWith([], { carry: null, aftermathLayout: supplier });
  prepareLevelLayouts('L5', []);
  expect(prepare).toHaveBeenLastCalledWith([], { carry: null });
  registerLevels(Object.fromEntries(levelIds.map(id => [id, {
    id,
    ...(id === 'L5' ? { aftermathLayout: supplier } : {}),
    ...(id === 'L6' ? { hooks: { layout: { geometry: { prepareWithAftermath } } } } : {}),
  }])) as unknown as Parameters<typeof registerLevels>[0]);
  expect(() => prepareLevelLayouts('L6', [])).toThrow('Missing declared aftermathLayout reader for L6');
});
