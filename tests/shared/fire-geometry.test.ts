/** Fire layers consume plain line and layout geometry, including translated paving and inclusive line crossings. */
import { expect, test } from 'vitest';
import { blocksFire, emptyFireGeometry, type FireGeometry } from '../../src/sim/interact/fireGeometry';
import type { DistrictLayout } from '../../src/content/districts/types';

test('polyline crossings include endpoints and collinear overlap without blocking separated segments', () => {
  const geometry: FireGeometry = {
    layouts: [],
    lines: [
      [
        [0, -2],
        [0, 2],
        [2, 2],
      ],
    ],
  };
  expect(blocksFire(geometry, { x: -1, z: 0 }, { x: 1, z: 0 })).toBe(true);
  expect(blocksFire(geometry, { x: 0, z: -4 }, { x: 0, z: -2 })).toBe(true);
  expect(blocksFire(geometry, { x: 0, z: -1 }, { x: 0, z: 1 })).toBe(true);
  expect(blocksFire(geometry, { x: 0, z: -4 }, { x: 0, z: -3 })).toBe(false);
  expect(blocksFire(geometry, { x: -1, z: 3 }, { x: 3, z: 3 })).toBe(false);
  expect(blocksFire(emptyFireGeometry, { x: -1, z: 0 }, { x: 1, z: 0 })).toBe(false);
});

test('layout barriers use district-local footprints and include authored paving', () => {
  const layout = {
    roads: { edges: [] },
    buildings: [],
    surfaces: [
      {
        surface: 'asphalt',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
      },
    ],
  } as unknown as DistrictLayout;
  const geometry: FireGeometry = { layouts: [{ layout, origin: [100, 50] }], lines: [] };
  expect(blocksFire(geometry, { x: 98, z: 52 }, { x: 106, z: 52 })).toBe(true);
  expect(blocksFire(geometry, { x: 98, z: 56 }, { x: 106, z: 56 })).toBe(false);
  expect(blocksFire(geometry, { x: 0, z: 2 }, { x: 4, z: 2 })).toBe(false);
});
