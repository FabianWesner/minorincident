/**
 * Level 3's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts).
 */
import type { LevelEventMap } from '../../../sim/missions/events';
import type { LevelAudio } from '../../../audio/levelAudio';

/** The cue each of the level's story events plays. */
const eventCues = {
  'l3.handgun': 'ui.tick',
  'l3.attack': 'vehicle.siren',
  'l3.wave': 'ui.tick',
  'l3.fallback': 'ui.tick',
  'l3.squad-lost': 'ui.tick',
  'l3.segment': 'ui.tick',
  'l3.gunfire': 'ui.tick',
  'l3.crossed': 'stinger.objective',
  'l3.surge': 'ui.tick',
} satisfies Record<LevelEventMap['L3']['type'], string>;

export const levelThreeAudio: LevelAudio = { eventCues };
