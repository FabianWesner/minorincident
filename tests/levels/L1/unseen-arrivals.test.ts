/** The street groups of the spread are there before she comes: nobody of them comes into being in sight of her, whichever way she looks. */
import { expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { runLevel } from '../../../tools/sim-runner/levels';
import { inSight, watchArrivals } from '../../helpers/arrivals';

test('nobody comes into being in sight of her, and nobody vanishes', async () => {
  const arrivals = watchArrivals(),
    staff = new Set<number>();
  const onTick = (w: SimWorld) => {
    arrivals.look(w);
    for (const id of w.systems.missions!.state.l1!.exitIds) staff.add(id);
  };
  await runLevel('L1', 'complete', 1, 300, 'auto', undefined, undefined, 0, { onTick });
  expect(arrivals.come.filter(a => a.infected).length).toBeGreaterThan(20);
  // The staff come out of the door of the laboratory.
  expect(inSight(arrivals.come.filter(a => !staff.has(a.id)))).toEqual([]);
  // Whoever flees over the edge of the map goes round a corner first.
  expect(inSight(arrivals.gone)).toEqual([]);
}, 400_000);
