import { scoreRecordings } from '../../../content/scoreRecordings';
/**
 * Level 7's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the follower alarm calls.
 */
import { levelSevenDialogue } from '../dialogue';
import type { LevelAudio } from '../../../audio/levelAudio';

export const levelSevenAudio: LevelAudio = {
  // The overrun city at night.
  surroundings: [
    { cues: ['far.siren'], distanceM: [36, 50], gain: 2.4 },
    { cues: ['far.rubble', 'far.metal-clank'], distanceM: [22, 40], gain: 1.5, weight: 2 },
    { cues: ['far.dog.0', 'far.dog.1'], distanceM: [28, 44], gain: 1.6, burst: { count: [2, 4], everyS: [1.1, 1.9], answered: true } },
    { cues: ['far.tin-roof'], distanceM: [18, 32], gain: 1.3, burst: { count: [1, 3], everyS: [0.7, 1.4] } },
    { cues: ['far.gate-chain', 'far.metal-door'], distanceM: [14, 28], gain: 1.2 },
    { cues: ['far.door', 'far.barn-door'], distanceM: [18, 34], gain: 1.4 },
  ],
  surroundingsGapS: [2, 5],
  alliedFireGain: 0.48,
  event(event, host) {
    if (event.type !== 'dialogue.line' || !Object.hasOwn(levelSevenDialogue, event.id)) return false;
    host.caption(event.text, undefined, 4);
    return true;
  },
  music: { streams: { calm: 'calm-L7', tension: scoreRecordings.metalmania } },
};
