import type { SoundPosition } from '../data/audioEvents';
/**
 * LevelAudio: what one level package adds to the shared audio (src/levels/LN/views/audio.ts, installed by the composition
 * roots through src/levels/audio.ts): the cues of its own sprite banks, the cue of each of its story events, its reactions
 * to its own events and lines, and its score (`LevelMusic`: recordings, story beats, gates). Shared audio
 * (AudioEventMapper, AudioService, StreamedMusic) never names a level: it asks the package of the scored level, or every
 * installed package, and each one answers only for its own event types and line ids.
 */
import '../data/recordedCues';
import { registerCues, registerEventCues, type CueSpec } from '../data/audioCues';
import type { MissionState } from '../sim/missions/types';
import type { GameEvent } from '../sim/world/types';
import type { AudioEventHost } from './AudioEventMapper';
import type { GraphVoice, PlayOptions } from './AudioGraph';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { MusicState } from './MusicDirector';
import type { RadioTuning } from './BusRadio';
import type { SurroundingSound } from './Surroundings';

/** The story beat of a level's score: its name and intensity floor (0 = ambient, 0.25 = tension, 0.5 = dramatic rock). */
export interface MusicBeat {
  readonly beat: string;
  readonly minimum: number;
  /** The finale recordings play (`LevelMusic.finaleStreams`). */
  readonly finale?: boolean;
  /** The hunt (pursuit score): the floor follows the pursuer's band instead of `minimum` (0.5 near or while `reveal`,
   * 0.25 approaching), danger holds 4 s. */
  readonly hunted?: boolean;
  /** The pursuer's reveal plays (hunt floor 0.5). */
  readonly reveal?: boolean;
  /** The pursuit is over: no heartbeat under danger. */
  readonly over?: boolean;
}

/** A level's score. A level without one plays the default score level's banks and recordings. */
export interface LevelMusic {
  /** Recording (`score-<file>`) per music state; a state left out plays the shared recording of that state, and combat
   * without its own recording stays on the tension recording (PO 2026-11-10: rock only in some levels). */
  readonly streams: Readonly<Partial<Record<MusicState, string>>>;
  /** Recordings the finale plays instead (`MusicBeat.finale`). */
  readonly finaleStreams?: Readonly<Partial<Record<MusicState, string>>>;
  /** The story beat of the level's playing mission, read from saved state (checkpoint restores keep the score). */
  beat?(mission: MissionState): MusicBeat;
  /** A story-gated score: ambience until this is true, then the calm recording; no intensity, quiet stingers. */
  ready?(world: SimWorld): boolean;
  /** The story has released the score: the director treats the level as complete. */
  released?(mission: MissionState): boolean;
  /** The pursuit score: the finale recordings, the looping heartbeat cue under danger, the hunt's own floors, and a
   * sanctuary where the score drops to calm. */
  readonly pursuit?: { band?(world: SimWorld): import('../data/megaPresentation').PursuitBand | null | undefined; readonly heartbeat?: string; sanctuary?(world: SimWorld): boolean };
  /** Tempo of the streamed score; transitions land on its bar boundaries (default 120 BPM). */
  readonly bpm?: number;
}

/** Services for a level-owned audio layer. */
export interface LevelAudioLayerHost {
  readonly world: SimWorld;
  readonly context: AudioContext;
  readonly musicBus: AudioNode;
  play(id: string, options: PlayOptions): GraphVoice | null;
  loop(key: string, id: string, options: PlayOptions): GraphVoice | null;
  stopLoop(key: string): void;
  updateRadio(wanted: boolean, cab: boolean, distance: number, tuning: RadioTuning): void;
  muteAmbientOneShots(): void;
}
export interface LevelAudioLayer {
  update(player: EntitySnapshot): void;
  ambient?(player: EntitySnapshot): void;
  dispose(): void;
}

export interface VehicleAudioContext {
  source: number | undefined;
  entity: EntitySnapshot | undefined;
  position: SoundPosition | undefined;
}
export interface AudioSynthesisSource {
  readonly sourcePath: string;
  synthesize(cue: import('../data/audioCues').AudioCue, rate: number): Float32Array;
}
export interface LevelAudio {
  /** Mix trim for friendly gunfire when many allied units share the sound field. */
  readonly alliedFireGain?: number;
  /** Content-owned procedural source builders keyed by their shipped category. */
  readonly synthesis?: Readonly<Record<string, AudioSynthesisSource>>;
  /** Authored engine layers and roughness; true retains the package's complete engine response. */
  vehicleEngine?(event: Extract<GameEvent, { type: 'vehicle.sound' }>, host: AudioEventHost, context: VehicleAudioContext): boolean;
  createLayer?(host: LevelAudioLayerHost): LevelAudioLayer;
  /** Cues of the level's own sprite banks. */
  readonly cues?: readonly CueSpec[];
  /** Spoken story lines: the subtitle's line id and the length of its recording in seconds (cue `voice.<line id>`, own bank
   * `voice-<level>`). A line without an entry has no recording. New line: tools/audio/import-generated.ts, then a row here. */
  readonly lineVoices?: Readonly<Record<string, number>>;
  /** What is said, by line id: a line that comes to the screen as bare text (speech bubble, film) finds its recording here. */
  readonly lines?: Readonly<Record<string, string>>;
  /** Which recording belongs to a line whose speaker is not always the same person; undefined: this one has no voice, the line
   * stays text. Without this the recording has the id of the line. `speaker`: who says it in the game, if known. */
  recording?(lineId: string, world: SimWorld, speaker?: number): string | undefined;
  /** The line belongs to a scene whose place the courier is not in: its recording fades out and it goes on as text that yields
   * to the lines of where she is. A line without a place never leaves. */
  leftScene?(lineId: string, world: SimWorld): boolean;
  /** The single distant sounds of this place and hour (src/audio/Surroundings.ts); they replace the one-shots of the world
   * tier. A level without a list keeps those. */
  readonly surroundings?: readonly SurroundingSound[];
  /** Seconds of silence between two of them (default 9 to 21, for a street that has sounds of its own). */
  readonly surroundingsGapS?: readonly [number, number];
  /** Cue of each of the level's story events (the generic one-shot the event plays when no reaction handles it). */
  readonly eventCues?: Readonly<Record<string, string>>;
  /** Reaction to an event (the level's own events and dialogue lines); true = handled, the shared mapping stops. */
  event?(event: GameEvent, host: AudioEventHost, time: number): boolean;
  /** After an event's generic cue played (score escalation on a story beat). */
  afterCue?(event: GameEvent, host: AudioEventHost): void;
  /** The level's score. */
  readonly music?: LevelMusic;
}

/** Index content-owned asset synthesizers, rejecting ambiguous category ownership. */
export function levelAudioSynthesis(audio: readonly LevelAudio[]): ReadonlyMap<string, AudioSynthesisSource> {
  const byCategory = new Map<string, AudioSynthesisSource>();
  for (const level of audio)
    for (const [category, source] of Object.entries(level.synthesis ?? {})) {
      if (byCategory.has(category)) throw new Error(`Duplicate audio synthesis category: ${category}`);
      byCategory.set(category, source);
    }
  return byCategory;
}

const byText = new WeakMap<LevelAudio, Map<string, string>>();
/** The id of the line with these words, as the level's `lines` has it. */
export function lineOf(level: string | null | undefined, text: string): string | undefined {
  const audio = levelAudio(level);
  if (!audio?.lines) return undefined;
  let ids = byText.get(audio);
  if (!ids) byText.set(audio, (ids = new Map(Object.entries(audio.lines).map(([id, words]) => [words, id]))));
  return ids.get(text);
}

/** Cue of a spoken line. */
export const lineVoiceCue = (lineId: string): string => `voice.${lineId}`;
/** Bank with the spoken lines of one level: only that level loads it. */
export const lineVoiceBank = (level: string): string => `voice-${level}`;
/** Spoken lines are optional: a level starts without them and shows its text. */
export const isLineVoiceBank = (bank: string): boolean => bank.startsWith('voice-');
const lineVoiceSpec = (level: string, id: string, seconds: number): CueSpec => [
  lineVoiceCue(id), 'dialogue', 'vocal', seconds, 200,
  // Above every other voice: a spoken line is never cut for a gunshot, and it keeps its pitch.
  { category: lineVoiceBank(level), initial: false, bitrate: '64k', priority: 160, gain: 0.6, rateSpread: 0, antiSpam: 0 },
];

let installed: Readonly<Record<string, LevelAudio>> = {};

/** Registers every package's banks and event cues (keyed by level id); called once per process by src/levels/audio.ts. */
export function installLevelAudio(byLevel: Readonly<Record<string, LevelAudio>>): void {
  installed = byLevel;
  for (const [level, audio] of Object.entries(byLevel)) {
    if (audio.cues) registerCues(audio.cues);
    if (audio.lineVoices) registerCues(Object.entries(audio.lineVoices).map(([id, seconds]) => lineVoiceSpec(level, id, seconds)));
    if (audio.eventCues) registerEventCues(audio.eventCues);
  }
}

/** Every installed package's audio part (empty before installation, e.g. in a headless test without views). */
export function levelAudios(): readonly LevelAudio[] {
  return Object.values(installed);
}

/** The installed audio behavior for a level. */
export function levelAudio(level: string | null | undefined): LevelAudio | undefined {
  return level && Object.hasOwn(installed, level) ? installed[level] : undefined;
}

/** The score of a level (undefined: the level has none of its own, or no package audio is installed). */
export function levelMusic(level: string | null | undefined): LevelMusic | undefined {
  return level && Object.hasOwn(installed, level) ? installed[level].music : undefined;
}

const noBeat: MusicBeat = { beat: 'safe', minimum: 0 };
/** The story beat of the scored level: its own mission while playing, else 'safe' (briefings, completed levels). */
export function storyBeat(level: string, mission?: MissionState): MusicBeat {
  if (!mission || mission.id !== level || mission.phase !== 'playing') return noBeat;
  return levelMusic(level)?.beat?.(mission) ?? noBeat;
}
