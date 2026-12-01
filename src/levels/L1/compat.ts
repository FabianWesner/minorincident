/** Compatibility accessor `mission.l1` (see ../missionCompat.ts). */
import type { LevelOneOutbreak } from './LevelOneOutbreak';
import { defineMissionCompat } from '../missionCompat';

declare module '../../sim/missions/Mission' {
  interface Mission {
    readonly l1: LevelOneOutbreak | null;
  }
}
defineMissionCompat('l1', 'L1');
