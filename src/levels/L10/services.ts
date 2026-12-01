/** The L10 world services that exist before the Mission (the encounter director). */
import type { LevelWorldServices, SnapshotSeam } from '../../sim/missions/level';
import type { LevelTenEncounters } from '../../sim/missions/LevelTenEncounters';
import type { SimWorld } from '../../sim/world/SimWorld';

export class L10Services implements LevelWorldServices {
  encounters: LevelTenEncounters | null = null;
  seams(): Record<string, SnapshotSeam> {
    return this.encounters ? { l10Encounters: this.encounters } : {};
  }
  stateSnapshot(): Record<string, unknown> {
    return {};
  }
}

/** The world's L10 services, created on first use. */
export function l10Services(world: SimWorld): L10Services {
  const existing = world.levelServices.L10;
  if (existing instanceof L10Services) return existing;
  return (world.levelServices.L10 = new L10Services());
}
