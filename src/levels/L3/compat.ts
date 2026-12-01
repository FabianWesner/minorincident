/** Compatibility accessor `mission.l3` (see ../missionCompat.ts). */
import type { LevelThreeCollapse } from '../../sim/missions/LevelThreeCollapse';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l3: LevelThreeCollapse | null;
  }
}
defineMissionCompat('l3', 'L3');
