/**
 * QA 2026-12-31: seen with her own eyes, people of the market ambush came into being 10 to 14 m before her: the place was only
 * outside the picture of the game. Whoever arrives is hidden from where she stands, whichever way she looks, and the fight is as
 * close to her as before.
 */
import { expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { runLevel } from '../../../tools/sim-runner/levels';
import { inSight, watchArrivals } from '../../helpers/arrivals';

test.each(['fights', 'never strikes'])(
  'nobody comes into being in sight of her, and no infected vanishes: she %s',
  async how => {
    const arrivals = watchArrivals(),
      near = { afterS: Infinity, m: 6 };
    let ambush = 0;
    const onTick = (w: SimWorld) => {
      arrivals.look(w);
      const s = w.systems.missions!.state.l2!,
        her = w.entities.get(1)!.transform;
      ambush = Math.max(ambush, s.ambushIds.length);
      if (s.doorsOpenAt)
        for (const e of w.systems.infected!.active)
          if (e.health.current > 0 && !e.hidden && Math.hypot(e.transform.x - her.x, e.transform.z - her.z) < near.m)
            near.afterS = Math.min(near.afterS, (w.tick - s.doorsOpenAt) / 60);
    };
    await runLevel('L2', 'complete', 1, 300, 'auto', undefined, undefined, 0, { onTick, passive: how !== 'fights' });
    expect(ambush).toBe(24);
    expect(inSight(arrivals.come)).toEqual([]);
    expect(inSight(arrivals.gone.filter(a => a.infected))).toEqual([]);
    expect(near.afterS, 'the first within 6 m, seconds after the doors open').toBeLessThanOrEqual(12);
  },
  400_000,
);
