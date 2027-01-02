import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Sculpt } from '../../../src/render/props/Sculpt';

it.each(['x', 'y', 'z'] as const)('leaves the centre of the first-aid ring open along %s', axis => {
  const shape = new Sculpt(5);
  shape.medicalRing('#ffffff', [0, 0, 0], axis, 1, 0.02);
  const mark = new Mesh(shape.geometry(), new MeshBasicMaterial());
  const normal = new Vector3();
  normal[axis] = 1;
  for (const side of [-1, 1]) {
    const ray = new Raycaster(normal.clone().multiplyScalar(side), normal.clone().multiplyScalar(-side));
    expect(ray.intersectObject(mark)).toHaveLength(0);
    ray.ray.origin[axis === 'x' ? 'z' : 'x'] = 0.41;
    expect(ray.intersectObject(mark).length).toBeGreaterThan(0);
  }
  mark.geometry.dispose();
  mark.material.dispose();
});
