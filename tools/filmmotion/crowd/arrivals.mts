// Run from the repository root. Record the earliest visible spawn, including people outside the camera.
import '../../../src/levels/install';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { levelPackages } from '../../../src/sim/level/levelRegistry';
import { runLevel } from '../../sim-runner/levels';
import { registeredCast } from '../../qa/registeredCast';
import { lookModelOf } from '../../../src/render/npc/civilian/shared';
import { figureTable } from '../../../src/render/characters/film/figureTable';

// A scripted trigger can fire ahead of the bot. Reserve explicit looks even
// if no seed reached that branch. Ignore presentation-only files.
function triggers(id: string) {
  const root = 'src/levels/' + id;
  const keys = new Set<string>();
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(json|ts)$/.test(file) || file.startsWith('views')) continue;
    // The cure and epilogue require finishing the finale. Use the bot times
    // with the normal margin for these, retaining triggers in the story itself.
    if (/(?:CuredPeople|Epilogue)\.ts$/.test(file)) continue;
    const code = readFileSync(root + '/' + file, 'utf8');
    for (const [key] of code.matchAll(/(?:npc|inf)\.[\w.-]+/g)) if (figureTable[key]) keys.add(key);
  }
  return [...keys].sort();
}
const times: Record<string, Record<string, Record<string, number>>> = {};
for (const seed of [1, 2, 3])
  for (const { id } of levelPackages()) {
    const level = (times[id] ??= {});
    for (const name of triggers(id)) (level[name] ??= {}).trigger = 0;
    let cast: ReturnType<typeof registeredCast> | undefined;
    const report = await runLevel(id, 'complete', seed, undefined, 'auto', undefined, undefined, 0, {
      quality: 'high',
      onTick(world) {
        cast ??= registeredCast(world);
        for (const e of world.entities.iterate()) {
          if (e.hidden || e.infected?.hidden || e.civilian?.pet || e.civilian?.enclosureAnimal) continue;
          const look = lookModelOf(e) ?? (e.infected ? cast.definitions.get(cast.figureKey(e))?.asset : undefined);
          if (!look || !figureTable[look]) continue;
          const first = (level[look] ??= {});
          const state = e.corpse || e.health.current <= 0 ? 'corpse' : e.infected ? 'infected' : 'healthy';
          first[state] = Math.min(first[state] ?? Infinity, world.tick);
        }
      },
    });
    console.log(id, seed, report.outcome, Object.keys(level).length);
    writeFileSync(
      new URL('./street/arrivals.json', import.meta.url),
      JSON.stringify(
        Object.fromEntries(
          Object.entries(times).map(([id, looks]) => [
            id,
            Object.fromEntries(Object.entries(looks).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
          ]),
        ),
        null,
        2,
      ) + '\n',
    );
  }
