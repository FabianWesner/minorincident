/** "They came out of the ground, and all of them are still there." Everybody climbs into the night, looks up, and is counted. */
import type { FilmRole } from '../../../render/filmStage';
import type { Cut } from '../../../render/FilmScene';
import type { Shot } from '../../../render/shots';

type Point = { x: number; z: number };
export interface NightCast {
  her: number;
  /** He counts them. */
  counts?: number;
  /** The others, those whose face is shown first. */
  others: readonly number[];
}
/** Over their heads, and this side of the wall round the stairs: they walk away from the lens, and from the height of a shoulder the last one's back was the picture. */
const out: Shot = { size: 'wide', frame: [0.9, 1.6, 164, 4.7, 1.25, 52, -0.6, 0.5] };
const looksUp: Shot = { size: 'close', frame: [0, 1.34, -24, 1.45, -0.34, 30, -0.1, 0.66] };
const neighbour: Shot = { size: 'close', frame: [0, 1.4, 26, 1.5, -0.32, 31, -0.1, 0.62] };
// From the open side of his pointing arm, clear of the courier as she turns.
const heads: Shot = { size: 'two', frame: [0.85, 1.15, 86, 3.55, 0.58, 38, -0.2, 0.6] };
const hers: Shot = { size: 'close', frame: [0, 1.31, 28, 1.3, 0, 29, -0.1, 0.7] };

/** Metres she stands from where the scene is, and the others from her: they come out towards +x. */
const places = [
  [-0.9, -1.35],
  [-1.5, 0.75],
  [-2.3, -0.5],
  [-2.2, 1.9],
] as const;
export const nightCast = places.length;
const walked = 2.6,
  pace = 1.15;

export class NightScene {
  readonly cuts: Cut[];
  private readonly at = new Map<number, Point>();
  constructor(
    private readonly cast: NightCast,
    readonly middle: Point,
    private readonly floor: number,
  ) {
    const { her, counts, others } = cast,
      put = (id: number, dx: number, dz: number) => this.at.set(id, { x: middle.x + 1 + dx, z: middle.z + dz });
    put(her, 0, 0);
    if (counts !== undefined) put(counts, 0.55, 1.6);
    for (const [i, [dx, dz]] of places.entries()) if (others[i] !== undefined) put(others[i], dx, dz);
    const ahead = (p: Point): Point => ({ x: p.x + 1, z: p.z });
    const cut = (shot: Shot, seconds: number, a: Point, b: Point): Cut => ({ shot, seconds, a, b, floor });
    const she = this.at.get(her)!,
      second = this.at.get(others[0]),
      he = this.at.get(counts ?? 0),
      group = { x: middle.x - 0.4, z: middle.z };
    this.cuts = [cut(out, walked, { x: she.x - 1.5, z: she.z }, she), cut(looksUp, second ? 1.3 : 2.5, she, ahead(she))];
    if (second) this.cuts.push(cut(neighbour, 1.2, second, ahead(second)));
    if (he) this.cuts.push(cut(heads, 1.5, he, group));
    // Whom she counts stands behind her; alone she goes on looking at the sky.
    if (second) this.cuts.push(cut(hers, 1.6, she, group));
  }
  *roles(t: number, zero: number): Generator<[number, FilmRole]> {
    const { cast, at, floor } = this,
      since = zero,
      counting = t > walked + 2.5 && cast.others.length > 0,
      seen = cast.others.slice(0, nightCast),
      next = seen[Math.floor(Math.max(0, t - walked - 2.5) / 0.36) % Math.max(1, seen.length)];
    for (const [id, p] of at) {
      const late = id === cast.her ? 0 : 0.12 * (id % 4),
        left = Math.max(0, walked - 0.3 + late - t) * pace,
        turns = counting && (id === cast.her || id === cast.counts),
        up = t > walked - 1.1 + late;
      yield [
        id,
        {
          take: 1,
          at: [p.x - left, p.z, turns ? Math.PI * (id === cast.her ? -0.72 : 0.92) : 0],
          does: 'stand',
          since,
          watch: turns ? next : up ? [p.x + 7, floor + 8.5, p.z + (id === cast.her ? 1 : -1.5)] : [p.x + 8, floor + 1.6, p.z],
          grips: id === cast.counts && counting ? this.points(p, at.get(next), t) : undefined,
          mood: { fear: up ? 0.25 : 0.4, grief: up && !counting ? 0.45 : 0.1, relief: counting ? 0.55 : up ? 0.15 : 0, guard: 0.3 },
        },
      ];
    }
  }
  /** His finger goes from one to the next. */
  private points(from: Point, to: Point | undefined, t: number): number[] | undefined {
    if (!to) return undefined;
    const dx = to.x - from.x,
      dz = to.z - from.z,
      d = Math.hypot(dx, dz) || 1,
      nod = 0.05 * Math.sin(((t - walked - 2.5) / 0.36) * 2 * Math.PI);
    return [NaN, NaN, NaN, from.x + (dx / d) * 0.46, this.floor + 1.12 + nod, from.z + (dz / d) * 0.46];
  }
}
