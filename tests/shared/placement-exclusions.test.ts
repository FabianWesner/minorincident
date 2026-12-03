/** Reserved boxes include their padded edge; route corridors use a strict circular margin at segments and endpoints. */
import { expect, test } from 'vitest';
import { excludedPlacement, type PlacementExclusion } from '../../src/sim/district/placementExclusions';

const area: PlacementExclusion = {
  marginM: 3,
  boxes: [[10, 10, 20, 20]],
  routes: [
    [
      [0, 0],
      [4, 0],
      [4, 4],
    ],
  ],
};

test('box and polyline margins preserve edge, corner and endpoint clearance', () => {
  expect(excludedPlacement({ x: 7, z: 7 }, area)).toBe(true);
  expect(excludedPlacement({ x: 6.99, z: 10 }, area)).toBe(false);
  expect(excludedPlacement({ x: -2.99, z: 0 }, area)).toBe(true);
  expect(excludedPlacement({ x: -3, z: 0 }, area)).toBe(false);
  expect(excludedPlacement({ x: 4, z: 6.99 }, area)).toBe(true);
  expect(excludedPlacement({ x: 4, z: 7 }, area)).toBe(false);
  expect(excludedPlacement({ x: 7, z: 7 }, area, 0)).toBe(false);
  expect(excludedPlacement({ x: 0, z: 0 }, { marginM: 3, boxes: [], routes: [] })).toBe(false);
});
