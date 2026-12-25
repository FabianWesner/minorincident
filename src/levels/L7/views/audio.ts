import { scoreRecordings } from '../../../content/scoreRecordings';
/**
 * Level 7's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the follower alarm calls.
 */
import { levelSevenDialogue } from '../dialogue';
import type { LevelAudio } from '../../../audio/levelAudio';

export const levelSevenAudio: LevelAudio = {
  // The overrun city at night.
  surroundings: [
    { cues: ['far.siren'], distanceM: [38, 52] },
    { cues: ['far.rubble', 'far.metal-clank'], distanceM: [24, 42], weight: 2 },
    { cues: ['far.dog.0', 'far.dog.1'], distanceM: [32, 48] },
  ],
  alliedFireGain: 0.48,
  event(event, host) {
    if (event.type !== 'dialogue.line' || !Object.hasOwn(levelSevenDialogue, event.id)) return false;
    host.caption(event.text, undefined, 4);
    return true;
  },
  music: { streams: { calm: 'calm-L7', tension: scoreRecordings.metalmania } },
};
