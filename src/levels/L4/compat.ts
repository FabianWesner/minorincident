/** Compatibility accessor `mission.l4` (see ../missionCompat.ts). */
import type { LevelFourWar } from '../../sim/missions/LevelFourWar';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l4: LevelFourWar | null;
  }
}
defineMissionCompat('l4', 'L4');
