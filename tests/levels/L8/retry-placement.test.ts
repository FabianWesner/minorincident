/** g-l8-globals: retry placement on L8 — the corgi restored inside a shut pen, and the escape-route checkpoint inside the elephant yard. */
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
