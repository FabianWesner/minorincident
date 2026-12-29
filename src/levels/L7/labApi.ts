import { setupFixture } from './labFixtures';
/** Exposes the authored geometry and controllers needed by Scene Lab through the level package. */
import { LevelSevenEncounters } from './LevelSevenEncounters';
import { LevelSevenDeparture } from './LevelSevenDeparture';
import { l7DepartureOf } from './services';
import { l7Services } from './services';
export const labTools = {
  'fixture-night-group': setupFixture,
  'night-encounters': LevelSevenEncounters,
  'night-departure': LevelSevenDeparture,
  'night-departure-service': l7DepartureOf,
  'night-services': l7Services,
};
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'fixture-night-group': typeof setupFixture;
    'night-encounters': typeof LevelSevenEncounters;
    'night-departure': typeof LevelSevenDeparture;
    'night-departure-service': typeof l7DepartureOf;
    'night-services': typeof l7Services;
  }
}
