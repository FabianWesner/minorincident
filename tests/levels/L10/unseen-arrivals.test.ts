import { expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { l10EncountersOf } from '../../../src/levels/L10/services';
import { runLevel } from '../../../tools/sim-runner/levels';
import { inSight, watchArrivals, type Arrival } from '../../helpers/arrivals';

test.each([1, 2])(
  'whoever comes for her on the way to the cure comes unseen, and nobody vanishes before her eyes (seed %i)',
  async seed => {
    const arrivals = watchArrivals(),
      come: Arrival[] = [],
      gone: Arrival[] = [];
    const placedM = new Map<string, number>(),
      metBy = new Set<string>();
    let seenCome = 0,
      seenGone = 0,
      down = false,
      overpassM: number | undefined;
    const report = await runLevel('L10', 'complete', seed, 1500, 'auto', undefined, undefined, 0, {
      onTick: (w: SimWorld) => {
        arrivals.look(w);
        const { states } = w.systems.missions!.state,
          her = w.entities.get(1)!;
        // A retry sets everybody down behind a dark screen; the cure is a film with cuts; the Mega breaks into the last fight.
        const staged = (a: Arrival) =>
          down || states['cure-released'] || (states['mega-arrived'] && w.entities.get(a.id)?.infected?.pursuit) || (a.jumpM ?? 9) < 3;
        come.push(...arrivals.come.slice(seenCome).filter(a => !staged(a)));
        gone.push(...arrivals.gone.slice(seenGone).filter(a => !staged(a)));
        seenCome = arrivals.come.length;
        seenGone = arrivals.gone.length;
        if (states['l10-overpass-mega'] && overpassM === undefined) {
          const mega = w.entities.get(w.systems.missions!.state.actors['l10-overpass-stunt'])!.transform;
          overpassM = Math.hypot(mega.x - her.transform.x, mega.z - her.transform.z);
        }
        for (const [key, id] of Object.entries(l10EncountersOf(w)?.state.spawned ?? {})) {
          const e = key.startsWith('crash-bend:') || key.startsWith('crash-pair:') ? w.entities.get(id) : undefined;
          if (!e || (placedM.has(key) && metBy.has(key))) continue;
          const off = Math.hypot(e.transform.x - her.transform.x, e.transform.z - her.transform.z);
          if (!placedM.has(key)) placedM.set(key, off);
          if (off < 20) metBy.add(key);
        }
        down = her.health.current <= 0;
      },
    });
    expect(report.completed).toBe(true);
    expect(placedM.size, 'the first street').toBe(5);
    expect(Math.min(...placedM.values()), 'they stand there before she can see them').toBeGreaterThan(90);
    expect(metBy.size, 'and go for her').toBeGreaterThanOrEqual(4);
    expect(overpassM, 'the Mega waits at the overpass and goes for her there').toBeLessThan(10);
    expect(come.filter(a => a.infected).length).toBeGreaterThan(100);
    expect(inSight(come), 'come in sight').toEqual([]);
    expect(inSight(gone), 'gone in sight').toEqual([]);
  },
  600_000,
);
