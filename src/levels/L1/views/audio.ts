/**
 * Level 1's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the sound-arc bank (calm layer, accident beats, chaos layer, fire-station interior), the accident
 * events that feed the arc and the delivery buzz.
 */
import type { LevelEventMap } from '../../../sim/missions/events';
import type { LevelAudio } from '../../../audio/levelAudio';
import type { CueSpec } from '../../../data/audioCues';

const arc = { category: 'l1arc', rateSpread: 0.04 } as const;
/** The sound-arc bank: one sprite category. */
const cues: readonly CueSpec[] = [
  ['l1.calm.chatter', 'ambience', 'chatter', 8, 260, { ...arc, loop: true, gain: 0.22, antiSpam: 0 }],
  ['l1.calm.talk', 'ambience', 'vocal', 0.9, 170, { ...arc, gain: 0.2, antiSpam: 2 }],
  ['l1.calm.traffic', 'ambience', 'noise', 1.2, 120, { ...arc, gain: 0.18, antiSpam: 3 }],
  ['l1.calm.bike-tick', 'ambience', 'step', 0.25, 2400, { ...arc, gain: 0.14, antiSpam: 1 }],
  ['l1.calm.birds', 'ambience', 'vocal', 0.5, 2600, { ...arc, gain: 0.1, antiSpam: 2 }],
  ['l1.flicker.buzz', 'impacts', 'buzz', 1.5, 100, { ...arc, gain: 0.45, antiSpam: 0.5 }],
  ['l1.blast', 'impacts', 'shot', 0.9, 70, { ...arc, gain: 0.8, antiSpam: 1, rateSpread: 0, caption: 'Muffled blast' }],
  ['l1.glass.rattle', 'props', 'noise', 1, 4000, { ...arc, gain: 0.4, antiSpam: 0.5, caption: 'Glass rattling' }],
  ['l1.ringing', 'impacts', 'tone', 1.2, 3800, { ...arc, gain: 0.08, antiSpam: 1, rateSpread: 0 }],
  ['l1.scream', 'barks', 'vocal', 1.1, 520, { ...arc, gain: 0.5, antiSpam: 0.2, caption: 'Screams' }],
  ['l1.crash', 'impacts', 'shot', 0.5, 200, { ...arc, gain: 0.55, antiSpam: 0.3 }],
  ['l1.bell', 'props', 'tone', 1.5, 880, { ...arc, gain: 0.3, antiSpam: 2, rateSpread: 0, caption: 'Facility alarm bell' }],
  ['l1.chaos.panic', 'ambience', 'chatter', 2, 330, { ...arc, loop: true, gain: 0.3, antiSpam: 0 }],
  ['l1.chaos.infected', 'barks', 'vocal', 0.7, 120, { ...arc, gain: 0.35, antiSpam: 0.3, caption: 'Infected snarling' }],
  ['l1.chaos.run', 'impacts', 'step', 0.3, 160, { ...arc, gain: 0.3, antiSpam: 0.15 }],
  ['l1.chaos.car-alarm', 'vehicles', 'tone', 0.8, 900, { ...arc, gain: 0.3, antiSpam: 1, caption: 'Car alarm' }],
  ['l1.chaos.fall', 'props', 'shot', 0.5, 150, { ...arc, gain: 0.4, antiSpam: 0.5 }],
  ['l1.chaos.distant', 'ambience', 'vocal', 1, 420, { ...arc, gain: 0.25, antiSpam: 1, caption: 'Distant panic' }],
  ['l1.interior.hush', 'ambience', 'bed', 2, 70, { ...arc, loop: true, gain: 0.25, antiSpam: 0 }],
  ['l1.outro.sting', 'music', 'music', 2.5, 196, { ...arc, gain: 0.5, antiSpam: 0, rateSpread: 0 }],
];

/** The cue each of the level's story events plays. */
const eventCues = {
  'l1.flicker': 'l1.flicker.buzz',
  'l1.blast': 'l1.blast',
  'l1.ringing': 'l1.ringing',
  'l1.smoke': 'l1.bell',
  'l1.screams': 'l1.scream',
  'l1.infectedExit': 'l1.chaos.infected',
} satisfies Record<LevelEventMap['L1']['type'], string>;

/** Story floors per phase: the accident and the spread hold tension until the fire station. */
const beats: Readonly<Record<string, number>> = { morning: 0, handover: 0, calm: 0, accident: 0.25, spread: 0.25, safe: 0 };

export const levelOneAudio: LevelAudio = {
  cues,
  eventCues,
  // The calm morning streams Jazz Brunch; the shared rock recording plays through combat only here.
  music: {
    streams: { calm: 'calm-L1', tension: 'tension-L1', combat: 'combat' },
    stems: { bpm: 120 },
    beat: mission => {
      const beat = mission.steps.firestation?.status === 'completed' ? 'safe' : (mission.l1?.phase ?? 'safe');
      return { beat, minimum: beats[beat] ?? 0 };
    },
  },
  event: (event, host, t) => {
    if (event.type.startsWith('l1.')) {
      host.arc()?.event(event.type, t);
      return true;
    }
    if (event.type === 'dialogue.line' && event.id === 'L1.delivered') {
      // The same short phone vibration closes the first and last delivery.
      host.play('ui.switch', { dry: true, rate: 0.25, gain: 2.5 });
      host.caption(event.text, undefined, 4);
      return true;
    }
    return false;
  },
};
