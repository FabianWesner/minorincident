/** Exposes the authored geometry and controllers needed by Scene Lab through the level package. */
import { levelNineMission } from './mission';
import { l9Of } from './access';
export const labTools = { 'crossing-mission': levelNineMission, 'crossing-controller': l9Of };
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'crossing-mission': typeof levelNineMission;
    'crossing-controller': typeof l9Of;
  }
}
