/**
 * Level 7's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the follower alarm calls.
 */
import type { LevelEventMap } from '../../../sim/missions/events';
import type { LevelAudio } from '../../../audio/levelAudio';

/** The cue each of the level's story events plays. */
const eventCues = {
  'l7.follower-alarm': 'civilian.hey',
} satisfies Record<LevelEventMap['L7']['type'], string>;

export const levelSevenAudio: LevelAudio = {
  eventCues,
  music: { streams: { calm: 'calm-L7', tension: 'tension-L7' } },
  event: (event, host) => {
    if (event.type !== 'l7.follower-alarm') return false;
    host.play(event.kind === 'lost' ? 'bark.female.hurt' : 'civilian.hey', { gain: 0.85, priority: 150, dry: true }, event.id);
    return true;
  },
};
