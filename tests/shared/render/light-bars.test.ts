import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BoxGeometry, type InstancedMesh, Matrix4, Object3D } from 'three/webgpu';
import type { DistrictLayout } from '../../../src/content/districts/types';
import { l2Dressing, levelTwoLayouts } from '../../../src/levels/L2/layout';
import { LightBars } from '../../../src/levels/L2/views/lightBars';
import type { LevelViewHost } from '../../../src/render/levelView';
import type { FieldLight, LightField } from '../../../src/render/LightField';

test('the lamps of a police car are bolted to it: pushed it takes them along, wrecked they are out', () => {
  const town = JSON.parse(readFileSync('public/assets/layouts/D-GROVE.layout.json', 'utf8')) as DistrictLayout;
  const [layout] = levelTwoLayouts([town]),
    index = l2Dressing.findIndex(d => d.lit);
  // The name must be the one the real layout gives this car.
  const car = layout.placements.find(p => p.id === `l2-${l2Dressing[index].kind}-${index}`)!,
    ref = new Object3D();
  expect(car.assetId).toBe(l2Dressing[index].assetId);
  ref.userData.placementId = `D-GROVE/${car.id}`;
  ref.position.set(...car.position);
  const districts = { eachPlacement: (_asset: string, visit: (...a: unknown[]) => void) => visit(ref, [], 0, [0, 0]) };
  const box = new BoxGeometry(),
    bars = new LightBars({ districts: () => districts } as unknown as LevelViewHost, box);
  const red = bars.children[0] as InstancedMesh,
    at = new Matrix4();
  const thrown = () => {
    const lights: FieldLight[] = [];
    bars.fieldLights({ push: (l: FieldLight) => lights.push(l) } as unknown as LightField);
    return lights.length;
  };
  bars.update(0);
  expect(thrown()).toBe(1);
  red.getMatrixAt(0, at);
  expect(Math.hypot(at.elements[12] - ref.position.x, at.elements[14] - ref.position.z)).toBeLessThan(0.5);
  ref.userData.destructed = true;
  bars.update(1);
  expect(thrown()).toBe(0);
  red.getMatrixAt(0, at);
  expect(at.getMaxScaleOnAxis()).toBe(0);
  bars.dispose();
  box.dispose();
});
