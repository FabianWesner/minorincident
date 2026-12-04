import { applyFixtureCamera } from './labCamera';
import { sampleMega, megaReport, megaReference, updateFixtureCampaign } from './labProbes';
/** Exposes the level's simulation and Scene Lab tools through its package capabilities. */
import { cure, curePursuitRoute } from './district';
import { levelTenMission } from './mission';
import { l10Of } from './access';
import { cureReached } from './CureFront';
import { cureEncounters } from './encounters';
import { cureEncounterSlots } from './encounters';
import { cureEncounterSpot } from './encounters';
import { cureScene, setupFixture, encounterTool, sampleCure } from './labFixtures';
export const labTools = {
  'scene-fixture-camera': applyFixtureCamera,
  'scene-fixture-campaign': updateFixtureCampaign,
  'scene-mega-sample': sampleMega,
  'scene-mega-report': megaReport,
  'scene-mega-reference': megaReference,
  'cure-scene-ids': cureScene,
  'cure-district': cure,
  'cure-pursuit-route': curePursuitRoute,
  'cure-mission': levelTenMission,
  'cure-controller': l10Of,
  'cure-reached': cureReached,
  'cure-encounters': cureEncounters,
  'cure-encounter-slots': cureEncounterSlots,
  'cure-encounter-spot': cureEncounterSpot,
  'fixture-finale': setupFixture,
  'scene-cure-sample': sampleCure,
  'scene-encounter': encounterTool,
};
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'scene-fixture-camera': typeof applyFixtureCamera;
    'scene-fixture-campaign': typeof updateFixtureCampaign;
    'scene-mega-sample': typeof sampleMega;
    'scene-mega-report': typeof megaReport;
    'scene-mega-reference': typeof megaReference;
    'cure-scene-ids': typeof cureScene;
    'cure-district': typeof cure;
    'cure-pursuit-route': typeof curePursuitRoute;
    'cure-mission': typeof levelTenMission;
    'cure-controller': typeof l10Of;
    'cure-reached': typeof cureReached;
    'cure-encounters': typeof cureEncounters;
    'cure-encounter-slots': typeof cureEncounterSlots;
    'cure-encounter-spot': typeof cureEncounterSpot;
    'fixture-finale': typeof setupFixture;
    'scene-cure-sample': typeof sampleCure;
    'scene-encounter': typeof encounterTool;
  }
}
