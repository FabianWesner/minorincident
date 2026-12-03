import { expect, test } from 'vitest';
import { defaultViewConfig } from '../../src/presentation/levelViewConfig';
import { lodPolicy } from '../../src/render/lodPolicy';

test('the default WebGL loading radius covers the near LOD without prefetching the rest', () => {
  expect(defaultViewConfig.loading.initialRouteRadiusM.webgl).toBe(lodPolicy.lod1From);
  expect(defaultViewConfig.loading.initialRouteRadiusM.webgpu).toBe(0);
  expect(defaultViewConfig.loading.initialLodPrefetchRadiusM).toBe(0);
});
