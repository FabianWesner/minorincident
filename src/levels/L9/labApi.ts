import { installVehicleDurability } from './durability';
/** Exposes the level's simulation and Scene Lab tools through its package capabilities. */
import { crossingScene, setupFixture } from './labFixtures';
import { levelNineMission } from './mission';
import { l9Of } from './access';
export const labTools = {
  'vehicle-durability': installVehicleDurability,
  'crossing-scene-ids': crossingScene,
  'crossing-mission': levelNineMission,
  'crossing-controller': l9Of,
  'fixture-crossing': setupFixture,
};
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'vehicle-durability': typeof installVehicleDurability;
    'crossing-scene-ids': typeof crossingScene;
    'crossing-mission': typeof levelNineMission;
    'crossing-controller': typeof l9Of;
    'fixture-crossing': typeof setupFixture;
  }
}
