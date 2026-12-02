import { afterEach, expect, test, vi } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { walkNpc } from '../../src/sim/locomotion/walk';
import { freshRoute } from '../../src/sim/steering/route';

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
    goal = { x: 0, z: 6 },
    route = freshRoute();
  expect(nav.visible(walker.transform, goal, 0.3), 'the goal needs a route').toBe(false);
  const results: string[] = [];
  const budget = 200;
  let pendingTicks = 0;
  const starts = new Set<number>();
  vi.spyOn(w.systems.npcs!.civilians, 'update').mockImplementation(() => {
    if (route.path.length) return;
    const result = walkNpc(w, walker, goal, 2, route, 0.2, budget);
    results.push(result);
    if (route.pending) pendingTicks++;
    // The caller's fallback keeps the body moving (a fleeing runner's straight-away step) while the search runs.
    if (result === 'waiting') walker.transform.x += 0.3;
    starts.add(nav.nearestCell(walker.transform.x, walker.transform.z, 0.3));
  });
  for (let i = 0; i < 120 && !route.path.length; i++) {
    w.update();
    // Unrelated live blockers revise the grid while this long search is pending.
    nav.setBlocker(990003, { x: 18, z: -3, halfX: 0.2, halfZ: 0.2 } as never, i % 2 === 0);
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
}, 60_000);
