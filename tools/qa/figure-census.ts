/** Which figure draws every infected of a level: the scripted bot plays it natively against the level's registered crowd cast.
 * Exits 1 when a spawned role or look has no figure of its own and would wear the runner's body.
 *   npm run qa:figures -- [L3 L9 ...]   (about 10 s per level)
 * With --film it also says which looks the old figures still draw in the film build on QA, most frequent first, and why. Told, never a failure. */
import '../../src/levels/install';
import { levelPackages } from '../../src/sim/level/levelRegistry';
import { runLevel } from '../sim-runner/levels';
import { CrowdView } from '../../src/render/CrowdView';
import { crowdBakeId, usesCivilianBody } from '../../src/render/crowdModels';
import { crowdModelOf } from '../../src/render/npc/civilian/shared';
import { crowdDefinitions } from '../../src/render/crowd/shared';
import { viewConfigOf } from '../../src/presentation/levelPresentation';
import { served, whyOld } from './filmState';
import type { SimWorld } from '../../src/sim/root/SimWorld';

type Definition = ReturnType<typeof crowdDefinitions>[number];
/** The parts of CrowdView that pick a figure, without its scene. */
interface Cast {
  definitions: Map<string, Definition>;
  unregistered: Set<string>;
  figureKey(e: unknown): string;
  registerDefinitions(definitions: Definition[], roles: ReadonlySet<string>): void;
  castRoles(models: Set<string>, animals: string[], all: Definition[], regular: boolean): Set<string>;
}
function castOf(world: SimWorld): Cast {
  const crowd = viewConfigOf(world).crowd,
    entities = [...world.entities.iterate()];
  const cast = Object.create(CrowdView.prototype) as Cast;
  const own = { world, crowd, low: true, modelAliases: new Map(), definitions: new Map(), unregistered: new Set() };
  for (const [name, value] of Object.entries(own)) Object.defineProperty(cast, name, { value });
  const models = new Set(
    entities.flatMap(e =>
      e.civilian?.schedule && !e.civilian.pet && !e.civilian.enclosureAnimal && e.civilian.model ? [e.civilian.model] : [],
    ),
  );
  for (const look of crowd.castLooks) if (look.startsWith('npc.')) models.add(look);
  const animals = [...new Set(entities.flatMap(e => (e.civilian?.enclosureAnimal ? [e.civilian.enclosureAnimal] : [])))];
  const all = crowdDefinitions(models, animals),
    roles = cast.castRoles(models, animals, all, crowd.regularInfectedCast);
  cast.registerDefinitions(
    crowd.castOnly || crowd.regularInfectedCast ? all.filter(def => roles.has(def.id) || roles.has(def.asset)) : all,
    roles,
  );
  return cast;
}

const film = process.argv.includes('--film'),
  given = film ? served() : undefined,
  asked = process.argv.slice(2).filter(argument => !argument.startsWith('--')),
  levels = levelPackages()
    .map(level => level.id)
    .filter(id => !asked.length || asked.includes(id));
let failed = false;
for (const level of levels) {
  let cast: Cast | undefined,
    tick = 0;
  const drawn = new Map<string, Set<number>>(),
    old = new Map<string, Set<number>>(),
    fresh = new Map<string, Set<number>>();
  const report = await runLevel(level, 'complete', 1, undefined, 'auto', undefined, undefined, 0, {
    quality: 'high',
    onTick: (world: SimWorld) => {
      cast ??= castOf(world);
      if (tick++ % 15) return;
      for (const e of world.entities.iterate()) {
        if (e.hidden || e.infected?.hidden || e.escort || e.civilian?.pet) continue;
        const person = (e.civilian && !e.civilian.enclosureAnimal) || usesCivilianBody(e) ? crowdModelOf(e) : null;
        if (!person && !e.infected && !e.civilian?.enclosureAnimal) continue;
        const figure = person ?? crowdBakeId(cast.definitions.get(cast.figureKey(e))!);
        (drawn.get(figure) ?? drawn.set(figure, new Set()).get(figure)!).add(e.id);
        // Animals have figures of their own, outside the table.
        if (!film || e.civilian?.enclosureAnimal || (!person && /dog|lion|gorilla|elephant|zebra|flamingo|monkey/.test(figure))) continue;
        const key = person ? '' : cast.figureKey(e),
          look = person ?? cast.definitions.get(key)?.asset ?? key,
          why = whyOld(look, e.id, given),
          name = `${e.infected ? 'infected' : 'healthy '} ${look}${why ? ` (${why})` : ''}`,
          group = why ? old : fresh;
        (group.get(name) ?? group.set(name, new Set()).get(name)!).add(e.id);
      }
    },
  });
  const missing = [...(cast?.unregistered ?? [])];
  if (missing.length || !drawn.size) failed = true;
  console.log(
    `${level} ${report.outcome}: ${[...drawn]
      .sort()
      .map(([figure, ids]) => `${figure} ${ids.size}`)
      .join(', ')}`,
  );
  if (film) {
    const bodies = (group: typeof old) => [...group.values()].reduce((sum, ids) => sum + ids.size, 0);
    console.log(`${level} old figures: ${old.size} looks, ${bodies(old)} bodies; new: ${fresh.size} looks, ${bodies(fresh)} bodies`);
    for (const [name, ids] of [...old].sort((a, b) => b[1].size - a[1].size)) console.log(`  ${String(ids.size).padStart(4)} ${name}`);
  }
  if (missing.length) console.log(`${level} NO FIGURE REGISTERED: ${missing.join(', ')}`);
}
process.exit(failed ? 1 : 0);
