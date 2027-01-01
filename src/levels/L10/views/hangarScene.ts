/**
 * "The woman whose mistake it was cannot look at her, and hands her the next parcel." The mirror of the parcel in Level 1: the
 * same framing, but now she knows what she carries. Everything is in the hangar's own coordinates.
 */
import type { FilmRole } from '../../../render/filmStage';
import type { Cut } from '../../../render/FilmScene';
import type { Shot } from '../../../render/shots';
import { cureHangar, cureHangarConversation } from '../data/story';

type Point = { x: number; z: number };
export interface HangarCast {
  her: number;
  voss: number;
  ruiz?: number;
  sam?: number;
}
export type HangarPlaces = { ruiz: Point; sam: Point };

const ease = (from: number, to: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
/** The game's heading from one place to another. */
const toward = (from: Point, to: Point) => Math.atan2(from.z - to.z, to.x - from.x);

// The desk and the pedestal stand two metres west of where the game has her use them.
const desk = { x: cureHangar.terminal.x - 0.85, z: cureHangar.terminal.z + 0.2 },
  canister = { x: cureHangar.canister.x - 2, z: cureHangar.canister.z };
const arrives = { x: desk.x + 2.4, z: desk.z + 0.75 };
/** She has taken it from its pedestal (which goes with it) and stands where that stood, face to face with the courier. */
const gives = { x: canister.x - 0.226, z: canister.z - 0.33 },
  takes = { x: canister.x + 0.226, z: canister.z + 0.33 };
/** The line with which she hands it over, by its number. */
export const handsOverAt = 3;
/** Seconds after that line has begun: it is held out, the courier's hands are on it, hers are gone, it is at the courier's chest. */
const gift = { out: 0.95, both: 1.35, gone: 1.75, hers: 2.3 };
/** Before the body of whoever holds it, half way between the two, its foot above the floor, and a wrist from its middle. */
const held = { ahead: 0.31, between: 0.52, foot: 0.68, grip: 0.2, side: 0.18, near: 0.07 };
/** Two hands hold it: its part of the size in which it is worn. */
export const heldSize = 0.78;

/** When each line begins, in seconds. */
const starts = cureHangarConversation.reduce<number[]>((all, [, ticks]) => [...all, all[all.length - 1] + ticks / 60], [0]);
export const hangarLength = starts[starts.length - 1];
/** From here on she smiles at him. */
export const smilesAt = hangarLength - 1.5;
/** How long line `n` is. */
const lasts = (n: number) => starts[n + 1] - starts[n];
export const hangarSeconds = (line: number, ticks: number) => (starts[line] ?? hangarLength) + ticks / 60;

const place: Shot = { size: 'wide', frame: [1.1, 1.05, 152, 6.4, 0.7, 36, -0.7, 0.5] };
const apart: Shot = { size: 'two', frame: [1.15, 1.12, 98, 3.5, 0.12, 32, -0.25, 0.6] };
const ashamed: Shot = { size: 'close', frame: [0.02, 1.27, 72, 1.4, -0.04, 27, -0.12, 0.65] };
const carried: Shot = { size: 'close', frame: [0.06, 1.3, -24, 1.22, 0.02, 29, -0.05, 0.7] };
// From here on the pictures of the first parcel.
const pair: Shot = { size: 'two', frame: [0.8, 1.05, -90, 3.4, 0.26, 31, -0.3, 0.62] };
const hands: Shot = { size: 'detail', frame: [0.73, 1.12, -90, 1.35, 0.16, 27, -0.12, 0.6] };
const shoulder: Shot = { size: 'shoulder', frame: [1.1, 1.24, 149, 2.75, 0.36, 33, 0, 0.6] };
const listens: Shot = { size: 'close', frame: [0.08, 1.31, 39, 1.32, 0.06, 32, -0.12, 0.72] };
// Leave room for both faces when Voss turns back to the courier.
const pleads: Shot = { size: 'two', frame: [0.4, 1.23, -78, 2.15, 0.12, 34, -0.16, 0.65] };
const weapons: Shot = { size: 'two', frame: [0.8, 1.2, 84, 3.3, 0.14, 32, -0.2, 0.6] };
const sergeant: Shot = { size: 'close', frame: [0.05, 1.34, 34, 1.5, 0, 28, -0.1, 0.62] };
const rises: Shot = { size: 'two', frame: [0.55, 0.95, 66, 3, 0.08, 32, -0.15, 0.6] };
const wounded: Shot = { size: 'close', frame: [0.05, 0.92, 36, 1.4, 0.06, 28, -0.08, 0.62] };
const smiles: Shot = { size: 'close', frame: [0.06, 1.28, 30, 1.25, 0, 28, -0.08, 0.72] };

/** Where somebody kneels or stands next to another: `m` metres in front of him, on the side the hangar is open. */
const beside = (p: Point, dx: number, dz: number): Point => ({ x: p.x + dx, z: p.z + dz });

export class HangarScene {
  readonly cuts: Cut[];
  private readonly atRuiz: Point;
  private readonly atSam: Point;
  private readonly vossAtSam: Point;
  constructor(
    private readonly cast: HangarCast,
    private readonly at: HangarPlaces,
    private readonly floor: number,
  ) {
    this.atRuiz = beside(at.ruiz, -1.7, 0.35);
    this.atSam = beside(at.sam, -1.25, -0.55);
    this.vossAtSam = beside(at.sam, 0.55, -1.15);
    const cut = (shot: Shot, seconds: number, a: Point, b: Point): Cut => ({ shot, seconds, a, b, floor });
    const ruiz = [cut(weapons, 0.48 * lasts(5), at.ruiz, this.atRuiz), cut(sergeant, 0.52 * lasts(5), at.ruiz, this.atRuiz)],
      sam = [
        cut(rises, lasts(7), at.sam, this.atSam),
        // He is back on one knee after 0.7 s. Give his face the end of the warning before her reaction.
        cut(rises, 0.9, at.sam, this.atSam),
        cut(wounded, smilesAt - starts[8] - 0.9, at.sam, this.atSam),
        cut(smiles, 1.5, this.atSam, at.sam),
      ];
    this.cuts = [
      cut(place, lasts(0), arrives, desk),
      // The confession is long: her face, the one who carried it, and her face again when she comes to whose fault it was.
      cut(apart, 0.3 * lasts(1), desk, arrives),
      cut(ashamed, 0.27 * lasts(1), desk, arrives),
      cut(carried, 0.18 * lasts(1), arrives, desk),
      cut(ashamed, 0.25 * lasts(1), desk, arrives),
      cut(carried, lasts(2), arrives, desk),
      cut(pair, 0.55 * lasts(3), gives, takes),
      cut(hands, 0.45 * lasts(3) + gift.hers - lasts(3), gives, takes),
      cut(shoulder, 0.4 * (lasts(4) + lasts(3) - gift.hers), takes, gives),
      cut(listens, 0.26 * (lasts(4) + lasts(3) - gift.hers), takes, gives),
      cut(pleads, 0.34 * (lasts(4) + lasts(3) - gift.hers), gives, takes),
      ...(cast.ruiz === undefined ? [cut(shoulder, lasts(5), takes, gives)] : ruiz),
      cut(pleads, lasts(6), gives, takes),
      ...(cast.sam === undefined ? [cut(listens, lasts(7) + lasts(8) + lasts(9), takes, gives)] : sam),
    ];
  }
  /** The foot of the cure while it goes from one to the other, and the way its window looks. */
  carried(t: number): [x: number, y: number, z: number, yaw: number] | undefined {
    const s = t - starts[handsOverAt];
    if (s < 0 || t >= starts[handsOverAt + 2]) return undefined;
    const apart = Math.hypot(takes.x - gives.x, takes.z - gives.z),
      most = apart - held.ahead,
      way = held.ahead + (held.between * apart - held.ahead) * ease(0.3, gift.out, s) + (most - held.between * apart) * ease(gift.gone - 0.1, gift.hers, s),
      k = way / apart;
    return [
      gives.x + (takes.x - gives.x) * k,
      this.floor + held.foot + 0.05 * Math.sin(Math.PI * ease(0.3, gift.hers, s)),
      gives.z + (takes.z - gives.z) * k,
      toward(gives, takes),
    ];
  }
  /** Who does what, `t` seconds into the conversation, which began at tick `zero`. */
  *roles(t: number, zero: number): Generator<[number, FilmRole]> {
    const { cast, at, floor } = this,
      line = starts.findIndex(start => start > t) - 1,
      since = zero + Math.round(starts[Math.max(0, line)] * 60);
    const spot = (p: Point, to: Point): [number, number, number] => [p.x, p.z, toward(p, to)];
    const toRuiz = line === 5 && cast.ruiz !== undefined,
      toSam = line >= 7 && cast.sam !== undefined;
    if (toSam) {
      const { sam } = this.at,
        up = ease(starts[7] + 0.25, starts[7] + 1.2, t) * (1 - ease(starts[8] + 0.1, starts[8] + 0.7, t));
      yield [
        cast.sam!,
        {
          take: 1,
          at: spot(sam, this.atSam),
          does: up > 0.5 ? 'stand' : 'kneel',
          since,
          watch: line === 8 ? cast.voss : cast.her,
          mood: { pain: line === 9 ? 0.25 : 0.55 + 0.4 * up, resolve: line === 7 ? 0.7 : 0, relief: line === 9 ? 0.85 : 0, guard: 0.4 },
        },
      ];
      yield [
        cast.her,
        { take: 4, at: spot(this.atSam, sam), does: 'stand', since, watch: cast.sam, mood: { fear: line === 9 ? 0 : 0.3, relief: line === 9 ? 0.95 : 0.1, resolve: line === 9 ? 0.4 : 0 } },
      ];
      yield [cast.voss, { take: 3, at: spot(this.vossAtSam, sam), does: line === 8 ? 'talk' : 'stand', since, watch: cast.sam, mood: { resolve: 0.6, grief: 0.1 } }];
      return;
    }
    if (toRuiz) {
      yield [cast.ruiz!, { take: 1, at: spot(at.ruiz, this.atRuiz), does: 'talk', since, watch: cast.her, mood: { resolve: 0.5, relief: 0.25 } }];
      yield [cast.her, { take: 3, at: spot(this.atRuiz, at.ruiz), does: 'listen', since, watch: cast.ruiz, mood: { resolve: 0.45, relief: 0.2 } }];
      return;
    }
    if (line < 3) {
      // Busy with nothing at her desk; only at "not on you" does she look up.
      const looks = t > starts[2] - 1.5;
      yield [
        cast.voss,
        {
          take: 1,
          at: [desk.x, desk.z, toward(desk, { x: desk.x - 0.2, z: desk.z + 0.95 })],
          does: line === 1 && t > starts[1] + 3 ? 'talk' : 'stand',
          since,
          watch: looks ? cast.her : [desk.x - 0.6, floor + 0.95, desk.z + 0.75],
          mood: { grief: looks ? 0.75 : 0.6, fear: 0.25 },
        },
      ];
      yield [cast.her, { take: 1, at: spot(arrives, desk), does: 'stand', since, watch: cast.voss, mood: { fear: line === 0 ? 0.25 : 0.05, grief: line === 2 ? 0.75 : 0.3, resolve: line === 2 ? 0.45 : 0.1, guard: 0.4 } }];
      return;
    }
    const since3 = t - starts[3],
      // Nothing once it is on her back.
      at3 = this.carried(t),
      lets = ease(gift.both, gift.gone, since3),
      reaches = ease(gift.out - 0.45, gift.both, since3);
    // Both hands at its sides, from the side of whoever holds it.
    const hold = (from: Point, w: number) => {
      if (!at3 || w < 0.05) return undefined;
      const dx = from.x - at3[0],
        dz = from.z - at3[2],
        d = Math.hypot(dx, dz),
        ux = dx / d,
        uz = dz / d,
        y = at3[1] + held.grip,
        side = held.side + 0.12 * (1 - w),
        x = at3[0] + ux * (held.near + 0.2 * (1 - w)),
        z = at3[2] + uz * (held.near + 0.2 * (1 - w));
      return [x + uz * side, y, z - ux * side, x - uz * side, y, z + ux * side];
    };
    yield [
      cast.voss,
      {
        take: 2,
        at: spot(gives, takes),
        does: since3 > gift.gone + 0.3 ? 'talk' : 'stand',
        since,
        watch: at3 && since3 < 0.5 ? [at3[0], floor + 1, at3[2]] : cast.her,
        grips: hold(gives, 1 - lets),
        mood: { grief: line === 3 ? 0.4 : 0.15, resolve: 0.55, fear: line === 4 ? 0.2 : 0 },
      },
    ];
    yield [
      cast.her,
      {
        take: 2,
        at: spot(takes, gives),
        does: 'stand',
        since,
        watch: at3 && ((since3 > 0.3 && since3 < gift.hers) || (t > starts[4] + 3.6 && t < starts[4] + 4.6)) ? [at3[0], floor + 1, at3[2]] : cast.voss,
        grips: hold(takes, reaches),
        mood: { resolve: 0.7, grief: 0.2, guard: 0.3 },
      },
    ];
  }
}
