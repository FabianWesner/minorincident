/**
 * A level sound arc: pure logic on audio time that a level supplies through its views registry (L1: L1ArcDirector).
 * AudioService maps its frames onto buses and loops; AudioEventMapper feeds it the story events.
 */
export interface ArcPlay {
  cue: string;
  gain?: number;
  rate?: number;
  lowpass?: number;
  range?: [number, number];
  ring?: boolean;
  /** Seeded placement relative to the listener, filled from `range`. */
  bearing?: number;
  distance?: number;
}
export interface ArcFrame {
  phase: 'calm' | 'accident' | 'chaos';
  calmGain: number;
  chaosGain: number;
  /** Fire-station interior: ambience is muffled. */
  muffled: boolean;
  /** Cues due this update, in order. `range` = [min, max] metres around the listener (omitted: non-spatial). */
  plays: ArcPlay[];
  /** True on the frame the ringing starts (service applies the low-pass dip). */
  ringing: boolean;
}

export interface SoundArc {
  readonly phase: ArcFrame['phase'];
  event(type: string, time: number): void;
  update(time: number, infected: number, interior: boolean): ArcFrame;
}
