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

/** Story floors per objective: the active objective with the highest floor sets the beat. */
const beats: Readonly<Record<string, number>> = {
  forecourt: 0.5,
  car: 0.25,
  'market-route': 0.25,
  'park-route': 0.25,
  'market-bypass': 0.25,
  'market-supplies': 0.25,
  'market-cover': 0.5,
  'park-rescue': 0.25,
  'park-cover': 0.5,
  approach: 0.5,
  checkpoint: 0.5,
  'checkpoint-cover': 0.5,
  patient: 0.25,
  gates: 0.5,
  safe: 0,
};

export const levelThreeAudio: LevelAudio = {
  eventCues,
  music: {
    streams: { calm: 'calm-L3', tension: 'tension-L3' },
    stems: { bpm: 128 },
    beat: mission => {
      let beat = 'safe';
      for (const [id, step] of Object.entries(mission.steps))
        if (step.status === 'active' && (beats[id] ?? 0) > (beats[beat] ?? 0)) beat = id;
      return { beat, minimum: beats[beat] ?? 0 };
    },
  },
};
