/**
 * Level 10's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the farm-scare and pursuit-heartbeat bank and the research recording.
 */
import type { LevelAudio } from '../../../audio/levelAudio';
import { playCureRecording } from '../../../audio/AudioEventMapper';
import type { CueSpec } from '../../../data/audioCues';

/** Farm scares (caption copied from docs/design/story-script.md, L10 chapter 1) and the hunt's heartbeat. */
const cues: readonly CueSpec[] = [
  ...[0, 1, 2, 3, 4].map(
    (i): CueSpec => [
      `l10.scare.${i}`,
      'telegraph',
      'noise',
      0.8,
      100 + i * 110,
      { category: 'music-L10-fx', gain: 0.6, rateSpread: 0, antiSpam: 1, initial: false, caption: 'Things move in the rows.' },
    ],
  ),
  [
    'l10.heartbeat',
    'music',
    'tone',
    2,
    56,
    { category: 'music-L10-fx', gain: 0.25, rateSpread: 0, antiSpam: 0, initial: false, loop: true },
  ],
];

export const levelTenAudio: LevelAudio = {
  cues,
  event: (event, host, t) => {
    if (event.type !== 'dialogue.line' || event.id !== 'L10.research') return false;
    playCureRecording(host, t, event.text);
    return true;
  },
};
