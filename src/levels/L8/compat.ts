/** Compatibility accessor `mission.l8` (see ../missionCompat.ts). */
import type { LevelEightZoo } from '../../sim/missions/LevelEightZoo';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l8: LevelEightZoo | null;
  }
}
defineMissionCompat('l8', 'L8');
