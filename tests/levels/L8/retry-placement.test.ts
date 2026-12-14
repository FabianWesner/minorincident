/** g-l8-globals: L8 retry placement (corgi in a shut pen, escape-route checkpoint in the elephant yard) and the escort front-row pace. */
import { expect, test } from 'vitest';
import { lookoutWalkOk } from '../../../src/levels/L8/companion';

test('a lookout from inside a pen is a short walk, not a detour round the zoo', () => {
  // Seed-1 elephant retry: rim 22 m away straight, but only reachable by a ~200 m walk round the enclosures.
  expect(lookoutWalkOk(200, 22)).toBe(false);
  // Out through an open gate: a short dog-leg is fine.
  expect(lookoutWalkOk(30, 22)).toBe(true);
  expect(lookoutWalkOk(8, 0)).toBe(true);
});

test('the escape-route retry point waits until every arena is cleared (the APC stands in the elephant yard)', async () => {
  const { escapeRouteCheckpointDue } = await import('../../../src/levels/L8/LevelEightZoo');
  const cleared = [3, 3, 3, 3, 3, 3].map(phase => ({ phase }));
  expect(escapeRouteCheckpointDue(cleared, 8)).toBe(true);
  expect(escapeRouteCheckpointDue(cleared, 14)).toBe(false);
  // Mid elephant fight next to the APC door: a death must restore the arena checkpoint (wounds kept), not the escape route.
  expect(escapeRouteCheckpointDue([3, 3, 3, 3, 3, 2].map(phase => ({ phase })), 8)).toBe(false);
});

test('the front row keeps pace with the group behind a walking courier (no 94 % front row)', async () => {
  const { l8FollowerPace } = await import('../../../src/levels/L8/LevelEightZoo');
  const { planPace } = await import('../../../src/sim/followers/pace');
  // Passive threat route: courier 4.05 m/s; the rows beyond 5 m walk the 4.8 base, the front row 3 m behind her is capped.
  const back = planPace(l8FollowerPace, 0.5, 4.05, 8),
    front = planPace(l8FollowerPace, 2.5, 4.05, 3);
  expect(back).toBeCloseTo(4.8, 5);
  expect(front / back).toBeGreaterThanOrEqual(0.95);
  // Still no sprint past her: the front row stays below 1.2x her pace.
  expect(front).toBeLessThan(4.05 * 1.2);
});
