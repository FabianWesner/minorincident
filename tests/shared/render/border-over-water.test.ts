import { BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Scene } from 'three/webgpu';
import { expect, test } from 'vitest';
import { borderOverWater } from '../../../src/render/game/borderOverWater';
import { batchPerimeterPosts } from '../../../src/render/PerimeterPosts';

test('only the part of the border that stands in the water is left out, and comes back from above', () => {
  const scene = new Scene(),
    border = new Group(),
    lake = new Mesh(new BoxGeometry(235, 0.05, 51), new MeshBasicMaterial()),
    lawn = new Mesh(new BoxGeometry(170, 0.2, 130), new MeshBasicMaterial());
  lake.name = 'lake';
  lake.position.set(0, 0.023, 82.5);
  lawn.position.y = -0.1;
  lawn.userData.scenery = 'earth';
  border.name = 'slice-perimeter';
  const [posts] = batchPerimeterPosts([[10, 0.8, 65], [10, 0.8, 40], [14, 0.8, 65, [8, 0.15, 0.2]]], new BoxGeometry(0.16, 1.6, 0.16), new MeshBasicMaterial());
  border.add(posts);
  scene.add(border, lake, lawn);
  scene.updateMatrixWorld(true);
  const shown = () => [0, 1, 2].map(i => {
    const m = new Matrix4();
    posts.getMatrixAt(i, m);
    return m.determinant() !== 0;
  });
  const street = borderOverWater(scene);
  street(true);
  expect(shown()).toEqual([false, true, false]);
  street(false);
  expect(shown()).toEqual([true, true, true]);
});
