/**
 * A level sound arc: pure logic on audio time that a level supplies through its views registry (L1ArcDirector).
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
  /** A controller rumble with the cue. */
  haptic?: 'explosion';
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
  /** Looping cues of the calm bed, the chaos layer and the muffled interior. */
  readonly beds: { readonly calm: string; readonly chaos: string; readonly interior: string };
  event(type: string, time: number): void;
  update(time: number, infected: number, interior: boolean): ArcFrame;
}
