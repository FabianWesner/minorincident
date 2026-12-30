/** The crowd cast a level registers, without a scene: for the figure census and for the cast of the film figures. */
import { CrowdView } from '../../src/render/CrowdView';
import { crowdDefinitions } from '../../src/render/crowd/shared';
import { viewConfigOf } from '../../src/presentation/levelPresentation';
import type { SimWorld } from '../../src/sim/root/SimWorld';

type Definition = ReturnType<typeof crowdDefinitions>[number];
/** The parts of CrowdView that pick a figure, without its scene. */
export interface RegisteredCast {
  definitions: Map<string, Definition>;
  unregistered: Set<string>;
  figureKey(e: unknown): string;
  registerDefinitions(definitions: Definition[], roles: ReadonlySet<string>): void;
  castRoles(models: Set<string>, animals: string[], all: Definition[], regular: boolean): Set<string>;
}
export function registeredCast(world: SimWorld): RegisteredCast {
  const crowd = viewConfigOf(world).crowd,
    entities = [...world.entities.iterate()];
  const cast = Object.create(CrowdView.prototype) as RegisteredCast;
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
