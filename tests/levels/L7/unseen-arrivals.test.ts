/**
 * QA 2027-01-01: in Behind and Eyes the street packs came into being in the open street, up to 22 in one run and as near as 8 m.
 * They were only outside the picture of the game. Whoever is to come where she could see it, whichever way she looks, comes
 * round the next corner or from far away instead; and all of them still come.
 */
import { expect, test } from 'vitest';
import { l7DepartureOf, l7EncountersOf } from '../../../src/levels/L7/services';
import { runLevel } from '../../../tools/sim-runner/levels';
import { inSight, watchArrivals } from '../../helpers/arrivals';

test('the packs of the street come unseen and in full, and who is before the bus is not set aside in one jump', async () => {
  const arrivals = watchArrivals(),
    close = { ticks: 0, sum: 0 };
  let regulars = 0,
    alphas = 0,
    queued = 0;
  await runLevel('L7', 'complete', 3, 300, 'auto', undefined, undefined, 0, {
    onTick: w => {
      arrivals.look(w);
      const { arrivals: came } = l7EncountersOf(w)!.state,
        her = w.entities.get(1)!.transform;
      alphas = came.filter(a => a.alpha).length;
      regulars = came.length - alphas;
      queued = w.systems.infected!.director.queue.length;
      if (l7DepartureOf(w)!.cinematic) return;
      close.ticks++;
      for (const e of w.systems.infected!.active)
        if (e.health.current > 0 && Math.hypot(e.transform.x - her.x, e.transform.z - her.z) < 20) close.sum++;
    },
  });
  console.log('[l7-unseen]', { regulars, alphas, queued, within20m: close.sum / close.ticks });
  expect(inSight(arrivals.come)).toEqual([]);
  expect(inSight(arrivals.gone)).toEqual([]);
  expect(regulars, 'the authored packs').toBeGreaterThanOrEqual(560);
  expect(alphas).toBeGreaterThanOrEqual(14);
  expect(close.sum / close.ticks, 'within 20 m of her, on average').toBeGreaterThan(4);
}, 400_000);
