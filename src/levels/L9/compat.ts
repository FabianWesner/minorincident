/** Compatibility accessor `mission.l9` (see ../missionCompat.ts). */
import type { LevelNineCrash } from '../../sim/missions/LevelNineCrash';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l9: LevelNineCrash | null;
  }
}
defineMissionCompat('l9', 'L9');
