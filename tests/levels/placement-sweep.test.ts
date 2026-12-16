import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { belongsOffRoad, laneHit, laneShift, obstaclePolys, type Lane } from '../../src/content/districts/laneClearance';
import type { Placement } from '../../src/content/districts/types';
import { sweep, sweepLevels, table } from '../helpers/placementSweep';

// PO L10 6cfd8e02: "A tree in the middle of the road?", "this looks misplaced". Native sweep over L1-L10 (level data + generated
// layouts + render-only decor): scenery, fixtures and decor on a drivable lane, floating or sunk pieces, solids cutting into each
// other, and solids on a door/pickup/objective anchor. Lane, floating, sunk and anchor findings must be ZERO; overlaps are a
// baseline ratchet (known backlog in placement-sweep.baseline.json, new offenders fail, never add one to pass a new placement).
// Report: test-results/placement-sweep.{json,md}.
const hardProblems = new Set(['on-road', 'floating', 'sunk', 'blocks-anchor']);

test('placement sweep L1-L10: nothing stands on a lane, floats, sinks or covers a door; no new overlaps', () => {
  const found = sweep();
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/placement-sweep.json', JSON.stringify({ count: found.length, found }, null, 1));
  writeFileSync('test-results/placement-sweep.md', table(found));
  const baseline = new Set(
    (JSON.parse(readFileSync('tests/levels/placement-sweep.baseline.json', 'utf8')) as { overlaps: string[] }).overlaps,
  );
  const hard = found.filter(f => hardProblems.has(f.problem)).map(f => `${f.key} (${f.assetId} at ${f.x}, ${f.z}: ${f.detail})`);
  expect(hard).toEqual([]);
  const fresh = found
    .filter(f => f.problem === 'overlap' && !baseline.has(f.key))
    .map(f => `${f.key} (${f.assetId} at ${f.x}, ${f.z}: ${f.detail})`);
  expect(fresh).toEqual([]);
  expect(sweepLevels.length).toBe(10);
}, 120_000);

test('placement sweep detects the PO finding: a bare tree on the asphalt lane (and slides it off)', () => {
  const lane: Lane = { a: [1897, 25], b: [2397, 25], half: 3, id: 'through' };
  const tree: Placement = {
    id: 'prop.tree:probe',
    assetId: 'prop.tree',
    position: [1918.4, 0, 24],
    yaw: 0,
    scale: [1, 1, 1],
    minTier: 0,
    maxTier: 6,
    allowRoad: false,
    lightGroup: 'decor',
    visualAabb: { min: [1915, 0, 21], max: [1921.8, 5.8, 27] },
  };
  expect(belongsOffRoad(tree)).toBe(true);
  expect(laneHit(obstaclePolys(tree), [lane])).toBe(lane);
  const shift = laneShift(tree, [lane])!;
  expect(shift).toBeDefined();
  const moved = { ...tree, position: [tree.position[0] + shift[0], 0, tree.position[2] + shift[1]] as [number, number, number] };
  expect(laneHit(obstaclePolys(moved), [lane])).toBeUndefined();
  // a car on the same lane is what a road is for
  expect(belongsOffRoad({ ...tree, assetId: 'veh.sedan-blue', allowRoad: true })).toBe(false);
});
