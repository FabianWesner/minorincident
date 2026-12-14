import type { SoundPosition } from '../data/audioEvents';
/**
 * LevelAudio: what one level package adds to the shared audio (src/levels/LN/views/audio.ts, installed by the composition
 * roots through src/levels/audio.ts): the cues of its own sprite banks, the cue of each of its story events, its reactions
 * to its own events and lines, and its score (`LevelMusic`: recordings, story beats, gates). Shared audio
 * (AudioEventMapper, AudioService, StreamedMusic) never names a level: it asks the package of the scored level, or every
 * installed package, and each one answers only for its own event types and line ids.
 */
import { registerCues, registerEventCues, stemCues, type CueSpec } from '../data/audioCues';
import type { MissionState } from '../sim/missions/types';
import type { GameEvent } from '../sim/world/types';
import type { AudioEventHost } from './AudioEventMapper';
import type { GraphVoice, PlayOptions } from './AudioGraph';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { MusicState } from './MusicDirector';
import type { RadioTuning } from './BusRadio';

/** The story beat of a level's score: its name and intensity floor (0 = ambient, 0.25 = tension, 0.5 = dramatic rock). */
export interface MusicBeat {
  readonly beat: string;
  readonly minimum: number;
  /** The finale recordings play (`LevelMusic.finaleStreams`). */
  readonly finale?: boolean;
  /** The hunt (pursuit score): the floor follows the pursuer's band instead of `minimum` (0.5 near or while `reveal`,
   * 0.25 approaching), danger holds 4 s and stems ramp in 1 s. */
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
  /** A story-gated score: ambience until this is true, then the calm recording; no stems, no intensity, quiet stingers. */
  ready?(world: SimWorld): boolean;
  /** The story has released the score: the director treats the level as complete. */
  released?(mission: MissionState): boolean;
  /** The pursuit score: the finale recordings, the looping heartbeat cue under danger, the hunt's own floors, and a
   * sanctuary where the score drops to calm. */
  readonly pursuit?: { band?(world: SimWorld): import('../data/megaPresentation').PursuitBand | null | undefined; readonly heartbeat?: string; sanctuary?(world: SimWorld): boolean };
  /** Layered stems at this tempo (the `music-<level>` bank, `stemCues`); a level without them plays only its streamed score. */
  readonly stems?: { readonly bpm: number; readonly transpose?: number; readonly flatEvery?: number };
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

let installed: Readonly<Record<string, LevelAudio>> = {};

/** Registers every package's banks and event cues (keyed by level id); called once per process by src/levels/audio.ts. */
export function installLevelAudio(byLevel: Readonly<Record<string, LevelAudio>>): void {
  installed = byLevel;
  for (const [level, audio] of Object.entries(byLevel)) {
    if (audio.cues) registerCues(audio.cues);
    if (audio.music?.stems) registerCues(stemCues(level, audio.music.stems.bpm, audio.music.stems.transpose, audio.music.stems.flatEvery));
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

/** The stem bank a level plays (null: no stems; such a level plays only its streamed score). */
export function stemBank(level: string): string | null {
  return levelMusic(level)?.stems ? `music-${level}` : null;
}

const noBeat: MusicBeat = { beat: 'safe', minimum: 0 };
/** The story beat of the scored level: its own mission while playing, else 'safe' (briefings, completed levels). */
export function storyBeat(level: string, mission?: MissionState): MusicBeat {
  if (!mission || mission.id !== level || mission.phase !== 'playing') return noBeat;
  return levelMusic(level)?.beat?.(mission) ?? noBeat;
}
