/** Compatibility accessors `world.l7Encounters` and `world.l7Departure` over the L7 world services (see ../missionCompat.ts). */
import { SimWorld } from '../../sim/world/SimWorld';
import type { LevelSevenEncounters } from '../../sim/missions/LevelSevenEncounters';
import type { LevelSevenDeparture } from '../../sim/missions/LevelSevenDeparture';
import { L7Services, l7Services } from './services';

declare module '../../sim/world/SimWorld' {
  interface SimWorld {
    l7Encounters: LevelSevenEncounters | null;
    l7Departure: LevelSevenDeparture | null;
  }
}
for (const [name, key] of [
  ['l7Encounters', 'encounters'],
  ['l7Departure', 'departure'],
] as const)
  Object.defineProperty(SimWorld.prototype, name, {
    configurable: true,
    get(this: SimWorld) {
      const s = this.levelServices.L7;
      return s instanceof L7Services ? s[key] : null;
    },
    set(this: SimWorld, value: LevelSevenEncounters & LevelSevenDeparture) {
      if (value || this.levelServices.L7) l7Services(this)[key] = value;
    },
  });
