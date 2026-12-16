// Rebuilt buildings baked from their drawn model (PO 12-15: "I can walk through the wall"). The wall-shell raster keeps
// drawn faces solid and doorways/interiors open; authored openings keep gameplay doorways walkable.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import sources from '../../assets/collision/catalogue.json' with { type: 'json' };
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { staticCollision } from '../../src/content/assets/staticCollision';
import type { Aabb } from '../../src/content/districts/types';
import { collisionAssets, collisionOpenings, collisionRenderGlb, shellBakes } from '../../tools/assets/building-collision';
import { gridBoxes, rasterizePolygon, slabGrid } from '../../tools/assets/collision-raster';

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

describe('entrance steps', () => {
  /** A flat tread x0..x1 at height y, z -1..1, as two triangles. */
  const tread = (x0: number, x1: number, y: number): number[][][] => [
    [
      [x0, y, -1],
      [x1, y, -1],
      [x1, y, 1],
    ],
    [
      [x0, y, -1],
      [x1, y, 1],
      [x0, y, 1],
    ],
  ];
  // A façade at x 0 and two treads in front of it (greengrocer, Astra 12-15): 0.33 m (x 0.2..0.5) and 0.49 m (x 0..0.2).
  const bake = (low: boolean) => {
    const polygons = [...wall(0, -2, 0, 2), ...tread(0, 0.2, 0.49), ...(low ? tread(0.2, 0.5, 0.33) : [])];
    const grid = slabGrid(polygons);
    for (const p of polygons) rasterizePolygon(grid, p);
    return gridBoxes(grid, [0.18, 1.65]);
  };

  test('a narrow top tread one riser above a lower step is a walkable support', () => {
    const { boxes, supports } = bake(true);
    expect(at(boxes, 0.35, 0.05).every(b => b.max[1] < 0.45)).toBe(true);
    expect(at(boxes, 0.15, 0.05).some(b => b.max[1] >= 0.45)).toBe(false);
    expect(at(supports, 0.15, 0.05)).toHaveLength(1);
  });

  test('the same narrow ledge with no step below it stays a wall', () => {
    const { boxes, supports } = bake(false);
    expect(at(supports, 0.15, 0.05)).toEqual([]);
    expect(at(boxes, 0.15, 0.05).some(b => b.max[1] >= 0.45)).toBe(true);
  });
});

describe('sealed rooms', () => {
  const closed = [...wall(-3, -2, 3, -2), ...wall(-3, 2, 3, 2), ...wall(-3, -2, -3, 2), ...wall(3, -2, 3, 2)];
  const grid = () => {
    const g = slabGrid(closed);
    for (const p of closed) rasterizePolygon(g, p);
    return g;
  };
  test('an authored opening keeps the room behind it open and its floor whole', () => {
    const door: Aabb = { min: [2.8, 0, -0.6], max: [3.2, 3, 0.6] };
    const { boxes } = gridBoxes(grid(), [0.18, 1.65], { openings: [door] });
    expect(at(boxes, 0.01, 0.01)).toEqual([]);
    expect(at(boxes, 3.01, 0.01).some(b => b.max[1] >= 0.45)).toBe(false);
    expect([...at(boxes, 3.01, 1.21), ...at(boxes, 2.99, 1.19)].some(b => b.max[1] >= 1.6)).toBe(true);
  });

  test('a room with no doorway is solid inside, unless the asset keeps it hollow', () => {
    expect(at(gridBoxes(grid(), [0.18, 1.65]).boxes, 0.01, 0.01).some(b => b.max[1] >= 1.6)).toBe(true);
    expect(at(gridBoxes(grid(), [0.18, 1.65], { hollow: true }).boxes, 0.01, 0.01)).toEqual([]);
  });
});

describe('shipped shell bakes', () => {
  const defs = new Map((manifest as { id: string; glb?: string }[]).map(e => [e.id, e]));
  test('every shell-baked asset is baked from its current render model', () => {
    for (const id of shellBakes) {
      const glb = collisionRenderGlb(id, defs.get(collisionAssets[id] ?? id)!.glb!);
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
