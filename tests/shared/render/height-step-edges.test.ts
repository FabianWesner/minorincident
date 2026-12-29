import { expect, test } from 'vitest';
import { heightStepVertices } from '../../../src/render/HeightStepEdges';
import type { HeightStep } from '../../../src/sim/world/HeightSteps';

const edge: HeightStep = { a: [0, 0], b: [1, 0], upper: 0.35, lower: 0, outward: [0, -1], source: 'district/surface-1' };

test('draws authored drops without re-skinning the collision raster of a finished model', () => {
  const annex = { ...edge, source: 'D-GROVE/bld.clinic-annex:786/geometry-0' };
  expect(heightStepVertices([annex])).toEqual({ walls: [], caps: [] });
  expect(heightStepVertices([annex, edge])).toEqual(heightStepVertices([edge]));
  expect(heightStepVertices([edge]).walls).toHaveLength(18);
});

test('outdoor coping stones meet along one mitre from the outside lip to the inside bed', () => {
  const side: HeightStep = { ...edge, a: [1, 0], b: [1, 1], outward: [1, 0] };
  const { caps } = heightStepVertices([edge, side]);
  expect(caps).toHaveLength(2 * 3 * 18);
  for (let face = 0; face < 3; face++) {
    const i = face * 18;
    expect(caps.slice(i + 3, i + 6)).toEqual(caps.slice(54 + i, 57 + i));
    expect(caps.slice(i + 6, i + 9)).toEqual(caps.slice(69 + i, 72 + i));
  }
  expect(caps[3]).toBeGreaterThan(1);
  expect(caps[42]).toBeLessThan(1);
});
