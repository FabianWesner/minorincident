// Both hands on what she holds before her own eyes. The weapon stands where the eye wants it, and the arms come to it.
import type { Figure } from '../../core/figure';
import { cross, mix, qbasis, qconj, qmul, qrel, qrot, unit, type Vec } from '../../core/math';
import { Solved } from '../../core/pose';
import { B, type Skeleton } from '../../core/skeleton';
import type { Weapon } from '../../core/weapons';
import type { EyeArms } from './eyeArms';
import { between, type Frame } from './eyeStances';

type Local = (x: number, y: number, z: number) => Vec;
/** An arm is never quite straight. Before the lens it starts further ahead, by what it is short of: the shoulder is never in the picture. */
const bent = 0.93;
const half = [0, 1, 0, 0];
const plus = (a: Vec, b: Vec) => Array.from(a, (v, k) => v + b[k]);

export class EyeGrip {
  private readonly solve: Solved;
  constructor(private readonly s: Skeleton) { this.solve = new Solved(s); }

  /** The drawn weapon against the one of the stances, whose X always runs to the end that strikes. */
  private drawn(w: Weapon, turn: Vec) { return Array.from(w.reversed ? qmul([], turn, half) : turn); }

  /** The right hand, closed round the grip with the forearm behind it. */
  private right(w: Weapon, held: Frame, back: Vec) {
    const q = held.turn;
    if (w.kind === 'two' || w.kind === 'one') return this.fist(qrot([], q, [1, 0, 0]), back);
    // Barrel along the fingers, the thumb above.
    const d = qrot([], q, [-1, 0, 0]), up = qrot([], q, [0, 1, 0]);
    return qbasis([], cross([], d, up), d, up);
  }
  /** A fist round a handle that runs along `z`. */
  private fist(z: Vec, back: Vec): number[] {
    const x = unit(cross([], back, z));
    return Array.from(qbasis([], x, cross([], z, x), z));
  }
  /** Where the left palm lies, and its turn; nothing: that hand is free. */
  private left(w: Weapon, size: number, held: Frame, back: Vec, arms: EyeArms): Frame | undefined {
    const q = held.turn, on = (x: number, y: number, z: number) => plus(held.at, qrot([], q, [x, y, z])), axis = (x: number, y: number, z: number) => qrot([], q, [x, y, z]);
    if (w.kind === 'two') return { at: on((w.second ?? -0.1) * size, 0, 0), turn: this.fist(axis(-1, 0, 0), back) };
    if (w.kind === 'one' || w.kind === 'thrown') return;
    const fill = w.feed ? arms.filling : 0;
    if (w.kind === 'pistol') {
      // Round the fingers of the right one.
      const palm = axis(0, -0.25, -0.97), z = unit(cross([], palm, axis(-0.86, 0.5, 0)));
      return { at: on(mix(0.012, w.feed!.at[0] * size, fill), mix(-0.022, w.feed!.at[1] * size - 0.05, fill), -0.03 * (1 - fill)), turn: Array.from(qbasis([], palm, cross([], z, palm), z)) };
    }
    const [near, far, under] = w.fore!, x = mix(near, far, 0.3) - (w.pump ?? 0) * arms.pumped, feed = w.feed?.at ?? [x, under];
    // Palm under the fore-end, a little round its left side; the fingers across and ahead.
    const palm = axis(0, -0.94, 0.34), z = unit(cross([], palm, axis(-0.6, 0, -0.8)));
    return { at: on(mix(x, feed[0], fill) * size, mix(under, feed[1] - 0.06, fill) * size, 0), turn: Array.from(qbasis([], palm, cross([], z, palm), z)) };
  }

  /** Brings the arms of `turns` to the weapon at `held`. `share`: how much of it; the rest is what the figure does, whose joints are at `place`. */
  pose(f: Figure, w: Weapon, held: Frame, share: number, arms: EyeArms, turns: Float64Array, place: (joint: string) => number[], local: Local, free: Frame) {
    const { s, solve } = this, size = w.scale * f.sheet.tool, hand = (i: number) => turns.subarray(B.hand[i] * 4, B.hand[i] * 4 + 4);
    const back = [local(0.35, -0.55, -1), local(-0.35, -0.55, -1)];
    const wrists = [place('handL'), place('handR')];
    const own = f.weapon === w && share < 1;
    // As the figure holds it just now: it comes up from there.
    const before: Frame | undefined = own ? { at: plus(wrists[1], qrot([], hand(1), f.inHand.at)), turn: this.drawn(w, qmul([], hand(1), f.inHand.turn)) } : undefined;
    const now = before ? between(before, held, share) : held;
    const grips = (of: Frame) => {
      const right = this.right(w, of, back[1]), l = this.left(w, size, of, back[0], arms) ?? free;
      return [{ at: l.at.map((v, k) => v - qrot([], l.turn, s.grip[0])[k]), turn: l.turn }, { at: of.at.map((v, k) => v - qrot([], right, s.grip[1])[k]), turn: Array.from(right) }];
    };
    // Each hand keeps to the weapon on the whole way.
    const wanted = grips(now).map((to, i) => {
      if (!before) return to;
      const from = { at: wrists[i], turn: Array.from(hand(i)) };
      if (!i && (w.kind === 'one' || w.kind === 'thrown')) return between(from, to, share);
      const seen = (x: Frame, of: Frame): Frame => ({ at: Array.from(qrot([], qconj([], of.turn), x.at.map((v, k) => v - of.at[k]))), turn: Array.from(qrel([], of.turn, x.turn)) });
      // It comes to the weapon below the picture.
      const t = between(seen(from, before), seen(to, now), Math.min(1, share * 2.5));
      return { at: plus(now.at, qrot([], now.turn, t.at)), turn: Array.from(qmul([], now.turn, t.turn)) };
    });
    const slide = wanted.map((to, i) => {
      const arm = B.arm[i], shoulder = place(i ? 'armR' : 'armL'), way = to.at.map((v, k) => v - shoulder[k]), far = Math.hypot(...way), short = Math.max(0, far - bent * (s.upper + s.fore));
      const by = way.map(v => (v / far) * short);
      for (let k = 0; k < 3; k++) solve.at[arm][k] = shoulder[k] + by[k];
      const elbow = place(i ? 'foreArmR' : 'foreArmL'), low = local(i ? -0.55 : 0.55, -1, -0.2);
      solve.reach(arm, to.at, s.upper, s.fore, elbow.map((v, k) => mix((v - (shoulder[k] + wrists[i][k]) / 2) * 8, low[k], share)), true, 1);
      turns.set(solve.Q[arm], arm * 4); turns.set(solve.Q[arm + 1], (arm + 1) * 4); turns.set(to.turn, (arm + 2) * 4);
      return by;
    });
    const inHand = { at: Array.from(qrot([], qconj([], wanted[1].turn), now.at.map((v, k) => v - wanted[1].at[k]))), turn: Array.from(qrel([], wanted[1].turn, this.drawn(w, now.turn))) };
    return { slide, inHand, held: now };
  }
  /** A point of the drawn weapon, along, up and right from its grip, in metres of its model. */
  point(w: Weapon, size: number, held: Frame, p: Vec) { return plus(held.at, qrot([], this.drawn(w, held.turn), Array.from(p, v => v * size))); }
}
