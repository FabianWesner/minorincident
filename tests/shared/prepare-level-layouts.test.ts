import { expect, test, vi } from 'vitest';
import type { AftermathLayout } from '../../src/sim/district/layoutGeometryStrategy';

const registry = vi.hoisted(() => { vi.resetModules(); return { packages: [] as object[], prepare: vi.fn(layouts => layouts) }; });
vi.mock('../../src/sim/level/levelRegistry', () => ({
  levelPackages: () => registry.packages,
  levelPackage: () => ({ hooks: { layout: { geometry: { prepare: registry.prepare } } } }),
}));

test('aftermath preparation requires exactly one supplier and sends it only to the declared reader', async () => {
  const { prepareLevelLayouts } = await import('../../src/sim/level/prepareLevelLayouts');
  const supplier = { prepare: layouts => layouts, retires: () => false, shellAssets: [] } satisfies AftermathLayout;
  registry.packages = [];
  expect(() => prepareLevelLayouts('L7', [])).toThrow('No aftermath layout registered');
  registry.packages = [{ aftermathLayout: supplier }, { aftermathLayout: supplier }];
  expect(() => prepareLevelLayouts('L7', [])).toThrow('Multiple aftermath layouts registered');
  registry.packages = [{ aftermathLayout: supplier }];
  prepareLevelLayouts('L7', []);
  expect(registry.prepare).toHaveBeenLastCalledWith([], { carry: null, aftermathLayout: supplier });
  prepareLevelLayouts('L5', []);
  expect(registry.prepare).toHaveBeenLastCalledWith([], { carry: null });
});
