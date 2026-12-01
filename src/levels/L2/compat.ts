/** Compatibility accessor `mission.l2` (see ../missionCompat.ts). */
import type { LevelTwoRescue } from '../../sim/missions/LevelTwoRescue';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l2: LevelTwoRescue | null;
  }
}
defineMissionCompat('l2', 'L2');
