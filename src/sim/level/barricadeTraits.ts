import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** Archetype behavior supplied by the active level package. */
export function isServiceGate(world: SimWorld, entity: EntitySnapshot | undefined): entity is EntitySnapshot {
  return !!entity && !!world.level?.barricadeArchetypes?.[entity.archetype]?.serviceGate;
}
