/**
 * Banks of recorded takes added on top of the shared cue table (docs: src/audio/README.md). Own sprite files, so the
 * offsets of the older banks stay as they are; none of them loads before a level plays.
 */
import { registerCues, type CueSpec } from './audioCues';

/** The figures' small talk: gibberish exchanges (each speaker its own take) and short reactions. */
const talk = (id: string, duration: number): CueSpec => [
  `talk.${id}`,
  'barks',
  'vocal',
  duration,
  300,
  { category: 'small-talk', initial: false, bitrate: '48k', gain: 0.24, priority: 11, antiSpam: 0, rateSpread: 0.02 },
];
export const smallTalkCues: readonly CueSpec[] = [
  talk('residents-shocked', 2.7),
  talk('residents-giggling', 2.95),
  talk('soldiers-bragging', 2.65),
  talk('soldiers-unimpressed', 2.6),
  talk('infected-grumbling', 2.7),
  talk('infected-sulking', 2.55),
  talk('greeting', 0.95),
  talk('surprise', 0.7),
  talk('giggle', 0.6),
  talk('thanks', 1),
  talk('fear', 1.5),
  talk('grumbling', 1),
];

const effect = (id: string, bus: CueSpec[1], duration: number, gain: number, rateSpread = 0.08): CueSpec => [
  `fx.${id}`,
  bus,
  'noise',
  duration,
  200,
  { category: 'recorded-fx', initial: false, gain, rateSpread, antiSpam: 0.1 },
];
export const recordedEffectCues: readonly CueSpec[] = [
  // Loudness-matched to the generated shotgun it replaces (tools/audio/weapon-loudness.ts, the loudest handheld gun).
  effect('shotgun-report', 'weapons', 0.85, 2.1),
  effect('debris-rip', 'props', 1.5, 0.5),
  effect('barricade-brace', 'props', 1.1, 0.6),
  effect('corgi-pant', 'animal', 1.65, 0.3),
];

/**
 * Cues whose sound is a recorded take once its bank is there. The cue keeps its bus, priority and voice policy; until the
 * bank has loaded its older sound plays.
 */
export const recordedTakes: Readonly<Record<string, string>> = {
  'action.weapon.shotgun': 'fx.shotgun-report',
  'corgi.pant': 'fx.corgi-pant',
};

/** Single distant sounds with silence between them. There is no loop here: a loop is a noise floor. */
const far = (id: string, duration: number, shape: CueSpec[2] = 'noise', frequency = 200, gain = 0.3): CueSpec => [
  `far.${id}`,
  'ambience',
  shape,
  duration,
  frequency,
  { category: 'surroundings', initial: false, bitrate: '48k', gain, antiSpam: 0.5, rateSpread: 0.08 },
];
export const surroundingCues: readonly CueSpec[] = [
  far('birds.0', 2),
  far('birds.1', 1.6),
  far('birds.2', 3.2),
  far('dog.0', 0.95),
  far('dog.1', 0.9),
  far('door', 0.75),
  far('wood-creak', 0.8),
  far('metal-door', 1.15),
  far('metal-clank', 0.6),
  // A steady tone measures far louder than a knock or a bark of the same peak.
  far('siren', 4, 'noise', 200, 0.12),
  far('rubble', 0.92),
  far('drip.0', 0.5, 'drip', 1150),
  far('drip.1', 0.5, 'drip', 1480),
];

registerCues([...smallTalkCues, ...recordedEffectCues, ...surroundingCues]);
