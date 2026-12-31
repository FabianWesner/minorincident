/**
 * Level 5's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the silent city. The sign-of-life cue is positional (picked by survivor); beats are silent but the
 * shutter.
 */
import { lineVoices } from './lineVoices';
import type { LevelEventMap } from '../../../sim/missions/events';
import type { LevelAudio } from '../../../audio/levelAudio';
import { levelFiveDialogue } from '../dialogue';
import { viewConfigOf } from '../../../presentation/levelPresentation';

/** Signs of life: each survivor's sound is an existing cue (knock, clang, radio, a soft voice, a flashlight click). */
const signOfLife: Record<string, { cue: string; gain: number; rate: number }> = {
  dale: { cue: 'impact.body.metal', gain: 1.2, rate: 0.8 },
  rosa: { cue: 'door.wood', gain: 1.1, rate: 0.9 },
  okafor: { cue: 'bark.male.effort', gain: 0.7, rate: 0.7 },
  mia: { cue: 'dialogue.radio', gain: 0.45, rate: 1 },
  sam: { cue: 'ui.switch', gain: 2.5, rate: 0.8 },
};

/** The cue each of the level's story events plays. */
const eventCues = {
  'l5.emerged': 'ui.tick',
  'l5.searching': 'ui.tick',
  'l5.accounted': 'ui.tick',
  'l5.shutter': 'door.gate',
  'l5.shut': 'door.gate',
  'l5.sheltered': 'ui.tick',
  'l5.cue': 'ui.tick',
  'l5.found': 'ui.pickup',
  'l5.lost': 'ui.tick',
} satisfies Record<LevelEventMap['L5']['type'], string>;

export const levelFiveAudio: LevelAudio = {
  lineVoices,
  lines: levelFiveDialogue,
  eventCues,
  // The silent city: ambience until the first survivor is found (checkpoint restores included), then the calm recording.
  music: {
    streams: { calm: 'calm-L5', tension: 'tension-L5' },
    bpm: 120,
    ready: world => (world.systems.missions?.state.l5?.found ?? 0) > 0,
  },
  event: (event, host) => {
    if (event.type === 'l5.shutter') {
      host.play(eventCues[event.type], { rate: 0.79, lowpass: 1900 });
      host.play('prop.scrape', { gain: 0.44, rate: 0.86 });
      return true;
    }
    if (event.type === 'l5.shut') {
      host.play(eventCues[event.type], { gain: 1.3, rate: 0.6, lowpass: 1200 });
      return true;
    }
    // Keep the search radio local to Mia. Narration and nearby survivors have no transmitter.
    if (event.type === 'dialogue.line' && Object.hasOwn(levelFiveDialogue, event.id)) {
      host.caption(event.text, undefined, 4);
      return true;
    }
    if (event.type !== 'l5.cue') return false;
    // A sign of life: the knock, the clang, the radio, the voice or the flashlight click of that survivor, positional, with its caption.
    const sound = signOfLife[event.key] ?? { cue: 'door.wood', gain: 0.8, rate: 1 };
    // A bounded cue must not leave a tail in the shared reverb after cutoff.
    host.play(sound.cue, {
      position: event.position,
      gain: sound.gain,
      rate: sound.rate,
      distanceCutoffM: viewConfigOf(host.world).audio.signOfLifeRangeM,
      dry: true,
    });
    host.caption(event.text, event.position, 4);
    return true;
  },
};
