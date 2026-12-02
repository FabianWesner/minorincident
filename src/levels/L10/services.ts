/** The L10 world services that exist before the Mission (the encounter director). */
import type { LevelWorldServices, SnapshotSeam } from '../../sim/level/level';
import type { LevelTenEncounters } from './LevelTenEncounters';
import type { SimWorld } from '../../sim/root/SimWorld';

export class L10Services implements LevelWorldServices {
  encounters: LevelTenEncounters | null = null;
  pursuit: SnapshotSeam | null = null;
  seams(): Record<string, SnapshotSeam> {
    return {
      ...(this.encounters ? { l10Encounters: this.encounters } : {}),
      ...(this.pursuit ? { megaPursuit: this.pursuit } : {}),
    };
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

/** The L10 encounter director of a world (null without L10 services). */
export function l10EncountersOf(world: SimWorld): LevelTenEncounters | null {
  const s = world.levelServices.L10;
  return s instanceof L10Services ? s.encounters : null;
}
