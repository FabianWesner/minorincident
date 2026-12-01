/** Compatibility accessors `mission.l10` and `world.l10Encounters` (see ../missionCompat.ts). */
import { SimWorld } from '../../sim/world/SimWorld';
import type { LevelTenEncounters } from '../../sim/missions/LevelTenEncounters';
import { L10Services, l10Services } from './services';
import type { LevelTenFinale } from '../../sim/missions/LevelTenFinale';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/world/SimWorld' {
  interface SimWorld {
    l10Encounters: LevelTenEncounters | null;
  }
}
declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l10: LevelTenFinale | null;
  }
}
defineMissionCompat('l10', 'L10');
Object.defineProperty(SimWorld.prototype, 'l10Encounters', {
  configurable: true,
  get(this: SimWorld) {
    const s = this.levelServices.L10;
    return s instanceof L10Services ? s.encounters : null;
  },
  set(this: SimWorld, value: LevelTenEncounters | null) {
    if (value || this.levelServices.L10) l10Services(this).encounters = value;
  },
});
