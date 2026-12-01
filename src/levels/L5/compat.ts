/** Compatibility accessor `mission.l5` (see ../missionCompat.ts). */
import type { LevelFiveAftermath } from '../../sim/missions/LevelFiveAftermath';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l5: LevelFiveAftermath | null;
  }
}
defineMissionCompat('l5', 'L5');
