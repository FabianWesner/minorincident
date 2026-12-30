/** Which figure draws every infected of a level: the scripted bot plays it natively against the level's registered crowd cast.
 * Exits 1 when a spawned role or look has no figure of its own and would wear the runner's body, or when the level
 * shows somebody who is not in the cast of its film figures.
 *   npm run qa:figures -- [L3 L9 ...]   (about 10 s per level) */
import '../../src/levels/install';
import { levelPackages } from '../../src/sim/level/levelRegistry';
import { runLevel } from '../sim-runner/levels';
import { crowdBakeId, usesCivilianBody } from '../../src/render/crowdModels';
import { crowdModelOf, lookModelOf } from '../../src/render/npc/civilian/shared';
import { figureTable } from '../../src/render/characters/film/figureTable';
import { looksOf } from '../filmmotion/crowd/street/appear';
import { registeredCast, type RegisteredCast } from './registeredCast';
import type { SimWorld } from '../../src/sim/root/SimWorld';

const asked = process.argv.slice(2),
  levels = levelPackages()
    .map(level => level.id)
    .filter(id => !asked.length || asked.includes(id));
let failed = false;
for (const level of levels) {
  let cast: RegisteredCast | undefined,
    film = new Set<string>(),
    tick = 0;
  const drawn = new Map<string, Set<number>>(),
    unlisted = new Set<string>();
  const report = await runLevel(level, 'complete', 1, undefined, 'auto', undefined, undefined, 0, {
    quality: 'high',
    onTick: (world: SimWorld) => {
      if (!cast) film = looksOf(world, (cast = registeredCast(world)).definitions, figureTable);
      if (tick++ % 15) return;
      for (const e of world.entities.iterate()) {
        if (e.hidden || e.infected?.hidden || e.escort || e.civilian?.pet) continue;
        const person = (e.civilian && !e.civilian.enclosureAnimal) || usesCivilianBody(e) ? crowdModelOf(e) : null;
        if (!person && !e.infected && !e.civilian?.enclosureAnimal) continue;
        const look = lookModelOf(e) ?? (e.infected ? cast.definitions.get(cast.figureKey(e))!.asset : '');
        if (look in figureTable && !film.has(look)) unlisted.add(look);
        const figure = person ?? crowdBakeId(cast.definitions.get(cast.figureKey(e))!);
        (drawn.get(figure) ?? drawn.set(figure, new Set()).get(figure)!).add(e.id);
      }
    },
  });
  const missing = [...(cast?.unregistered ?? [])];
  if (missing.length || unlisted.size || !drawn.size) failed = true;
  console.log(
    `${level} ${report.outcome}: ${[...drawn]
      .sort()
      .map(([figure, ids]) => `${figure} ${ids.size}`)
      .join(', ')}`,
  );
  if (missing.length) console.log(`${level} NO FIGURE REGISTERED: ${missing.join(', ')}`);
  if (unlisted.size) console.log(`${level} NOT IN THE FILM CAST (tools/filmmotion/crowd/street/appear.ts): ${[...unlisted].join(', ')}`);
}
process.exit(failed ? 1 : 0);
