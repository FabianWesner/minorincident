/** Compatibility accessor `mission.l6` (see ../missionCompat.ts). */
import type { LevelSixSubway } from './LevelSixSubway';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l6: LevelSixSubway | null;
  }
}
defineMissionCompat('l6', 'L6');
