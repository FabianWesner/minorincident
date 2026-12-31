/**
 * Level 3's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts).
 */
import { lineVoices } from './lineVoices';
import type { LevelEventMap } from '../../../sim/missions/events';
import { l3 } from '../data';
import { levelThreeDialogue } from '../dialogue';
import type { LevelAudio } from '../../../audio/levelAudio';

/** The cue each of the level's story events plays. */
const eventCues = {
  'l3.handgun': 'ui.tick',
  'l3.attack': 'vehicle.siren',
  'l3.wave': 'ui.tick',
  'l3.fallback': 'ui.tick',
  'l3.squad-lost': 'ui.tick',
  'l3.segment': 'ui.tick',
  'l3.gunfire': 'ui.tick',
  'l3.crossed': 'stinger.objective',
  'l3.surge': 'ui.tick',
} satisfies Record<LevelEventMap['L3']['type'], string>;

/** Story floors per objective: the active objective with the highest floor sets the beat. */
const beats: Readonly<Record<string, number>> = {
  forecourt: 0.5,
  car: 0.25,
  'market-route': 0.25,
  'park-route': 0.25,
  'market-bypass': 0.25,
  'market-supplies': 0.25,
  'market-cover': 0.5,
  'park-rescue': 0.25,
  'park-cover': 0.5,
  approach: 0.5,
  checkpoint: 0.5,
  'checkpoint-cover': 0.5,
  patient: 0.25,
  gates: 0.5,
  safe: 0,
};

export const levelThreeAudio: LevelAudio = {
  lineVoices,
  lines: levelThreeDialogue,
  // The police lines give way: sirens, falling masonry, a cry far off.
  surroundings: [
    { cues: ['far.siren'], distanceM: [32, 48], gain: 2.4, weight: 2 },
    { cues: ['far.rubble', 'far.metal-clank'], distanceM: [20, 38], gain: 1.5, weight: 2 },
    { cues: ['far.dog.0', 'far.dog.1'], distanceM: [28, 42], gain: 1.6, burst: { count: [2, 4], everyS: [1.1, 1.9], answered: true } },
    { cues: ['far.tin-roof'], distanceM: [18, 32], gain: 1.3, burst: { count: [1, 3], everyS: [0.7, 1.4] } },
    { cues: ['far.wood-creak', 'far.barn-creak'], distanceM: [12, 24], gain: 1 },
  ],
  surroundingsGapS: [2, 5],
  eventCues,
  event(event, host) {
    if (event.type === 'gate.changed' && event.id === 'l3-army-boom') {
      const position = { x: l3.finale.barrierX, z: 0 };
      host.play('door.gate', { position, rate: event.open ? 1.12 : 0.84 });
      if (!event.open) host.play('prop.metal', { position, gain: 0.6, rate: 0.82 });
      return true;
    }
    if (event.type === 'gate.changed' && event.id === 'l3-street-gate') {
      const position = { x: l3.map.yard.x1, z: 0 };
      host.play('door.gate', { position, gain: 1.6, rate: 0.7 });
      host.play('prop.metal', { position, gain: 1.5, rate: 0.6 });
      return true;
    }
    if (event.type === 'l3.attack') {
      // A single warning sweep leaves the rest of the defence clear for nearby threats.
      host.play(eventCues[event.type], { loop: false, gain: 0.52 });
      return true;
    }
    if (event.type !== 'dialogue.line' || !Object.hasOwn(levelThreeDialogue, event.id)) return false;
    if (event.id === 'L3.dispatch' || event.id === 'L3.alone')
      host.play('dialogue.radio', { gain: 0.24, lowpass: 1500 });
    else if (event.id === 'L3.fallback') host.play('ui.switch', { gain: 2, rate: 0.73 });
    host.caption(event.text, undefined, 4);
    return true;
  },
  music: {
    streams: { calm: 'calm-L3', tension: 'tension-L3' },
    bpm: 128,
    beat: mission => {
      let beat = 'safe';
      for (const [id, step] of Object.entries(mission.steps))
        if (step.status === 'active' && (beats[id] ?? 0) > (beats[beat] ?? 0)) beat = id;
      return { beat, minimum: beats[beat] ?? 0 };
    },
  },
};
