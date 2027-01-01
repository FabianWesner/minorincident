/**
 * QA 2026-12-31: seen with her own eyes, the crowd of the station attack came into being on the open street in front of the gate,
 * and residents of the avenues 5 m from her. Whoever arrives is hidden from where she stands, whichever way she looks; the fight
 * at the station is as close to her as before.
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
    const onTick = (w: SimWorld) => {
      arrivals.look(w);
      const s = w.systems.missions!.state.l3!,
        her = w.entities.get(1)!.transform;
      if (s.attackAt)
        for (const e of w.systems.infected!.active)
          if (e.health.current > 0 && !e.hidden && Math.hypot(e.transform.x - her.x, e.transform.z - her.z) < near.m)
            near.afterS = Math.min(near.afterS, (w.tick - s.attackAt) / 60);
    };
    await runLevel('L3', 'complete', 1, how === 'fights' ? 600 : 90, 'auto', undefined, undefined, 0, {
      onTick,
      passive: how !== 'fights',
    });
    expect(arrivals.come.filter(a => a.infected).length).toBeGreaterThan(60);
    expect(inSight(arrivals.come)).toEqual([]);
    expect(inSight(arrivals.gone.filter(a => a.infected))).toEqual([]);
    expect(near.afterS, 'the first within 6 m, seconds after the alarm').toBeLessThanOrEqual(10);
  },
  400_000,
);
