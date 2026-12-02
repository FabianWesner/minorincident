import { afterEach, expect, test, vi } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { walkNpc } from '../../src/sim/locomotion/walk';
import { captureRouteSearches } from '../../src/sim/steering/steer';
import { freshRoute } from '../../src/sim/steering/route';
import { NavGrid } from '../../src/sim/nav/NavGrid';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

test('steering: an immediate search longer than its budget stays pending (no strike) and resumes while the body moves', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  for (const enemy of [...w.systems.infected!.active]) w.systems.infected!.release(enemy);
  const nav = w.systems.infected!.nav;
  // A long wall forces a detour round its end: the route takes far more A* expansions than the 200-expansion budget (found on the fourth call).
  nav.setBlocker(990002, { x: -4, z: 1, halfX: 14, halfZ: 0.2 } as never, true);
  const walker = w.entities.get(w.systems.npcs!.civilians.spawn('cashier', { x: 0, z: -3 }))!,
    goal = { x: 0, z: 6 };
  let route = freshRoute();
  const uninterrupted = freshRoute(),
    referenceNav = new NavGrid(nav.ground, nav.walls, nav.clearance, nav.center, nav.mask, nav.cellSize);
  referenceNav.setBlocker(990002, { x: -4, z: 1, halfX: 14, halfZ: 0.2 } as never, true);
  expect(nav.visible(walker.transform, goal, 0.3), 'the goal needs a route').toBe(false);
  const results: string[] = [];
  const budget = 200;
  let pendingTicks = 0;
  let restored: ReturnType<typeof freshRoute> | undefined;
  let checkpoint: ReturnType<typeof freshRoute> | undefined;
  const starts = new Set<number>();
  vi.spyOn(w.systems.npcs!.civilians, 'update').mockImplementation(() => {
    if (route.path.length) {
      const before = { ...walker.transform };
      const expected = walkNpc(w, walker, goal, 2, uninterrupted, 0.2, budget, referenceNav);
      expect(route.path).toEqual(uninterrupted.path);
      expect(route.goal).toBe(uninterrupted.goal);
      expect(route.pathIndex).toBe(uninterrupted.pathIndex);
      expect(route.pending).toEqual(uninterrupted.pending);
      Object.assign(walker.transform, before);
      expect(expected).toBe('moving');
      return;
    }
    const result = walkNpc(w, walker, goal, 2, route, 0.2, budget);
    results.push(result);
    if (route.pending) {
      pendingTicks++;
      if (!restored) {
        checkpoint = structuredClone(route);
        captureRouteSearches(route, checkpoint);
        restored = structuredClone(checkpoint);
        route = restored;
        // Checkpoint rebuilds can change grid revisions while restoring identical geometry.
        nav.setBlocker(990004, { x: 0, z: -3, halfX: 0.2, halfZ: 0.2 } as never, true);
        nav.setBlocker(990004, { x: 0, z: -3, halfX: 0.2, halfZ: 0.2 } as never, false);
      }
      const before = { ...walker.transform };
      const uninterruptedResult = walkNpc(w, walker, goal, 2, uninterrupted, 0.2, budget, referenceNav);
      expect(result).toBe(uninterruptedResult);
      expect(uninterrupted.path).toEqual(route.path);
      expect(uninterrupted.pending).toEqual(
        route.pending && { from: route.pending.from, to: route.pending.to, since: route.pending.since },
      );
      Object.assign(walker.transform, before);
    } else if (route.path.length) {
      const before = { ...walker.transform };
      walkNpc(w, walker, goal, 2, uninterrupted, 0.2, budget, referenceNav);
      expect(uninterrupted.path).toEqual(route.path);
      expect(uninterrupted.goal).toBe(route.goal);
      Object.assign(walker.transform, before);
    }
    // The caller's fallback keeps the body moving (a fleeing runner's straight-away step) while the search runs.
    if (result === 'waiting') walker.transform.x += 0.3;
    starts.add(nav.nearestCell(walker.transform.x, walker.transform.z, 0.3));
  });
  for (let i = 0; i < 120 && !route.path.length; i++) {
    w.update();
    // Unrelated live blockers revise the grid while this long search is pending.
    nav.setBlocker(990003, { x: 18, z: -3, halfX: 0.2, halfZ: 0.2 } as never, i % 2 === 0);
    referenceNav.setBlocker(990003, { x: 18, z: -3, halfX: 0.2, halfZ: 0.2 } as never, i % 2 === 0);
  }
  expect(route.path.length, `route found (results ${results.join(',')})`).toBeGreaterThan(0);
  expect(pendingTicks, 'the search spanned several ticks').toBeGreaterThanOrEqual(2);
  expect(starts.size, 'the body changed its start cell meanwhile').toBeGreaterThan(1);
  expect(route.retry, 'an unfinished search is no strike').toBeUndefined();
  expect(
    results.every(r => r === 'waiting' || r === 'moving'),
    results.join(','),
  ).toBe(true);
  expect(route.pending).toBeUndefined();
  expect(checkpoint?.pending?.search).toBeDefined();
}, 60_000);
