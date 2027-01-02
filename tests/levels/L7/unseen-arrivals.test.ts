/**
 * QA 2027-01-01: in Behind and Eyes the street packs came into being in the open street, up to 22 in one run and as near as 8 m.
 * They were only outside the picture of the game. Whoever is to come where she could see it, whichever way she looks, comes
 * round the next corner or from far away instead; and all of them still come. That alone left the first street empty (5 instead
 * of 41 within 40 m after 20 s), so most of its packs stand about there from the first tick.
 */
import { expect, test } from 'vitest';
import { l7DepartureOf, l7EncountersOf } from '../../../src/levels/L7/services';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { runLevel } from '../../../tools/sim-runner/levels';
import { inSight, watchArrivals } from '../../helpers/arrivals';

const nearHer = (w: SimWorld, m: number) => {
  const her = w.entities.get(1)!.transform;
  return w.systems.infected!.active.filter(e => e.health.current > 0 && Math.hypot(e.transform.x - her.x, e.transform.z - her.z) < m)
    .length;
};

test('the packs of the street come unseen and in full, and who is before the bus is not set aside in one jump', async () => {
  const arrivals = watchArrivals(),
    close = { ticks: 0, sum: 0 };
  let regulars = 0,
    alphas = 0,
    queued = 0;
  await runLevel('L7', 'complete', 3, 300, 'auto', undefined, undefined, 0, {
    onTick: w => {
      arrivals.look(w);
      const { arrivals: came } = l7EncountersOf(w)!.state;
      alphas = came.filter(a => a.alpha).length;
      regulars = came.length - alphas;
      queued = w.systems.infected!.director.queue.length;
      if (l7DepartureOf(w)!.cinematic) return;
      close.ticks++;
      close.sum += nearHer(w, 20);
    },
  });
  console.log('[l7-unseen]', { regulars, alphas, queued, within20m: close.sum / close.ticks });
  expect(inSight(arrivals.come)).toEqual([]);
  expect(inSight(arrivals.gone)).toEqual([]);
  expect(regulars, 'the authored packs').toBeGreaterThanOrEqual(560);
  expect(alphas).toBeGreaterThanOrEqual(14);
  expect(close.sum / close.ticks, 'within 20 m of her, on average').toBeGreaterThan(4);
}, 400_000);

test('the first street is full of them, in the mean of six runs', async () => {
  const seeds = [1, 2, 3, 4, 5, 6],
    within40m = { 20: 0, 30: 0 };
  for (const seed of seeds)
    await runLevel('L7', 'complete', seed, 31, 'auto', undefined, undefined, 0, {
      onTick: w => {
        for (const at of [20, 30] as const) if (w.tick === at * 60) within40m[at] += nearHer(w, 40) / seeds.length;
      },
    });
  console.log('[l7-first-street]', within40m);
  // 41 and 34 when they came into being in plain sight; at least 85 % of that.
  expect(within40m[20], 'after 20 s').toBeGreaterThanOrEqual(35);
  expect(within40m[30], 'after 30 s').toBeGreaterThanOrEqual(29);
}, 400_000);
