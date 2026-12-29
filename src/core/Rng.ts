/** FNV-1a string hash, also used for canonical simulation snapshots. */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

/** Anything that hands out uniform draws in [0, 1): a shared `Rng` stream or a per-entity `entityStream`. */
export interface RandomSource {
  next(): number;
}

/** Output of one mulberry32 step for an already advanced state. */
function mulberry32(state: number): number {
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Mulberry32 stream seeded by (levelSeed, streamName); never wall-clock seeded. */
export class Rng implements RandomSource {
  private state: number;
  private cursor = 0;
  constructor(
    readonly seed: number,
    readonly stream: string,
  ) {
    this.state = seedOf(seed, stream);
  }
  next(): number {
    this.cursor++;
    return mulberry32((this.state = (this.state + 0x6d2b79f5) >>> 0));
  }
  snapshot(): { stream: string; state: number; cursor: number } {
    return { stream: this.stream, state: this.state, cursor: this.cursor };
  }
}

/** Initial uint32 state of the stream keyed `key` under the level seed (the same seeding `Rng` uses). */
export function seedOf(seed: number, key: string): number {
  return fnv1a(`${seed}:${key}`);
}

/** One mulberry32 draw from a serializable uint32 state field; per-entity streams live in plain snapshot data. */
export function draw(holder: { rng: number }): number {
  return mulberry32((holder.rng = (holder.rng + 0x6d2b79f5) >>> 0));
}

/** Per-entity stream factory: a `RandomSource` view over a holder's `rng` field, for code written against `Rng`. */
export function entityStream(holder: { rng: number }): RandomSource {
  return { next: () => draw(holder) };
}
