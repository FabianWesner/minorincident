import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { View } from '../../../src/render/View';

test('leaving first person restores the director angle and framing at every follow zoom', () => {
  const view = new View();
  const spawn = { x: 2, y: 1, z: -5 };
  for (const [width, height] of [[320, 568], [1280, 800]]) {
    view.resize(width, height);
    view.reset(spawn);
    for (const zoom of [0.5, 0.74, 1, 1.5]) {
      view.zoom(Math.log(zoom / view.playerZoom), true);
      view.playLens = { position: new Vector3(1, 2, 3), target: new Vector3(), frame: () => 64 };
      view.update(spawn, 1 / 60);
      expect(view.camera.fov).toBe(64);
      view.playLens = undefined;
      view.update(spawn, 1 / 60);
      expect(view.camera.matrixWorld.elements).toEqual(view.simCamera.matrixWorld.elements);
      expect(view.camera.projectionMatrix.elements).toEqual(view.simCamera.projectionMatrix.elements);
    }
  }
});
