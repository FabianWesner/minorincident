const cureScene = { console: 'cure-console', crash: 'cure-crash' } as const;
/** Exposes the authored geometry and controllers needed by Scene Lab through the level package. */
import { cure } from './district';
import { curePursuitRoute } from './district';
import { levelTenMission } from './mission';
import { l10Of } from './access';
import { cureReached } from './CureFront';
import { cureEncounters } from './encounters';
import { cureEncounterSlots } from './encounters';
import { cureEncounterSpot } from './encounters';
export const labTools = {
  'cure-scene-ids': cureScene,
  'cure-district': cure,
  'cure-pursuit-route': curePursuitRoute,
  'cure-mission': levelTenMission,
  'cure-controller': l10Of,
  'cure-reached': cureReached,
  'cure-encounters': cureEncounters,
  'cure-encounter-slots': cureEncounterSlots,
  'cure-encounter-spot': cureEncounterSpot,
};
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'cure-scene-ids': typeof cureScene;
    'cure-district': typeof cure;
    'cure-pursuit-route': typeof curePursuitRoute;
    'cure-mission': typeof levelTenMission;
    'cure-controller': typeof l10Of;
    'cure-reached': typeof cureReached;
    'cure-encounters': typeof cureEncounters;
    'cure-encounter-slots': typeof cureEncounterSlots;
    'cure-encounter-spot': typeof cureEncounterSpot;
  }
}
