/** Builds a level's cast group from the people of its story: who somebody is, and whose figures have to be there. */
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { CastPresentation } from './levelPresentation';

export interface StoryPerson {
  readonly look: string;
  matches(world: SimWorld, entity: EntitySnapshot): boolean;
}

/** `first`: looks that stand around the courier at once when this checkpoint is entered. `soon`: looks to load right after the opening. */
export function storyCast(people: readonly StoryPerson[], first?: (world: SimWorld) => readonly string[], soon: readonly string[] = []): CastPresentation {
  const named = people.map(({ look }) => ({ look }));
  return {
    identity: (world, entity) => people.find(person => person.matches(world, entity))?.look,
    looks: world => [...named, ...(first?.(world) ?? []).map(look => ({ look, first: true })), ...soon.map(look => ({ look, soon: true }))],
  };
}
