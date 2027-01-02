import { expect, test } from 'vitest';
import { l9Of } from '../../../src/levels/L9/access';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { watchArrivals } from '../../helpers/arrivals';
import { runLevel } from '../../../tools/sim-runner/levels';

test.each([1, 2])(
  'nobody appears before her eyes; the Mega comes and goes unseen and never runs faster than a metre a tick or through a wall (seed %i)',
  async seed => {
    let last: { tick: number; x: number; z: number } | undefined,
      sightings = 0,
      fastest = 0;
    const arrivals = watchArrivals();
    let known = 0,
      /** Ticks of the first glimpse in which the Mega is before her eyes, so near ahead that the view from above has it too. */
      glimpsed = 0;
    const seen: string[] = [],
      walls: string[] = [];
    await runLevel('L9', 'complete', seed, 900, 'auto', undefined, undefined, 0, {
      onTick: (w: SimWorld) => {
        const level = l9Of(w.systems.missions)!,
          mega = w.entities.get(level.driving.state.megaId);
        arrivals.look(w);
        // Within 4 m of her somebody leaps onto the APC or is shaken off it; the crash sets everybody down in its film.
        if (level.state.phase === 'driving')
          for (const a of arrivals.come.slice(known))
            if (a.seen && a.off > 4) seen.push(`${a.kind} ${(a.tick / 60).toFixed(1)} s, ${a.off.toFixed(0)} m from her`);
        known = arrivals.come.length;
        const { glimpse } = level.driving.state,
          her = w.entities.get(1)!.transform;
        if (mega && !mega.hidden && glimpse?.startedAt !== undefined && !glimpse.done) {
          const ahead = (mega.transform.x - her.x) * glimpse.dx + (mega.transform.z - her.z) * glimpse.dz;
          if (ahead > 8 && ahead < 24 && !w.systems.infected!.director.hiddenFromHer(mega.transform)) glimpsed++;
        }
        // On the APC and after it the film holds the picture.
        if (!mega || !['driving', 'approach'].includes(level.state.phase) || level.state.megaLandedAt !== undefined) return;
        const { x, y, z } = mega.transform,
          when = `${(w.tick / 60).toFixed(1)} s at ${x.toFixed(0)}, ${z.toFixed(0)}`,
          unwatched = () => w.systems.infected!.director.unwatched({ x, z }, y - 0.7, 4);
        if (mega.hidden) {
          if (last && !unwatched()) seen.push(`gone ${when}`);
          last = undefined;
          return;
        }
        if (!last) {
          sightings++;
          if (!unwatched()) seen.push(`come ${when}`);
        } else fastest = Math.max(fastest, Math.hypot(x - last.x, z - last.z) / (w.tick - last.tick));
        last = { tick: w.tick, x, z };
        if (level.state.phase === 'driving' && !w.solids.clear(mega.transform, mega.combat!.radius, mega.id, false, 1e-8)) walls.push(when);
      },
    });
    expect(sightings, 'three glimpses and the chase to the bridge').toBe(4);
    expect(glimpsed, 'she says "What was that?" of something one has seen: one to two seconds').toBeGreaterThanOrEqual(60);
    expect(glimpsed).toBeLessThanOrEqual(120);
    expect(seen).toEqual([]);
    expect(walls).toEqual([]);
    expect(fastest).toBeLessThanOrEqual(1);
  },
);
