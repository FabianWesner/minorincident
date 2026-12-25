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
  /** Heard as a short cluster of this many takes (three drips, a dog barking twice), so many seconds apart. */
  readonly burst?: { readonly count: readonly [number, number]; readonly everyS: readonly [number, number]; readonly answered?: boolean };
  /** Only then (`tier`: the district's world tier, calm 0 to burnt 6); absent = always. */
  when?(world: SimWorld, tier: number): boolean;
}
/** Seconds of silence between two sounds, unless the level sets its own (`LevelAudio.surroundingsGapS`). */
const defaultGapS = [9, 21] as const;

interface FarSound {
  cue: string;
  x: number;
  z: number;
  gain: number;
  lowpass?: number;
}
/** Sparse one-shots around the listener. No loops: between two sounds there is nothing, so no noise floor either. */
export class Surroundings {
  private readonly rng: Rng;
  private next: number;
  private last = '';
  /** The rest of the cluster that is sounding. */
  private pending: { at: number; far: FarSound }[] = [];
  constructor(
    private readonly sounds: readonly SurroundingSound[],
    seed: number,
    epoch: number,
    private readonly gapS: readonly [number, number] = defaultGapS,
  ) {
    this.rng = new Rng(seed, 'audio-surroundings');
    this.next = epoch + 3 + this.rng.next() * 5;
  }
  private between([low, high]: readonly [number, number]): number {
    return low + this.rng.next() * (high - low);
  }
  update(t: number, quiet: boolean, world: SimWorld, tier: number): FarSound | null {
    if (!quiet) this.pending = [];
    if (this.pending.length && t >= this.pending[0].at) return this.pending.shift()!.far;
    if (t < this.next) return null;
    // A fight or a spoken line covers the background; it does not store up either.
    if (!quiet) {
      this.next = t + 3;
      return null;
    }
    const fits = this.sounds.filter(s => !s.when || s.when(world, tier)).flatMap(s => Array.from({ length: s.weight ?? 1 }, () => s));
    this.next = t + this.between(this.gapS);
    if (!fits.length) return null;
    const draw = (): { sound: SurroundingSound; cue: string } => {
      const sound = fits[Math.floor(this.rng.next() * fits.length)];
      return { sound, cue: sound.cues[Math.floor(this.rng.next() * sound.cues.length)] };
    };
    let pick = draw();
    for (let again = 0; again < 3 && pick.cue === this.last; again++) pick = draw();
    this.last = pick.cue;
    const { sound, cue } = pick,
      place = (take: string): FarSound => {
        const bearing = this.rng.next() * Math.PI * 2,
          distance = this.between(sound.distanceM);
        return {
          cue: take,
          x: Math.cos(bearing) * distance,
          z: Math.sin(bearing) * distance,
          gain: sound.gain ?? 1,
          lowpass: sound.lowpass,
        };
      },
      first = place(cue);
    this.next += audioCues[cue]?.duration ?? 0;
    if (sound.burst) this.next += this.cluster(t, sound, sound.burst, first, place);
    return first;
  }
  /** Queues the other takes of a cluster, from the same place or in turn from an answering one; returns its extra length (s). */
  private cluster(
    t: number,
    sound: SurroundingSound,
    { count, everyS, answered }: NonNullable<SurroundingSound['burst']>,
    first: FarSound,
    place: (cue: string) => FarSound,
  ): number {
    const other = answered ? place(first.cue) : first,
      takes = Math.round(this.between(count));
    let at = t;
    for (let i = 1; i < takes; i++) {
      at += this.between(everyS);
      const cue = sound.cues[(sound.cues.indexOf(first.cue) + i) % sound.cues.length];
      this.pending.push({ at, far: { ...(i % 2 ? other : first), cue } });
    }
    return at - t;
  }
}
