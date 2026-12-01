/** Compatibility accessor `mission.l9` (see ../missionCompat.ts). */
import type { LevelNineCrash } from './LevelNineCrash';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l9: LevelNineCrash | null;
  }
}
defineMissionCompat('l9', 'L9');
