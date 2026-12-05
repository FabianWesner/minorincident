/**
 * Level 2's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the station set piece (bell, departure siren, doors forced open, checkpoint gate) and its positional
 * cues.
 */
import type { LevelEventMap } from '../../../sim/missions/events';
import type { LevelAudio } from '../../../audio/levelAudio';

/** The cue each of the level's story events plays. */
const eventCues = {
  'l2.alarm': 'facility.alarm-bell',
  'l2.truckDeparted': 'vehicle.siren',
  'l2.truckArrived': 'ui.tick',
  'l2.crewExit': 'ui.tick',
  'l2.firefightersAtDoors': 'ui.tick',
  'l2.doorsOpen': 'door.gate',
  'l2.radio': 'ui.tick',
  'l2.gateClosed': 'door.gate',
  'l2.cue': 'ui.tick',
} satisfies Record<LevelEventMap['L2']['type'], string>;

/** Story floors per phase: the doors-open collapse and the escape hold dramatic rock until the police checkpoint. */
const beats: Readonly<Record<string, number>> = {
  calm: 0,
  alarm: 0.25,
  ride: 0.25,
  arrived: 0.25,
  doors: 0.25,
  collapse: 0.5,
  escape: 0.5,
  checkpoint: 0,
  done: 0,
};

export const levelTwoAudio: LevelAudio = {
  eventCues,
  music: {
    streams: { calm: 'calm-L2', tension: 'tension-L2' },
    stems: { bpm: 120 },
    beat: mission => {
      const beat = mission.l2?.phase ?? 'safe';
      return { beat, minimum: beats[beat] ?? 0 };
    },
  },
  event: (event, host) => {
    if (event.type !== 'l2.cue') return false;
    host.play(event.cue, { position: event.position, gain: event.gain, lowpass: event.lowpass });
    return true;
  },
};
