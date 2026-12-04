import { performanceScenes } from './performanceFixture';
import type { LevelSceneSpec, LabLayoutRules } from '../../sim/level/labFixture';
import { setupFixture } from './labFixtures';
/** Exposes the authored geometry and controllers needed by Scene Lab through the level package. */
import { poseMetroShutter } from './metroShutter';
import { l5Of } from './access';
export const labTools = {
  'performance-scenes': performanceScenes,
  'fixture-aftermath': setupFixture,
  'scene-shutter-pose': poseMetroShutter,
  'fair-controller': l5Of,
};
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'fixture-aftermath': typeof setupFixture;
    'scene-shutter-pose': typeof poseMetroShutter;
    'fair-controller': typeof l5Of;
  }
}

export const labLayout = (spec: LevelSceneSpec): Partial<LabLayoutRules> => ({ allAnchors: !!spec.l5Aftermath });
