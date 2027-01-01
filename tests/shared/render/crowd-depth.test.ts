import { PerspectiveCamera } from 'three/webgpu';
import { expect, test } from 'vitest';
import { Crowd } from '../../../tools/filmlab/crowd';

test('a face at the edge keeps the same detail as one at the same depth in the middle', () => {
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 200);
  camera.position.set(1, 2, 3);
  camera.lookAt(4, 2, 3);
  camera.updateMatrixWorld();
  const crowd = new Crowd();
  crowd.near = 700;
  crowd.begin(camera, 540);
  const middle = crowd.sees([2.2, 2, 3], 1.6);
  expect(middle).toBe(3);
  expect(crowd.sees([2.2, 1.2, 3.9], 1.6)).toBe(middle);
  expect(crowd.sees([13, 1.2, 3.9], 1.6)).toBeLessThan(2);
  crowd.dispose();
});
