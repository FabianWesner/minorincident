import { expect, test } from 'vitest';
import { type InstancedMesh, Matrix4, Object3D } from 'three/webgpu';
import { worldAssets } from '../../../src/content/assets/worldDefinitions';
import { HangingCover } from '../../../src/render/landscape/HangingCover';
import type { DistrictView } from '../../../src/render/DistrictView';
import { LightField } from '../../../src/render/LightField';
import { type Accent, NightAccents } from '../../../src/render/NightAccents';
import type { WearView } from '../../../src/render/landscape/WearView';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

const lantern = (x: number, y: number): Accent => ({
  ...{ kind: 'storm-lantern', x, y, z: 0, yaw: 0, seed: 1 },
  ...{ color: '#ffb35c', glow: 4, flicker: 1, strobe: false },
});
const height = (mesh: InstancedMesh, i: number) => {
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  return m.getMaxScaleOnAxis();
};

test('a lantern goes with the crate under it, broken or pushed away, and comes back with it', () => {
  const field = new LightField(),
    top = worldAssets['prop.crates'].dimensions.y;
  const onCrate = lantern(0, top + 0.22),
    onGround = lantern(6, 0.2);
  const accents = new NightAccents({ points: [onGround, onCrate], fires: [] }, field);
  const ref = new Object3D();
  const district = {
    accents,
    lodBatches: [{ id: 'prop.crates', refs: [ref], origin: [0, 0] }],
  } as unknown as DistrictView;
  const hanging = new HangingCover(district, { version: 0 } as WearView);
  const world = { systems: {} } as SimWorld;
  const [lamps, frame] = accents.children as InstancedMesh[];
  const shown = () => [height(lamps, 0) > 0, height(lamps, 1) > 0, height(frame, 0) > 0, height(frame, 9) > 0];
  hanging.update(world);
  expect(shown()).toEqual([true, true, true, true]);
  ref.userData.destructed = true;
  hanging.update(world);
  expect(shown()).toEqual([true, false, true, false]);
  ref.userData.destructed = false;
  hanging.update(world);
  expect(shown()).toEqual([true, true, true, true]);
  ref.position.x = 0.6;
  hanging.update(world);
  expect(shown()).toEqual([true, false, true, false]);
  accents.dispose();
  field.dispose();
});
