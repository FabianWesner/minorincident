import { anchorsFor } from '../../../src/data/placedLights';
import { Box3, BoxGeometry, Group, Mesh, Vector3 } from 'three/webgpu';
import { expect, it } from 'vitest';
import { assemblyAt } from '../../../src/assets/viewTraits';
import { fullSizeModel } from '../../../src/render/assets/fullSizeModel';
import type { Materials } from '../../../src/render/Materials';

it('fits the transmission pole without stretching the crossarm or modifying a shared roadside source', () => {
  const id = 'prop.utility-pole';
  expect(assemblyAt(id, 1)).toBeUndefined();
  const assembly = assemblyAt(id, Math.fround(3.1))!;
  const source = new Group();
  const beam = new Mesh(new BoxGeometry(2, 0.2, 0.2));
  beam.position.y = 6;
  source.add(beam);
  const model = fullSizeModel(source, assembly, {} as Materials);
  model.scale.fromArray(assembly.scale);
  const bounds = new Box3().setFromObject(model);
  const size = bounds.getSize(new Vector3());
  expect(size.x / size.y).toBeCloseTo(10);
  expect(bounds.min.y).toBeGreaterThan(20);
  expect(new Box3().setFromObject(source).max.y).toBeCloseTo(6.1);
});

it('keeps the flood lens centres at their authored powered anchors', () => {
  const id = 'prop.light-tower';
  const assembly = assemblyAt(id, 4)!;
  const lights = anchorsFor(id);
  expect(lights).toHaveLength(2);
  for (const { position } of lights) {
    const source = new Group();
    const lens = new Mesh(new BoxGeometry(0.1, 0.3, 0.3));
    lens.position.fromArray(position);
    source.add(lens);
    const model = fullSizeModel(source, assembly, {} as Materials);
    model.scale.fromArray(assembly.scale);
    const centre = new Box3().setFromObject(model).getCenter(new Vector3());
    expect(centre.distanceTo(lens.position.clone().multiply(model.scale))).toBeLessThan(0.001);
  }
});
