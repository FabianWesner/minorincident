import type { EntitySnapshot } from '../../sim/world/types';
import { cureRegions } from './mission';
export type CureRegion = (typeof cureRegions)[number]['id'];
/** Total authored regular Alphas across R3–R6; R7 is a concurrent assault cap. Mega uses a separate identity. */
export const cureAlphaCounts: Record<CureRegion, number> = {
  'crash-outskirts': 0,
  'residential-fringe': 0,
  'industrial-area': 1,
  'military-zone': 2,
  'research-campus': 2,
  'destroyed-corridor': 3,
  'dispersal-complex': 3,
};
export function cureAlphaCap(region: CureRegion): number {
  if (!(region in cureAlphaCounts)) throw new RangeError(`Unknown cure region: ${region}`);
  return cureAlphaCounts[region];
}
/** Entity records (including dead/off-region snapshots) retain the authored encounter ownership. */
export function cureRegularAlphaCount(entities: Iterable<EntitySnapshot>, region: CureRegion): number {
  let count = 0;
  for (const e of entities)
    if (
      e.archetype === 'infected.alpha' &&
      !e.infected?.pursuit &&
      e.infected?.variant !== 'inf.mega-alpha' &&
      e.infected?.encounterRegion === region &&
      (region !== 'dispersal-complex' || e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0)
    )
      count++;
  return count;
}

/** Resident and serialized off-region records share the same authored quota. */
export function* cureAlphaPopulation(world: import('../../sim/root/SimWorld').SimWorld): IterableIterator<EntitySnapshot> {
  yield* world.entities.iterate();
  if (world.systems.chunks) yield* world.systems.chunks.inactiveEntities();
}
