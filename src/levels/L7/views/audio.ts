import { scoreRecordings } from '../../../content/scoreRecordings';
/**
 * Level 7's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the follower alarm calls.
 */
import type { LevelAudio } from '../../../audio/levelAudio';

export const levelSevenAudio: LevelAudio = {
  music: { streams: { calm: 'calm-L7', tension: scoreRecordings.metalmania } },
};
