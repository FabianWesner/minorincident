// Getting out of something high or low: feet first, one after the other, a hand on the frame, and the trunk stays over the feet.
// Planned from the seat, the footholds and the ground; the walking figure takes over where the feet stand.
import { clamp, ease, mix, qaxis, qeuler, qmul, qrot, qslerp, type Vec } from './math';
import { Solved } from './pose';
import { B, type Skeleton } from './skeleton';
import { Skinning } from './skinning';

export type Doorway = {
  /** Middle of each foothold where a sole stands, from the edge of the floor to the ground. */
  treads: number[][];
  /** The heading out. */
  yaw: number;
  /** What a hand finds beside the way out, and which one: 0 left, 1 right. */
  rail?: number[];
  hand: 0 | 1;
  /** Out of a low seat: the first foot stands on the ground before the body leaves the cushion. */
  low: boolean;
};
type Step = { from: number; to: number; at: number[] };
const forward = (yaw: number) => qaxis([], 0, 1, 0, yaw);
const add = (a: Vec, b: Vec) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Seconds: up from the seat to the edge, one foothold to the next, and how much sooner the other foot leaves. */
const rise = { low: 0.3, high: 0.34 }, stride = 0.25, early = 0.05;
/** Metres a second over the cushions. */
const across = 2.2;

export class Alight {
  private readonly solve: Solved;
  readonly skin: Skinning;
  private readonly turns = new Float64Array(64);
  private readonly seat: Float64Array;
  private readonly seatHip = [0, 0, 0];
  private readonly seatFeet = [[0, 0, 0], [0, 0, 0]];
  private readonly toes: number[];
  private door!: Doorway;
  private seatYaw = 0;
  private fit = 1;
  /** Seconds until she stands at the edge. */
  up = 0;
  private readonly steps: Step[][] = [[], []];
  private hips: { t: number; at: number[] }[] = [];
  /** Seconds: her feet have found the ground; all of it is over. */
  landed = 0;
  done = 0;
  /** The furthest a foot that stands has been from its place, m. */
  miss = 0;

  constructor(readonly s: Skeleton) {
    this.solve = new Solved(s);
    this.skin = new Skinning(s);
    this.seat = this.skin.local.slice();
    this.toes = [s.joints.indexOf('footL'), s.joints.indexOf('footR')];
  }

  /** From the pose she sits in: its turns, its hip, its ankles (all in the world), the heading of the seat and how small she is drawn there. */
  begin(seat: Pick<Skinning, 'local' | 'hip' | 'place'>, seatYaw: number, fit: number, door: Doorway) {
    const { s } = this, { treads, low, hand } = door, stand = s.at[0][1];
    this.door = door; this.seatYaw = seatYaw; this.fit = fit;
    this.seat.set(seat.local);
    for (let k = 0; k < 3; k++) this.seatHip[k] = seat.hip[k];
    this.toes.forEach((j, i) => { for (let k = 0; k < 3; k++) this.seatFeet[i][k] = seat.hip[k] + (seat.place[j][k] - seat.hip[k]) * fit; });
    const up = this.up = Math.max(low ? rise.low : rise.high, Math.hypot(seat.hip[0] - treads[0][0], seat.hip[2] - treads[0][2]) / across), lead = 1 - hand, last = treads.length - 1, turn = forward(door.yaw);
    const sole = (n: number, foot: number) => add(treads[n], qrot([], turn, [(foot ? -1 : 1) * s.hipSide, s.ankle, 0]));
    this.steps[0] = []; this.steps[1] = [];
    // Both feet to the edge first, the one that goes on a little ahead of the other. Out of a low seat it goes over the sill at once.
    if (!low) {
      this.steps[lead].push({ from: 0, to: up * 0.75, at: sole(0, lead) });
      this.steps[hand].push({ from: up * 0.25, to: up, at: sole(0, hand) });
    }
    const start = low ? 0.04 : up - 0.04;
    for (let n = 1; n <= last; n++) {
      const foot = n % 2 ? lead : hand, from = start + (n - 1) * (stride - early);
      this.steps[foot].push({ from, to: from + (low ? rise.low : stride), at: sole(n, foot) });
    }
    const first = last % 2 ? lead : hand;
    this.landed = this.steps[first].at(-1)!.to;
    this.steps[1 - first].push({ from: this.landed - early * 0.5, to: this.landed + stride * 1.1, at: sole(last, 1 - first) });
    this.miss = 0;
    this.done = this.landed + stride * 1.1 + 0.04;
    // The hip goes with the foot that lands and never waits behind it.
    const edge = treads[0], over = (n: number, share: number, high: number) => {
      const a = treads[n], b = treads[Math.max(0, n - 1)];
      return [mix(b[0], a[0], share), a[1] + stand * high, mix(b[2], a[2], share)];
    };
    this.hips = [{ t: 0, at: [...this.seatHip] }];
    if (low) this.hips.push({ t: this.landed, at: [mix(edge[0], treads[last][0], 0.3), Math.max(this.seatHip[1] + 0.03, treads[last][1] + stand * 0.72), mix(edge[2], treads[last][2], 0.3)] });
    else {
      this.hips.push({ t: up, at: over(0, 1, 0.8) });
      for (let n = 1; n <= last; n++) this.hips.push({ t: start + (n - 1) * (stride - early) + stride, at: over(n, 0.72, 0.9) });
    }
    this.hips.push({ t: this.done, at: over(last, 1, 1) });
  }

  private hip(t: number) {
    const { hips } = this, n = Math.max(1, hips.findIndex(h => t < h.t)), b = t >= hips.at(-1)!.t ? hips.at(-1)! : hips[n], a = t >= hips.at(-1)!.t ? b : hips[n - 1];
    if (a === b) return [...b.at];
    const u = clamp((t - a.t) / (b.t - a.t), 0, 1), i = hips.indexOf(a), before = hips[i - 1], after = hips[i + 2];
    const span = b.t - a.t, speed = (k: number, end: boolean) => {
      const p = end ? a : before, q = end ? after : b;
      return p && q ? ((q.at[k] - p.at[k]) / (q.t - p.t)) * span : 0;
    };
    // The way out has no stops; the height settles on every foothold.
    return a.at.map((x, k) => {
      if (k === 1) return mix(x, b.at[1], ease(0, 1, u));
      const m = speed(k, false), n = speed(k, true), u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * x + (u3 - 2 * u2 + u) * m + (3 * u2 - 2 * u3) * b.at[k] + (u3 - u2) * n;
    });
  }

  /** Ankle and how far its heel is up. `stand`: where the walking figure has it, for the last step. */
  private foot(i: number, t: number, stand?: Skinning): { at: number[]; pitch: number; stands: boolean } {
    const list = this.steps[i];
    let at = this.seatFeet[i];
    for (const [n, step] of list.entries()) {
      let to = step.at;
      if (n === list.length - 1 && stand) {
        const own = stand.place[this.toes[i]];
        if (Math.hypot(own[0] - to[0], own[2] - to[2]) < 0.2) to = own;
      }
      if (t < step.from) break;
      if (t >= step.to) { at = to; continue; }
      const u = (t - step.from) / (step.to - step.from), fall = at[1] - to[1], flat = ease(0, 0.8, u), sill = this.door.low && !n ? this.door.treads[0][1] + this.s.ankle + 0.05 : -Infinity;
      const y = Math.max(mix(at[1], to[1], ease(0.3, 1, u)) + (0.05 + 0.04 * clamp(-fall / 0.2, 0, 1)) * Math.sin(Math.PI * u), sill - 9 * ease(0.45, 0.75, u));
      return { at: [mix(at[0], to[0], flat), y, mix(at[2], to[2], flat)], pitch: 0.42 * ease(0, 0.35, u) * ease(1.06, 0.8, u), stands: false };
    }
    return { at, pitch: 0, stands: at !== this.seatFeet[i] };
  }

  /** How small she is drawn: her own size again once she stands on her feet. */
  size(t: number) { return mix(this.fit, 1, ease(0, this.landed * 0.7, t)); }

  /** `walk`: the walking figure, which stands or goes on where she lands. */
  draw(t: number, walk: Skinning, walkHip: Vec) {
    const { solve, s, skin, turns, door } = this, { Q, at } = solve, { up } = this, size = this.size(t);
    const turned = ease(0, up * 1.15, t), diff = Math.atan2(Math.sin(door.yaw - this.seatYaw), Math.cos(door.yaw - this.seatYaw));
    const frame = forward(this.seatYaw + diff * turned), local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    at[B.hip] = this.hip(t);
    const hip = at[B.hip], bob = Math.sin(Math.PI * ease(this.landed - 0.12, this.done, t));
    // Under the frame she ducks a little. Landing, knees and trunk give way by a hand's breadth.
    const duck = (door.low ? 0.5 : 0.3) * ease(0, up * 0.7, t) * ease(this.landed + 0.06, up * 0.9, t);
    const tilt = 0.12 + duck + 0.13 * bob;
    qmul(Q[B.hip], frame, qaxis([], 1, 0, 0, tilt * 0.35));
    solve.put(B.belly);
    for (const b of [B.belly, B.chest]) { qmul(Q[b], frame, qaxis([], 1, 0, 0, tilt * (b === B.belly ? 0.7 : 1))); solve.put(b); }
    qmul(Q[B.head], frame, qeuler([], 0, 0.1 + tilt * 0.45, 0));
    const toe = [0, 0];
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, leg = B.leg[i], arm = B.arm[i], { at: goal, pitch, stands } = this.foot(i, t, walk);
      solve.put(leg);
      const off = solve.reach(leg, goal.map((x, k) => hip[k] + (x - hip[k]) / size), s.thigh, s.shin, local(side * 0.25, 0, 1), false, 1);
      if (stands && t < this.landed) this.miss = Math.max(this.miss, off);
      qmul(Q[B.foot[i]], frame, qeuler([], side * 0.1, pitch, 0));
      toe[i] = 0;
      solve.put(arm);
      // The free arm keeps the balance, a little away from the body.
      const long = s.upper + s.fore, free = add(at[arm], local(side * long * (0.34 + 0.1 * bob), -0.82 * long, long * (0.18 + 0.12 * duck)));
      let w = 0;
      const wrist = free, palm = qmul([], frame, qeuler([], 0, -0.25, side * 0.35));
      if (door.rail && i === door.hand) {
        const rail = door.rail.map((x, k) => hip[k] + (x - hip[k]) / size), far = Math.hypot(...rail.map((x, k) => x - at[arm][k]));
        w = ease(0.04, 0.2, t) * ease(this.landed + 0.02, this.landed - 0.12, t) * ease(1.45 * long, 1.12 * long, far);
        const flat = qmul([], frame, qaxis([], 1, 0, 0, -1.9)), pad = qrot([], flat, s.grip[i]);
        for (let k = 0; k < 3; k++) wrist[k] = mix(wrist[k], rail[k] - pad[k], w);
        qslerp(palm, palm.slice(), flat, w);
      }
      solve.reach(arm, wrist, s.upper, s.fore, local(side * 0.7, -0.6, -0.8), true, 1);
      qmul(Q[B.hand[i]], palm, [0, 0, 0, 1]);
    }
    Q.forEach((q, b) => turns.set(q, b * 4));
    const grips = [0, 1].map(i => 0.25 + (door.rail && i === door.hand ? 0.45 * ease(0.1, 0.2, t) * ease(this.landed, this.landed - 0.1, t) : 0));
    skin.write(turns, hip, solve.collar, toe, grips);
    const from = ease(0.18, 0, t), on = ease(this.landed + 0.05, this.done, t);
    if (from) for (let j = 0; j < skin.local.length; j += 4) { const q = skin.local.subarray(j, j + 4); qslerp(q, q.slice(), this.seat.subarray(j, j + 4), from); }
    if (on) {
      for (let j = 0; j < skin.local.length; j += 4) { const q = skin.local.subarray(j, j + 4); qslerp(q, q.slice(), walk.local.subarray(j, j + 4), on); }
      for (let k = 0; k < 3; k++) skin.hip[k] = mix(skin.hip[k], walkHip[k], on);
    }
    return skin;
  }
}
