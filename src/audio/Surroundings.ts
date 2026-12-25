import { Rng } from '../core/Rng';
import { audioCues } from '../data/audioCues';
import type { SimWorld } from '../sim/root/SimWorld';

/** A distant sound that fits a level's place and hour. */
export interface SurroundingSound {
  /** One of these takes. */
  readonly cues: readonly string[];
  /** Playback gain over the cue's own, and the distance band it comes from (m). */
  readonly gain?: number;
  readonly distanceM: readonly [near: number, far: number];
  /** Drawn this many times as often as a plain entry. */
  readonly weight?: number;
  readonly lowpass?: number;
  /** World tier of the district (calm 0 to burnt 6); absent = always. */
  readonly tiers?: readonly [from: number, to: number];
  when?(world: SimWorld): boolean;
}
/** Seconds of silence between two sounds. */
const gapS = [9, 21] as const;

/** Sparse one-shots around the listener. No loops: between two sounds there is nothing, so no noise floor either. */
export class Surroundings {
  private readonly rng: Rng;
  private next: number;
  private last = '';
  constructor(private readonly sounds: readonly SurroundingSound[], seed: number, epoch: number) {
    this.rng = new Rng(seed, 'audio-surroundings');
    this.next = epoch + 3 + this.rng.next() * 5;
  }
  update(t: number, quiet: boolean, world: SimWorld, tier: number): { cue: string; x: number; z: number; gain: number; lowpass?: number } | null {
    if (t < this.next) return null;
    // A fight or a spoken line covers the background; it does not store up either.
    if (!quiet) {
      this.next = t + 3;
      return null;
    }
    const fits = this.sounds
      .filter(s => (!s.tiers || (tier >= s.tiers[0] && tier <= s.tiers[1])) && (!s.when || s.when(world)))
      .flatMap(s => Array.from({ length: s.weight ?? 1 }, () => s));
    this.next = t + gapS[0] + this.rng.next() * (gapS[1] - gapS[0]);
    if (!fits.length) return null;
    const draw = (): { sound: SurroundingSound; cue: string } => {
      const sound = fits[Math.floor(this.rng.next() * fits.length)];
      return { sound, cue: sound.cues[Math.floor(this.rng.next() * sound.cues.length)] };
    };
    let pick = draw();
    for (let again = 0; again < 3 && pick.cue === this.last; again++) pick = draw();
    this.last = pick.cue;
    const { sound, cue } = pick,
      bearing = this.rng.next() * Math.PI * 2,
      distance = sound.distanceM[0] + this.rng.next() * (sound.distanceM[1] - sound.distanceM[0]);
    this.next += audioCues[cue]?.duration ?? 0;
    return { cue, x: Math.cos(bearing) * distance, z: Math.sin(bearing) * distance, gain: sound.gain ?? 1, lowpass: sound.lowpass };
  }
}
