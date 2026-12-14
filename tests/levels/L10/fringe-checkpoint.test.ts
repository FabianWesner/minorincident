import { expect, test } from 'vitest';
import { cure } from '../../../src/levels/L10/district';
import { cureFringeCheckpoint } from '../../../src/levels/L10/data/story';
import { cureCheckpoints } from '../../../src/levels/L10/mission';

/** Length along a polyline up to its point nearest `p`, the total length and the distance from `p` to it. */
function along(route: readonly (readonly [number, number])[], p: { x: number; z: number }) {
  let total = 0,
    best = { d: Infinity, at: 0 };
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1],
      [bx, bz] = route[i],
      len = Math.hypot(bx - ax, bz - az),
      t = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.z - az) * (bz - az)) / (len * len))),
      d = Math.hypot(p.x - ax - t * (bx - ax), p.z - az - t * (bz - az));
    if (d < best.d) best = { d, at: total + t * len };
    total += len;
  }
  return { ...best, total };
}

// g-headless-qa / orchestrator 2026-12-13: a death near the end of the residential fringe cost a ~430 m walk back.
test('L10 fringe checkpoint sits on the residential route, about halfway between its two region checkpoints', () => {
  const region = cure.regions.find(r => r.checkpoint === cureFringeCheckpoint.after)!;
  const { d, at, total } = along(region.route, cureFringeCheckpoint.at);
  expect(d).toBeLessThan(0.5);
  expect(at / total).toBeGreaterThan(0.4);
  expect(at / total).toBeLessThan(0.6);
  expect(cureFringeCheckpoint.at.x).toBe(cureFringeCheckpoint.x);
  expect(cureCheckpoints).toContain(cureFringeCheckpoint.id);
  // Appended last: existing checkpoint ids keep their order for saves.
  expect(cureCheckpoints.at(-1)).toBe(cureFringeCheckpoint.id);
});
