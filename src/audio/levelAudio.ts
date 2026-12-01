/**
 * LevelAudio: what one level package adds to the shared audio (src/levels/LN/views/audio.ts, installed by the composition
 * roots through src/levels/audio.ts): the cues of its own sprite banks, the cue of each of its story events and its
 * reactions to its own events and lines. Shared audio (AudioEventMapper, AudioService) never names a level: it asks every
 * installed package, and each one answers only for its own event types and line ids.
 */
import { registerCues, registerEventCues, type CueSpec } from '../data/audioCues';
import type { GameEvent } from '../sim/world/types';
import type { AudioEventHost } from './AudioEventMapper';

export interface LevelAudio {
  /** Cues of the level's own sprite banks. */
  readonly cues?: readonly CueSpec[];
  /** Cue of each of the level's story events (the generic one-shot the event plays when no reaction handles it). */
  readonly eventCues?: Readonly<Record<string, string>>;
  /** Reaction to an event (the level's own events and dialogue lines); true = handled, the shared mapping stops. */
  event?(event: GameEvent, host: AudioEventHost, time: number): boolean;
  /** After an event's generic cue played (score escalation on a story beat). */
  afterCue?(event: GameEvent, host: AudioEventHost): void;
}

let installed: readonly LevelAudio[] = [];

/** Registers every package's banks and event cues; called once per process by src/levels/audio.ts. */
export function installLevelAudio(all: readonly LevelAudio[]): void {
  installed = all;
  for (const audio of all) {
    if (audio.cues) registerCues(audio.cues);
    if (audio.eventCues) registerEventCues(audio.eventCues);
  }
}

/** Every installed package's audio part (empty before installation, e.g. in a headless test without views). */
export function levelAudios(): readonly LevelAudio[] {
  return installed;
}
