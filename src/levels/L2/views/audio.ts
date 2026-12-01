/**
 * Level 2's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the station set piece (bell, departure siren, doors forced open, checkpoint gate) and its positional
 * cues.
 */
import type { LevelEventMap } from '../../../sim/missions/events';
import type { LevelAudio } from '../../../audio/levelAudio';

/** The cue each of the level's story events plays. */
const eventCues = {
  'l2.alarm': 'l1.bell',
  'l2.truckDeparted': 'vehicle.siren',
  'l2.truckArrived': 'ui.tick',
  'l2.crewExit': 'ui.tick',
  'l2.firefightersAtDoors': 'ui.tick',
  'l2.doorsOpen': 'door.gate',
  'l2.radio': 'ui.tick',
  'l2.gateClosed': 'door.gate',
  'l2.cue': 'ui.tick',
} satisfies Record<LevelEventMap['L2']['type'], string>;

export const levelTwoAudio: LevelAudio = {
  eventCues,
  event: (event, host) => {
    if (event.type !== 'l2.cue') return false;
    host.play(event.cue, { position: event.position, gain: event.gain, lowpass: event.lowpass });
    return true;
  },
};
