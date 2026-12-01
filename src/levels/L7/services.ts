/** The L7 world services (encounters, departure) that exist before the Mission; a fixture may attach either by hand. */
import type { LevelWorldServices, SnapshotSeam } from '../../sim/missions/level';
import type { LevelSevenEncounters } from './LevelSevenEncounters';
import type { LevelSevenDeparture } from './LevelSevenDeparture';
import type { SimWorld } from '../../sim/world/SimWorld';

export class L7Services implements LevelWorldServices {
  encounters: LevelSevenEncounters | null = null;
  departure: LevelSevenDeparture | null = null;
  seams(): Record<string, SnapshotSeam> {
    return { ...(this.encounters ? { l7Encounters: this.encounters } : {}), ...(this.departure ? { l7Departure: this.departure } : {}) };
  }
  stateSnapshot(): Record<string, unknown> {
    return {
      ...(this.encounters ? { l7: structuredClone(this.encounters.state) } : {}),
      ...(this.departure ? { l7Departure: structuredClone(this.departure.state) } : {}),
    };
  }
}

/** The world's L7 services, created on first use. */
export function l7Services(world: SimWorld): L7Services {
  const existing = world.levelServices.L7;
  if (existing instanceof L7Services) return existing;
  return (world.levelServices.L7 = new L7Services());
}

/** The L7 encounter director of a world (null without L7 services). */
export function l7EncountersOf(world: SimWorld): LevelSevenEncounters | null {
  const s = world.levelServices.L7;
  return s instanceof L7Services ? s.encounters : null;
}

/** The L7 departure of a world (null without L7 services). */
export function l7DepartureOf(world: SimWorld): LevelSevenDeparture | null {
  const s = world.levelServices.L7;
  return s instanceof L7Services ? s.departure : null;
}
