import { BoxGeometry, InstancedMesh, MeshBasicMaterial } from 'three/webgpu';
import { expect, test } from 'vitest';
import { trimExpired } from '../../../src/render/vfx/blasts/shared';

test('a sparse particle draw keeps live slots, retires the tail and can reuse the full pool', () => {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 5);
  const expiry = new Float64Array([2, 0, 7, 3, 0]);
  trimExpired(mesh, expiry, 3);
  expect(mesh.count).toBe(3);
  expect(mesh.visible).toBe(true);
  trimExpired(mesh, expiry, 7);
  expect(mesh.visible).toBe(false);
  expiry[4] = 9;
  mesh.count = expiry.length;
  trimExpired(mesh, expiry, 8);
  expect(mesh.count).toBe(5);
  expect(mesh.visible).toBe(true);
});
