/**
 * Level 8's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): its score (the sanctuary holds the calm
 * recording until the breach).
 */
import type { LevelAudio } from '../../../audio/levelAudio';

const beats: Readonly<Record<string, number>> = { sanctuary: 0, breach: 0.25 };

export const levelEightAudio: LevelAudio = {
  music: {
    streams: { calm: 'calm-L8', tension: 'tension-L8' },
    beat: mission => {
      const beat = mission.states.breached ? 'breach' : 'sanctuary';
      return { beat, minimum: beats[beat] };
    },
  },
};
