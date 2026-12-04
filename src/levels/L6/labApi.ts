import type { TimedAudioCue } from '../../data/audioCues';
const twistAccents = (level: string): TimedAudioCue[] => (level === 'L6' ? [{ cue: 'stinger.dawn', time: 2.8 }] : []);
import { performanceScenes } from './performanceFixture';
import type { LevelSceneSpec, LabLayoutRules } from '../../sim/level/labFixture';
import { setupFixture } from './labFixtures';
/** Exposes the level-owned Scene Lab fixture through the level package. */
export const labTools = { 'twist-accents': twistAccents, 'performance-scenes': performanceScenes, 'fixture-subway': setupFixture };
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'twist-accents': typeof twistAccents;
    'fixture-subway': typeof setupFixture;
  }
}

export const labLayout = (spec: LevelSceneSpec): Partial<LabLayoutRules> => ({
  fullColliders: !!spec.l6Subway,
  allAnchors: !!spec.l6Subway,
  sourceLights: !!spec.l6Subway,
  preserveLights: !!spec.l6Subway,
  roomDistricts: ['D-SUBWAY'],
});
