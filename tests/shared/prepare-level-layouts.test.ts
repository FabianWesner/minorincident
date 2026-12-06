import { expect, test, vi } from 'vitest';
import type { AftermathLayout } from '../../src/sim/district/layoutGeometryStrategy';
import { levelIds, type LevelPackage } from '../../src/sim/level/level';
import { declaredSupplier, registerLevels } from '../../src/sim/level/levelRegistry';
import { prepareLevelLayouts } from '../../src/sim/level/prepareLevelLayouts';

test('supplier resolution rejects zero and multiple suppliers and delivers only to declared readers', () => {
  const prepare = vi.fn(layouts => layouts);
  const supplier = { prepare: layouts => layouts, retires: () => false, shellAssets: [] } satisfies AftermathLayout;
  const install = (count: number) => registerLevels(Object.fromEntries(levelIds.map((id, index) => [id, {
    id,
    hooks: { layout: { geometry: { prepare } } },
    ...((count === 1 ? id === 'L5' : index < count) ? { aftermathLayout: supplier } : {}),
  }])) as unknown as Record<typeof levelIds[number], LevelPackage>);
  install(0);
  expect(() => declaredSupplier('aftermathLayout', 'L7')).toThrow('found 0');
  install(2);
  expect(() => declaredSupplier('aftermathLayout', 'L7')).toThrow('found 2');
  install(1);
  prepareLevelLayouts('L7', []);
  expect(prepare).toHaveBeenLastCalledWith([], { carry: null, aftermathLayout: supplier });
  prepareLevelLayouts('L5', []);
  expect(prepare).toHaveBeenLastCalledWith([], { carry: null });
});
