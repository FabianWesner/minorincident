// A goal in another component of the walk grid (behind a wall, inside a sealed building) is routed to the reachable cell
// nearest it instead of an A* that exhausts the whole reachable region on the shared lane budget (L8 zoo entrance:
// six infected searched an unreachable goal for 600 ticks and spent every tick's crowd budget).
import { expect, test } from 'vitest';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import { componentLabels } from '../../src/sim/nav/gridQueries';
import { nearestInComponent } from '../../src/sim/steering/steer';

// A 40 x 40 m ground split by a closed wall along x = 0 (full depth): west and east are separate components.
const walled = () => new NavGrid({ width: 40, depth: 40 }, [{ x: 0, z: 0, y: 1, halfX: 0.5, halfZ: 20, halfY: 1 }], 0.35);

test('component labels split a walled grid and match A* reachability', () => {
  const nav = walled(),
    labels = componentLabels(nav, 0)!.labels;
  const west = nav.nearestCell(-10, 0),
    east = nav.nearestCell(10, 0),
    westToo = nav.nearestCell(-15, 12);
  expect(labels[west]).toBeGreaterThan(0);
  expect(labels[west]).toBe(labels[westToo]);
  expect(labels[west]).not.toBe(labels[east]);
  expect(nav.path(west, east, [], 1e6)).toBe(false);
  expect(nav.path(west, westToo, [], 1e6)).toBe(true);
});

test('the reachable stand-in for an unreachable goal is the nearest cell of the start component', () => {
  const nav = walled(),
    labels = componentLabels(nav, 0)!.labels,
    start = nav.nearestCell(-10, 0);
  const stand = nearestInComponent(nav, labels, labels[start], 3, 4);
  expect(stand).toBeGreaterThanOrEqual(0);
  expect(labels[stand]).toBe(labels[start]);
  // Just west of the wall (half 0.5 m plus clearance), level with the goal.
  expect(nav.x(stand)).toBeLessThan(0);
  expect(nav.x(stand)).toBeGreaterThan(-2);
  expect(Math.abs(nav.z(stand) - 4)).toBeLessThanOrEqual(0.5);
  expect(nav.path(start, stand, [], 1e6)).toBe(true);
});

test('labels follow the grid revision, relabelled at most once per 30 ticks', () => {
  const nav = walled(),
    first = componentLabels(nav, 0)!;
  expect(componentLabels(nav, 5)).toBe(first);
  nav.revision++;
  expect(componentLabels(nav, 10), 'stale and throttled: callers search instead').toBeUndefined();
  expect(componentLabels(nav, 31), 'relabelled after the throttle').toBe(first);
  expect(componentLabels(nav, 32)).toBe(first);
});

test('labels are patched from the changed cells: no-op and closing blocker calls need no relabel, a merge does', () => {
  const nav = walled(),
    parts = componentLabels(nav, 0)!,
    west = nav.nearestCell(-10, 0),
    east = nav.nearestCell(10, 0),
    westSize = parts.sizes[parts.labels[west]];
  // A no-op call (a re-announced wall far from every cell change) and a post inside the west half.
  nav.setBlocker(1, { x: -10, z: 10, y: 1, halfX: 0.5, halfZ: 0.5, halfY: 1 }, true);
  nav.setBlocker(1, { x: -10, z: 10, y: 1, halfX: 0.5, halfZ: 0.5, halfY: 1 }, true);
  expect(componentLabels(nav, 1), 'patched at once, not throttled').toBe(parts);
  expect(parts.builtAt, 'no full relabel').toBe(0);
  expect(parts.sizes[parts.labels[west]]).toBeLessThan(westSize);
  expect(parts.labels[west]).not.toBe(parts.labels[east]);
  // Removing the post frees cells next to one label only: still a patch.
  nav.setBlocker(1, { x: -10, z: 10, y: 1, halfX: 0.5, halfZ: 0.5, halfY: 1 }, false);
  expect(componentLabels(nav, 2)).toBe(parts);
  expect(parts.sizes[parts.labels[west]]).toBe(westSize);
  // A blocker wall that splits an open grid, then lifted: the freed cells touch both labels, a merge needs a relabel
  // (throttled for 30 ticks after the last one).
  const open = new NavGrid({ width: 40, depth: 40 }, [], 0.35),
    wall = { x: 0, z: 0, y: 1, halfX: 0.5, halfZ: 20, halfY: 1 };
  open.setBlocker(3, wall, true);
  const split = componentLabels(open, 0)!;
  expect(split.labels[west]).not.toBe(split.labels[east]);
  open.setBlocker(3, wall, false);
  expect(componentLabels(open, 10), 'a merge is not patched; throttled').toBeUndefined();
  const merged = componentLabels(open, 31)!;
  expect(merged.labels[west]).toBe(merged.labels[east]);
  expect(merged.builtAt).toBe(31);
});
