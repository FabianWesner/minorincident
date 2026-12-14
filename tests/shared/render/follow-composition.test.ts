import { expect, test } from 'vitest';
import { View } from '../../../src/render/View';

test('a follow composition moves only the displayed camera and clears on reset', () => {
  const ordinary = new View();
  const staged = new View();
  const spawn = { x: 2, y: 1, z: -5 };
  for (const [width, height] of [[320, 568], [1280, 800]]) {
    for (const view of [ordinary, staged]) {
      view.resize(width, height);
      view.reset(spawn);
    }
    staged.composeFollow = (camera, target, radius) => {
      target.y += 1;
      camera.position.setFromSphericalCoords(radius, 1, 0).add(target);
    };
    for (let tick = 0; tick <= 48; tick++) {
      const at = { ...spawn, x: spawn.x + tick / 24, z: spawn.z - tick / 48 };
      ordinary.update(at, 1 / 60);
      staged.update(at, 1 / 60);
      expect(staged.simCamera.matrixWorld.elements).toEqual(ordinary.simCamera.matrixWorld.elements);
      expect(staged.simCamera.projectionMatrix.elements).toEqual(ordinary.simCamera.projectionMatrix.elements);
    }
    expect(staged.camera.position.equals(ordinary.camera.position)).toBe(false);
    staged.reset(spawn);
    expect(staged.composeFollow).toBeUndefined();
  }
});
