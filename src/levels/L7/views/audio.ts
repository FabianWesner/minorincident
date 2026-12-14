import { scoreRecordings } from '../../../content/scoreRecordings';
/**
 * Level 7's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the follower alarm calls.
 */
import { levelSevenDialogue } from '../dialogue';
import type { LevelAudio } from '../../../audio/levelAudio';

export const levelSevenAudio: LevelAudio = {
  alliedFireGain: 0.48,
  event(event, host) {
    if (event.type !== 'dialogue.line' || !Object.hasOwn(levelSevenDialogue, event.id)) return false;
    host.caption(event.text, undefined, 4);
    return true;
  },
  music: { streams: { calm: 'calm-L7', tension: scoreRecordings.metalmania } },
};
