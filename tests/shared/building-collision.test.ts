// Rebuilt buildings baked from their drawn model (PO 12-15: "I can walk through the wall"). The wall-shell raster keeps
// drawn faces solid and doorways/interiors open; authored openings keep gameplay doorways walkable.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import sources from '../../assets/collision/catalogue.json' with { type: 'json' };
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { staticCollision } from '../../src/content/assets/staticCollision';
import type { Aabb } from '../../src/content/districts/types';
import { applyOpenings, collisionAssets, collisionOpenings, shellBakes, subtractBox } from '../../tools/assets/building-collision';
import { gridBoxes, rasterizePolygon, slabGrid } from '../../tools/assets/collision-raster';

const volume = (b: Aabb) => (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]) * (b.max[2] - b.min[2]);
const overlap = (a: Aabb, b: Aabb) => [0, 1, 2].every(i => a.min[i] < b.max[i] && b.min[i] < a.max[i]);
const at = (boxes: Aabb[], x: number, z: number) => boxes.filter(b => x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2]);
/** A vertical quad from (x0, z0) to (x1, z1), y 0..h, as two triangles. */
const wall = (x0: number, z0: number, x1: number, z1: number, h = 3): number[][][] => [
  [
    [x0, 0.18, z0],
    [x1, 0.18, z1],
    [x1, Math.min(h, 1.65), z1],
  ],
  [
    [x0, 0.18, z0],
    [x1, Math.min(h, 1.65), z1],
    [x0, Math.min(h, 1.65), z0],
  ],
];

describe('subtractBox', () => {
  test('pieces are disjoint, avoid the hole and keep the rest of the volume', () => {
    const box: Aabb = { min: [0, 0, 0], max: [4, 2, 3] },
      hole: Aabb = { min: [1, 0.5, -1], max: [2, 3, 1] };
    const pieces = subtractBox(box, hole);
    for (const p of pieces) expect(overlap(p, hole)).toBe(false);
    for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) expect(overlap(pieces[i], pieces[j])).toBe(false);
    const cut = 1 * 1.5 * 1;
    expect(pieces.reduce((s, p) => s + volume(p), 0)).toBeCloseTo(volume(box) - cut, 6);
    expect(subtractBox(box, { min: [5, 0, 0], max: [6, 1, 1] })).toEqual([box]);
  });

  test('openings cut walls but never floor supports', () => {
    const floor: Aabb = { min: [-2, 0.18, -2], max: [2, 0.3, 2] },
      front: Aabb = { min: [1.4, 0.18, -2], max: [1.6, 1.65, 2] };
    const out = applyOpenings('bld.garage-detached', [floor, front]);
    expect(out).toContainEqual(floor);
    // The carriage door span (z -1.63..1.89) is open; the frame posts beside it stay.
    expect(at(out, 1.5, 0).filter(b => b.max[1] >= 0.45)).toEqual([]);
    expect(at(out, 1.5, -1.8).length).toBeGreaterThan(0);
    expect(at(out, 1.5, 1.95).length).toBeGreaterThan(0);
  });
});

describe('wall-shell raster', () => {
  // A 6 x 4 m room with a 1.2 m doorway in its +X wall and a raised 0.5 m floor slab inside.
  const room = [
    ...wall(-3, -2, 3, -2),
    ...wall(-3, 2, 3, 2),
    ...wall(-3, -2, -3, 2),
    ...wall(3, -2, 3, -0.6),
    ...wall(3, 0.6, 3, 2),
    [
      [-2.9, 0.5, -1.9],
      [2.9, 0.5, -1.9],
      [2.9, 0.5, 1.9],
    ],
    [
      [-2.9, 0.5, -1.9],
      [2.9, 0.5, 1.9],
      [-2.9, 0.5, 1.9],
    ],
  ];
  const grid = slabGrid(room);
  for (const p of room) rasterizePolygon(grid, p);
  const { boxes, supports } = gridBoxes(grid, [0.18, 1.65]);

  test('drawn walls are solid at body height, the doorway is open', () => {
    for (const [x, z] of [
      [0, -2],
      [0, 2],
      [-3, 0],
      [3, -1.2],
      [3, 1.2],
    ])
      // A single drawn face lies on a cell edge: one of the two cells beside it carries it.
      expect([...at(boxes, x + 0.01, z + 0.01), ...at(boxes, x - 0.01, z - 0.01)].some(b => b.max[1] >= 1.6)).toBe(true);
    expect(at(boxes, 3.01, 0.01).some(b => b.max[1] >= 0.45)).toBe(false);
  });

  test('a broad raised floor is a walkable support, not a wall', () => {
    expect(at(boxes, 0.01, 0.01)).toEqual([]);
    expect(at(supports, 0.01, 0.01)).toHaveLength(1);
    expect(at(supports, 0.01, 0.01)[0].max[1]).toBeCloseTo(0.5, 1);
  });
});

describe('sealed rooms', () => {
  const closed = [...wall(-3, -2, 3, -2), ...wall(-3, 2, 3, 2), ...wall(-3, -2, -3, 2), ...wall(3, -2, 3, 2)];
  const grid = () => {
    const g = slabGrid(closed);
    for (const p of closed) rasterizePolygon(g, p);
    return g;
  };
  test('a room with no doorway is solid inside, unless the asset keeps it hollow', () => {
    expect(at(gridBoxes(grid(), [0.18, 1.65]).boxes, 0.01, 0.01).some(b => b.max[1] >= 1.6)).toBe(true);
    expect(at(gridBoxes(grid(), [0.18, 1.65], { hollow: true }).boxes, 0.01, 0.01)).toEqual([]);
  });
});

describe('shipped shell bakes', () => {
  const defs = new Map((manifest as { id: string; glb?: string }[]).map(e => [e.id, e]));
  test('every shell-baked asset is baked from its current render model', () => {
    for (const id of shellBakes) {
      const glb = defs.get(collisionAssets[id] ?? id)?.glb;
      expect((sources.static as Record<string, string>)[id], id).toBe(glb);
      const entry = staticCollision[id];
      expect(entry?.source, id).toBe(glb);
      expect(entry.hash, `${id}: re-run npm run assets:collision`).toBe(createHash('sha256').update(readFileSync(glb!)).digest('hex'));
      expect(entry.boxes.length, id).toBeGreaterThan(0);
    }
  });

  test('authored openings belong to shell-baked assets and are open in the shipped bake', () => {
    for (const [id, openings] of Object.entries(collisionOpenings)) {
      expect(shellBakes.has(id), id).toBe(true);
      for (const { box } of openings)
        expect(
          staticCollision[id].boxes.filter(b => b.max[1] >= 0.45 && overlap(b, box)),
          id,
        ).toEqual([]);
    }
  });
});
