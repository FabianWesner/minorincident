// Renew after a cast or encounter change with SIM_SLOTS=4 sh tools/sim-lock.sh node --import tsx tools/filmmotion/crowd/opening.mts
// First entry into the street renderer's 26 m admission radius, with 6 m for shadows and turns.
import '../../../src/levels/install';
import { writeFileSync } from 'node:fs';
import { levelPackages } from '../../../src/sim/level/levelRegistry';
import { runLevel } from '../../sim-runner/levels';
import { identityOf } from './street/appear';
import { registeredCast } from '../../qa/registeredCast';
import { lookModelOf } from '../../../src/render/npc/civilian/shared';
import { figureTable } from '../../../src/render/characters/film/figureTable';

const times: Record<string, Record<string, number>> = {};
for (const { id } of levelPackages()) {
  const level = (times[id] = {} as Record<string, number>);
  for (const seed of [1, 2, 3]) {
    let cast: ReturnType<typeof registeredCast> | undefined;
    const run = await runLevel(id, 'complete', seed, 120, 'auto', undefined, undefined, 0, {
      quality: 'high',
      onTick(world) {
        cast ??= registeredCast(world);
        const here = world.entities.get(1)?.transform;
        if (!here) return;
        for (const e of world.entities.iterate()) {
          if (e.hidden || e.infected?.hidden || e.civilian?.pet || e.civilian?.enclosureAnimal) continue;
          if (!e.companion && Math.hypot(e.transform.x - here.x, e.transform.z - here.z) > 32) continue;
          const look = identityOf(world, e) ?? lookModelOf(e) ?? (e.infected ? cast.definitions.get(cast.figureKey(e))?.asset : undefined);
          const entry = look && figureTable[look];
          if (!entry) continue;
          const choices = [entry, ...(entry.also ?? [])];
          const pair = choices[e.id % choices.length];
          const file = e.infected && pair.turned ? pair.turned : pair.file;
          level[file] = Math.min(level[file] ?? Infinity, world.tick);
        }
      },
    });
    if (run.outcome === 'load-error') throw Error(JSON.stringify(run.blocker));
    console.log(id, seed, run.outcome, Object.keys(level).length);
  }
}
writeFileSync(new URL('./street/opening.json', import.meta.url), JSON.stringify(times, null, 2) + '\n');
