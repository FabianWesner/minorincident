import { expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { packLater, ready } from '../../../tools/filmlab/crowd';

it('splitting a late upload leaves the same vertex and index buffers', async () => {
  const shape = new BufferGeometry();
  shape.setIndex([0, 1, 2, 1, 3, 2]);
  shape.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
  shape.setAttribute('normal', new BufferAttribute(new Float32Array(12).fill(0.5), 3));
  shape.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(16), 4));
  shape.setAttribute('skinWeight', new BufferAttribute(new Float32Array(16).fill(0.25), 4));
  const later = shape.clone();
  later.userData = {};
  ready(shape);
  let pauses = 0;
  for (const how of ['light', 'bare'] as const) {
    await packLater(later, how, async () => {
      pauses++;
    });
    const direct = shape.userData.packed[how],
      split = later.userData.packed[how];
    expect(split.index.array).toEqual(direct.index.array);
    for (const [i, [name, attr]] of direct.attributes.entries()) {
      expect(split.attributes[i][0]).toBe(name);
      expect(split.attributes[i][1].data.array).toEqual(attr.data.array);
    }
  }
  expect(pauses).toBeGreaterThan(2);
});
