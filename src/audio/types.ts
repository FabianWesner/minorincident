/** Audio settings, diagnostic cue records and the game host callbacks used by the audio service. */
import type { SoundPosition } from '../data/audioEvents';

export interface AudioSettings {
  muted: boolean;
  captions: boolean;
  noiseRings: boolean;
  mono: boolean;
  haptics: boolean;
  tinnitus: boolean;
  gore: 'Off' | 'Reduced' | 'Full';
}
export interface CueLog {
  cue: string;
  time: number;
  tick: number;
  sourceId?: number;
  position?: SoundPosition;
  gain: number;
  rate: number;
  voice: number;
  variant: string;
  lowpass: number;
}
export interface AudioHost {
  readyForBackground?(): boolean;
  settingsChanged?(patch: Partial<AudioSettings>): void;
  pause(): void;
  resume(): void;
  release(): void;
  offscreen(position: SoundPosition): boolean;
  project(position: SoundPosition): {
    x: number;
    y: number;
  };
}
