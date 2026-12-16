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
    labels = componentLabels(nav, 0)!;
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
    labels = componentLabels(nav, 0)!,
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
