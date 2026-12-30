// A planned pose as a list of numbers, in the words of an animator: where the hip is, how the back bends, where hands and feet
// are. Everything can be mixed, keyed and changed at any moment. `solve` turns it into turns of the 16 bodies.
import { clamp, cross, dot, qaxis, qbasis, qeuler, qexp, qmul, qnorm, qrel, qrot, qslerp, type Vec } from './math';
import { B, easy, grasp, limits, N, parentOf, type Skeleton } from './skeleton';

/** Places in the list. Angles in radians; forward bends are positive, roll and side bend are positive to the figure's right. */
export const P = {
  hip: 0, yaw: 3, pitch: 4, roll: 5,
  /** forward, side, turn */
  belly: 6, chest: 9,
  /** turn, nod, tilt; `headFree` 0: against the front of the figure, 1: against the chest. */
  head: 12, headFree: 15,
  arm: [16, 36], leg: [56, 74], curl: 92, front: 94, size: 95,
} as const;
/** Within an arm. `reach` 0: by the angles, 1: the wrist is at `hand` with the elbow towards `elbowTo`. `hold` 1: the hand is turned as `turn`. */
export const A = { swing: 0, out: 1, twist: 2, elbow: 3, roll: 4, wrist: 5, cock: 6, reach: 7, hand: 8, elbowTo: 11, hold: 14, turn: 15, shrug: 19 } as const;
/** Within a leg. `free` 0: the ankle is at `ankle`, the foot turned as `turn`, the knee towards `kneeTo`; 1: by the angles. `air` 1: the foot stands on nothing, the ankle's limits come first. */
export const L = { ankle: 0, turn: 3, toe: 7, kneeTo: 8, free: 11, lift: 12, out: 13, twist: 14, knee: 15, foot: 16, air: 17 } as const;
const quats = [P.arm[0] + A.turn, P.arm[1] + A.turn, P.leg[0] + L.turn, P.leg[1] + L.turn];
export type Pose = Float64Array;
/** Everything to zero, and every turn to no turn: four zeros are none, and break whatever is blended with them. */
export function clear(p: Pose): Pose {
  p.fill(0);
  for (const q of quats) p[q + 3] = 1;
  return p;
}
export function newPose(): Pose {
  const p = clear(new Float64Array(P.size));
  for (const a of P.arm) p[a + A.elbowTo + 2] = -1;
  for (const l of P.leg) p[l + L.kneeTo + 2] = 1;
  return p;
}
/** What is told in the world and counts only with a weight: hand and elbow with `reach`, the hand's turn with `hold`, ankle, foot and knee without `free`. */
export const told = [
  ...P.arm.flatMap((a) => [{ at: a + A.hand, long: 6, by: a + A.reach, none: 0 }, { at: a + A.turn, long: 4, by: a + A.hold, none: 0 }]),
  ...P.leg.map((l) => ({ at: l, long: L.kneeTo + 3, by: l + L.free, none: 1 })),
];
/** Between a pose that tells such a thing and one that does not, it holds: the other has only the middle of the world and its heading there. */
export function keepTold(o: Pose, a: Pose, b: Pose) {
  for (const { at, long, by, none } of told) if ((a[by] === none) !== (b[by] === none)) { const from = a[by] === none ? b : a; for (let k = at; k < at + long; k++) o[k] = from[k]; }
}
const placed = [P.hip, ...P.arm.flatMap((a) => [a + A.hand, a + A.elbowTo]), ...P.leg.flatMap((l) => [l + L.ankle, l + L.kneeTo])];
/** The same pose in a world turned by `yaw` about its middle; its own headings (`yaw`, `front`) stay as they are. */
export function turnPose(p: Pose, yaw: number) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw), r = qaxis([0, 0, 0, 1], 0, 1, 0, yaw);
  for (const o of placed) { const x = p[o], z = p[o + 2]; p[o] = x * cs + z * sn; p[o + 2] = z * cs - x * sn; }
  for (const o of quats) { const q = p.subarray(o, o + 4); qmul(q, r, q); }
  return p;
}
/** The same pose elsewhere on the ground. */
export function shiftPose(p: Pose, x: number, z: number) {
  for (const o of [P.hip, ...P.arm.map(a => a + A.hand), ...P.leg.map(l => l + L.ankle)]) { p[o] += x; p[o + 2] += z; }
}
export function mixPose(o: Pose, a: Pose, b: Pose, t: number) {
  if (t <= 0) return void (o !== a && o.set(a));
  if (t >= 1) return void (o !== b && o.set(b));
  // Mixed into itself, what it told is asked for only afterwards: from a copy, or a hand without a place is drawn to the middle of the world.
  if (o === a) { own.set(a); a = own; } else if (o === b) { own.set(b); b = own; }
  const s = 1 - t;
  for (const q of quats) if (a[q] * b[q] + a[q + 1] * b[q + 1] + a[q + 2] * b[q + 2] + a[q + 3] * b[q + 3] < 0) for (let k = 0; k < 4; k++) flip[q + k] = -1;
  for (let i = 0; i < P.size; i++) o[i] = a[i] * s + b[i] * t * flip[i];
  for (const q of quats) {
    const l = 1 / Math.hypot(o[q], o[q + 1], o[q + 2], o[q + 3]);
    for (let k = 0; k < 4; k++) { o[q + k] *= l; flip[q + k] = 1; }
  }
  keepTold(o, a, b);
}
const flip = new Float64Array(P.size).fill(1), own = new Float64Array(P.size);

const q1 = [0, 0, 0, 1], q2 = [0, 0, 0, 1], q3 = [0, 0, 0, 1], x = [0, 0, 0], y = [0, 0, 0], z = [0, 0, 0], d = [0, 0, 0], v = [0, 0, 0], w = [0, 0, 0];
/** Bend about X and Z, then turn about the bone: the same three numbers that `Body.bend` measures. */
/** Bend and spread together stay below half a turn: beyond it the same pose has other numbers, at the far end of what the joint allows. */
export function rounded(o: number[]) {
  const e = Math.hypot(o[0], o[1]);
  if (e > 3) { o[0] *= 3 / e; o[1] *= 3 / e; }
  return o;
}
export function swingTwist(o: Vec, bx: number, bz: number, turn: number) {
  qexp(q2, bx, 0, bz);
  return qmul(o, q2, qaxis(q3, 0, 1, 0, turn));
}
/** Bend about X and Z and turn about the bone of a child against its parent. */
export function bendOf(o: number[], parent: Vec, child: Vec) {
  const r = qrel(q3, parent, child), sg = r[3] < 0 ? -1 : 1, rx = r[0] * sg, ry = r[1] * sg, rz = r[2] * sg, rw = r[3] * sg, l = Math.hypot(ry, rw) || 1, ty = ry / l, tw = rw / l, sx = rx * tw + rz * ty, sz = rz * tw - rx * ty, e = Math.hypot(sx, sz), k = e < 1e-9 ? 2 : (2 * Math.atan2(e, l)) / e;
  o[0] = sx * k; o[1] = sz * k; o[2] = 2 * Math.atan2(ty, tw);
  return o;
}
/** What the solved pose consists of; the figure reads it. */
const mid = [0, 0, 0, 1], bent = [0, 0, 0];
const wide = [0, -0.1, 0.1, -0.25, 0.25, -0.5, 0.5, -0.8, 0.8, -1.1, 1.1, -1.5, 1.5];
export class Solved {
  readonly Q = Array.from({ length: N }, () => [0, 0, 0, 1]);
  /** Joints of the 16 bodies in the world. */
  readonly at = Array.from({ length: N }, () => [0, 0, 0]);
  /** Shoulder joints against the chest joint, moved by the collar bones, and the turn of the collar bones. */
  readonly shoulder: number[][];
  readonly collar = [[0, 0, 0, 1], [0, 0, 0, 1]];
  /** How far each leg misses its foot (metres). */
  readonly miss = [0, 0];
  /** Which hand is on a stick. */
  sticks = [false, false];
  /** The arms carry or prop: their upper arms turn no further than is easy. */
  props = false;
  /** What joint b allows. */
  allows(b: number) {
    return b === B.hand[0] && this.sticks[0] ? grasp[0] : b === B.hand[1] && this.sticks[1] ? grasp[1] : this.props && (b === B.arm[0] || b === B.arm[1]) ? easy[b] : limits[b];
  }
  /** How thick each forearm is with its sleeve: that high its elbow lies on the ground. */
  readonly sleeve: number[];
  constructor(readonly s: Skeleton) {
    this.sleeve = B.fore.map(b => s.shell[b].reduce((n, _, i, p) => (i % 3 ? n : Math.max(n, Math.hypot(p[i], p[i + 2]))), 0));
    this.shoulder = [s.offset[4].slice(), s.offset[7].slice()];
    const J = (n: string) => s.bind[s.joints.indexOf(n)], less = (a: number[], b: number[]) => a.map((x, k) => x - b[k]);
    this.spine = s.joints.includes('spine') ? [less(J('spine'), J('torso')), less(J('chest'), J('spine'))] : [[0, 0, 0], s.offset[2]];
    this.clavicle = ['L', 'R'].map((n, i) => (s.joints.includes('clavicle' + n) ? less(J('clavicle' + n), J('chest')) : [s.offset[B.arm[i]][0] * 0.25, s.offset[B.arm[i]][1], s.offset[B.arm[i]][2]]));
  }
  /** The drawn back has a bone more than the body, and it bends half: from belly to it and from it to the chest. */
  private readonly spine: number[][];
  private readonly clavicle: number[][];
  put(b: number, offset: Vec = this.s.offset[b]) {
    const p = parentOf[b], o = this.at[b];
    if (b === 2) {
      const half = qslerp(mid, this.Q[1], this.Q[2], 0.5);
      qrot(o, this.Q[1], this.spine[0]);
      qrot(bent, half, this.spine[1]);
      for (let k = 0; k < 3; k++) o[k] += bent[k] + this.at[1][k];
      return;
    }
    qrot(o, this.Q[p], offset);
    for (let k = 0; k < 3; k++) o[k] += this.at[p][k];
  }
  /** Keep joint b within what a person can do. */
  /** Turn of the head against the chest a tick ago; NaN: not known, as in a trial. */
  facing = NaN;
  /** A head turned as far as it goes stays on that side, however far round it should look, and changes sides through the front only, in 3 steps at least. */
  private neck(t: number, low: number, high: number) {
    const was = this.facing;
    if (Number.isNaN(was)) return clamp(t, low, high);
    const round = t - Math.sign(t) * 2 * Math.PI, to = Math.abs(t) > Math.PI / 2 && Math.abs(round - was) < Math.abs(t - was) ? round : t;
    return clamp(clamp(to, low, high), was - 0.6, was + 0.6);
  }
  private human(b: number) {
    const m = this.allows(b), r = qrel(q1, this.Q[parentOf[b]], this.Q[b]);
    if (r[3] < 0) for (let k = 0; k < 4; k++) r[k] = -r[k];
    const l = Math.hypot(r[1], r[3]) || 1, ty = r[1] / l, tw = r[3] / l, sx = r[0] * tw + r[2] * ty, sz = r[2] * tw - r[0] * ty, e = Math.hypot(sx, sz), k = e < 1e-9 ? 2 : (2 * Math.atan2(e, l)) / e;
    const bx = sx * k, bz = sz * k, t = 2 * Math.atan2(ty, tw), cx = clamp(bx, m[0], m[1]), cz = clamp(bz, m[2], m[3]), ct = b === 3 ? this.neck(t, m[4], m[5]) : clamp(t, m[4], m[5]);
    // An arm brought to its limit and measured again lies on it or a hair beyond, as the rounding falls: that is not beyond.
    const last = this.steady && (b === B.arm[0] || b === B.arm[1]) ? this.arms[b === B.arm[0] ? 0 : 1] : undefined, over = Math.abs(cx - bx) + Math.abs(cz - bz) + Math.abs(ct - t);
    if (last && over > 1e-7 && last[3]) this.nearest(Array.from(r), m, last);
    else if (last) { last[0] = cx; last[1] = cz; last[2] = ct; last[3] = 1; }
    if (!over) return;
    if (last) return void qmul(this.Q[b], this.Q[parentOf[b]], swingTwist(q1, last[0], last[1], last[2]));
    qmul(this.Q[b], this.Q[parentOf[b]], swingTwist(q1, cx, cz, ct));
  }
  /** Through a blow an upper arm that is asked beyond its joint goes to the nearest it can from where it was, and does not flip over to the other end. */
  steady = false;
  /** The upper arms against the chest as they were last: bend, spread, roll; and whether that is known. */
  readonly arms = [[0, 0, 0, 0], [0, 0, 0, 0]];
  /** Per bone the turn it had and the one it was brought to a tick ago, and the way it took between them (0: not known). */
  private readonly ways = Array.from({ length: N }, () => ({ from: [0, 0, 0, 0], to: [0, 0, 0, 0], way: 0 }));
  /**
   * Half a turn away both ways round are as short: the one it took a moment ago is kept while the pose fades in. A turn can be written in two ways
   * (q and -q), and which one comes out hangs on the heading and on rounding: both are written as a tick ago before the ways are compared.
   */
  private keep(b: number, to: number[], t: number) {
    const o = this.Q[b], was = this.ways[b], dot4 = (p: Vec, q: Vec) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3];
    if (was.way && dot4(o, was.from) < 0) for (let k = 0; k < 4; k++) o[k] = -o[k];
    if (was.way && dot4(to, was.to) < 0) for (let k = 0; k < 4; k++) to[k] = -to[k];
    const d = dot4(o, to), sign = (was.way = was.way && Math.abs(d) < 0.5 ? was.way : d < 0 ? -1 : 1), c = clamp(d * sign, -1, 1), a = Math.acos(c), n = Math.sin(a);
    for (let k = 0; k < 4; k++) { was.from[k] = o[k]; was.to[k] = to[k]; }
    if (n < 1e-4) return void qslerp(o, o, to, t);
    const x = Math.sin((1 - t) * a) / n, y = (Math.sin(t * a) / n) * sign;
    for (let k = 0; k < 4; k++) o[k] = o[k] * x + to[k] * y;
  }
  /** Before a blow nothing is known of the arms. */
  forget() { for (const a of this.arms) a[3] = 0; for (const w of this.ways) w.way = 0; }
  private nearest(to: number[], m: number[], o: number[]) {
    const off = (x: number, z: number, t: number) => { const a = swingTwist(q2, x, z, t); return 1 - Math.abs(a[0] * to[0] + a[1] * to[1] + a[2] * to[2] + a[3] * to[3]); };
    for (let k = 0; k < 3; k++) o[k] = clamp(o[k], m[2 * k], m[2 * k + 1]);
    rounded(o);
    let least = off(o[0], o[1], o[2]);
    for (const step of [0.2, 0.06, 0.02, 0.006, 0.002])
      for (let n = 0, on = true; n < 8 && on; n++) {
        on = false;
        for (let k = 0; k < 3; k++) for (const d of [step, -step]) {
          const was = o[k];
          o[k] = clamp(was + d, m[2 * k], m[2 * k + 1]);
          const e = off(o[0], o[1], o[2]);
          if (e < least - 1e-9 && Math.hypot(o[0], o[1]) <= 3.0001) { least = e; on = true; } else o[k] = was;
        }
      }
  }
  /** Two bones from joint b towards `goal`; `side` is where the middle joint points, `back` is true for elbows. */
  reach(b: number, goal: Vec, l1: number, l2: number, side: Vec, back: boolean, mixIn: number) {
    const c = b + 1, at = this.at[b];
    for (let k = 0; k < 3; k++) d[k] = goal[k] - at[k];
    const far = Math.max(1e-6, Math.sqrt(dot(d, d))), r = clamp(far, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.9995);
    for (let k = 0; k < 3; k++) d[k] /= far;
    let along = dot(side, d);
    for (let k = 0; k < 3; k++) v[k] = side[k] - d[k] * along;
    let l = Math.sqrt(dot(v, v));
    if (l < 1e-4) {
      // The hint lies along the limb: any other side will do.
      v[0] = -d[2]; v[1] = 0; v[2] = d[0];
      l = Math.sqrt(dot(v, v)) || 1;
    }
    for (let k = 0; k < 3; k++) v[k] /= l;
    const cosine = (l1 * l1 + r * r - l2 * l2) / (2 * l1 * r), sine = Math.sqrt(Math.max(0, 1 - cosine * cosine));
    const frame = (o: Vec, bone: Vec) => {
      // y runs up the bone, the hinge x stands across the plane of the limb.
      for (let k = 0; k < 3; k++) y[k] = -bone[k];
      cross(x, d, v);
      if (!back) for (let k = 0; k < 3; k++) x[k] = -x[k];
      cross(z, x, y);
      return qbasis(o, x, y, z);
    };
    for (let k = 0; k < 3; k++) w[k] = d[k] * cosine + v[k] * sine;
    frame(q1, w);
    const kx = w[0] * l1, ky = w[1] * l1, kz = w[2] * l1;
    w[0] = (d[0] * r - kx) / l2; w[1] = (d[1] * r - ky) / l2; w[2] = (d[2] * r - kz) / l2;
    const lower = frame(q2, w);
    along = qrel(q3, q1, lower)[0]; // keeps both turns before the first is mixed
    if (mixIn >= 1) {
      for (let k = 0; k < 4; k++) { this.Q[b][k] = q1[k]; this.Q[c][k] = lower[k]; }
    } else {
      const upper = q1.slice(), low = lower.slice();
      if (this.steady && back) { this.keep(b, Array.from(upper), mixIn); this.keep(c, Array.from(low), mixIn); }
      else { qslerp(this.Q[b], this.Q[b], upper, mixIn); qslerp(this.Q[c], this.Q[c], low, mixIn); }
    }
    return Math.max(0, far - r);
  }
  /** `trunk`: hip to head only. */
  solve(p: Pose, trunk = false) {
    const { Q, at, s } = this;
    for (let k = 0; k < 3; k++) at[0][k] = p[P.hip + k];
    qeuler(Q[0], p[P.yaw], p[P.pitch], p[P.roll]);
    this.put(1);
    qmul(Q[1], Q[0], swingTwist(q1, p[P.belly], p[P.belly + 1], p[P.belly + 2]));
    qmul(Q[2], Q[1], swingTwist(q1, p[P.chest], p[P.chest + 1], p[P.chest + 2]));
    this.put(2);
    this.put(3);
    qmul(Q[3], Q[2], swingTwist(q1, p[P.head + 1], p[P.head + 2], p[P.head]));
    if (p[P.headFree] < 1) qslerp(Q[3], qeuler(q1, p[P.front] + p[P.head], p[P.head + 1], p[P.head + 2]).slice(), Q[3], p[P.headFree]);
    this.human(3);
    if (trunk) return;
    for (let i = 0; i < 2; i++) this.arm(p, i);
    for (let i = 0; i < 2; i++) this.oneLeg(p, i);
    void s;
  }
  /**
   * Arm i alone: its hand to `hand`, turned as `turn`, the elbow towards `elbow` or, where the joints forbid that, swung `about` the line to the
   * hand as far as it takes, a little further each step and near to how the upper arm was (`last`): never over to the other side through the air. Returns that swing for the next one. `w`: how much of it, against the arm as it is.
   */
  bring(i: number, hand: Vec, turn: Vec, elbow: Vec, about: number, w: number, last: Vec) {
    const b = B.arm[i], e = b + 2, { at, Q, s } = this, line = [0, 1, 2].map(c => hand[c] - at[b][c]), l = Math.hypot(line[0], line[1], line[2]) || 1, to = [0, 0, 0], spin = [0, 0, 0, 1], upper = Q[b].slice(), fore = Q[b + 1].slice(), palm = Q[e].slice();
    const go = (a: number) => {
      for (let k = 0; k < 4; k++) { Q[b][k] = upper[k]; Q[b + 1][k] = fore[k]; }
      qrot(to, qaxis(spin, line[0] / l, line[1] / l, line[2] / l, a), elbow);
      this.reach(b, hand, s.upper, s.fore, to, true, 1);
      this.human(b); this.put(b + 1);
      this.human(b + 1); this.put(e);
      for (let k = 0; k < 4; k++) Q[e][k] = turn[k];
      this.human(e);
      const far = Math.hypot(at[e][0] - hand[0], at[e][1] - hand[1], at[e][2] - hand[2]) / (s.upper + s.fore), off = 2 * Math.acos(Math.min(1, Math.abs(Q[e][0] * turn[0] + Q[e][1] * turn[1] + Q[e][2] * turn[2] + Q[e][3] * turn[3])));
      // Propped on it, an elbow lies on the ground and not in it. The hand it goes with is on the ground already.
      const low = Math.max(0, hand[1] - 0.5 * s.radius[e] + this.sleeve[i] - at[b + 1][1]) / (s.upper + s.fore);
      return 9 * far * far + off * off + 0.03 * a * a + (this.props ? 0.6 * this.strain(i) + 40 * low * low : 0);
    };
    const turned = (a: Vec, c: Vec) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * c[0] + a[1] * c[1] + a[2] * c[2] + a[3] * c[3])));
    let best = about, least = Infinity;
    // Propped, the elbow may have to go round to the other side of the line: it looks that far, and gets there in the same small steps.
    for (const d of this.props ? wide : [0, -0.1, 0.1, -0.25, 0.25]) { const c = go(about + d) + 0.1 * d * d + 0.5 * Math.min(this.props ? 0.3 : 9, turned(Q[b], last)) ** 2; if (c < least - 1e-9) { least = c; best = about + d; } }
    best = clamp(best, about - 0.25, about + 0.25);
    go(best);
    if (w < 1) {
      qslerp(Q[b], upper, Q[b], w); qslerp(Q[b + 1], fore, Q[b + 1], w); qslerp(Q[e], palm, Q[e], w);
      this.put(b + 1); this.put(e);
    }
    return best;
  }
  /** Bend, spread and roll of joint b for a turn against its parent, within what it allows. */
  numbers(b: number, r: Vec, o: number[]) {
    const m = this.allows(b), f = r[3] < 0 ? -1 : 1, l = Math.hypot(r[1], r[3]) || 1, ty = (f * r[1]) / l, tw = (f * r[3]) / l, sx = f * (r[0] * tw + r[2] * ty), sz = f * (r[2] * tw - r[0] * ty), e = Math.hypot(sx, sz), k = e < 1e-9 ? 2 : (2 * Math.atan2(e, l)) / e;
    o[0] = clamp(sx * k, m[0], m[1]); o[1] = clamp(sz * k, m[2], m[3]); o[2] = clamp(2 * Math.atan2(ty, tw), m[4], m[5]);
    return o;
  }
  /** Turns the three joints of the arm from bone a on by as little as it takes for a point of it (`where`) to come to `goal`. */
  bend(a: number, goal: Vec, where: (o: number[]) => number[], tries = 24) {
    const p = [0, 0, 0], e = [0, 0, 0], best = [0, 1, 2].map(k => Array.from(this.Q[a + k])), f = [0, 0, 0], r = [0, 0, 0], turn = [0, 0, 0, 1];
    let least = Infinity;
    for (let n = 0; ; n++) {
      for (let k = 0; k < 3; k++) { this.human(a + k); if (k < 2) this.put(a + k + 1); }
      where(p);
      for (let c = 0; c < 3; c++) e[c] = goal[c] - p[c];
      const off = Math.hypot(e[0], e[1], e[2]);
      if (off < least - 1e-5) { least = off; best.forEach((q, k) => { for (let c = 0; c < 4; c++) q[c] = this.Q[a + k][c]; }); }
      if (off < 0.003 || n === tries) break;
      const most = Math.min(1, 0.15 / off);
      // Damped least squares: J J' = sum over the joints of |r|2 1 - r r'.
      const m = [3e-3, 0, 0, 3e-3, 0, 3e-3], rs = [0, 1, 2].map(k => p.map((x, c) => x - this.at[a + k][c]));
      for (const [x, y, z] of rs) { m[0] += y * y + z * z; m[1] -= x * y; m[2] -= x * z; m[3] += x * x + z * z; m[4] -= y * z; m[5] += x * x + y * y; }
      const [A0, B0, C0, D0, E0, F0] = m, i0 = D0 * F0 - E0 * E0, i1 = C0 * E0 - B0 * F0, i2 = B0 * E0 - C0 * D0, det = A0 * i0 + B0 * i1 + C0 * i2;
      f[0] = (i0 * e[0] + i1 * e[1] + i2 * e[2]) * most / det;
      f[1] = (i1 * e[0] + (A0 * F0 - C0 * C0) * e[1] + (B0 * C0 - A0 * E0) * e[2]) * most / det;
      f[2] = (i2 * e[0] + (B0 * C0 - A0 * E0) * e[1] + (A0 * D0 - B0 * B0) * e[2]) * most / det;
      const old = [0, 1, 2].map(k => Array.from(this.Q[a + k]));
      let up: number[] = [0, 0, 0, 1];
      for (let k = 0; k < 3; k++) {
        cross(r, rs[k], f);
        const l = Math.hypot(r[0], r[1], r[2]) || 1e-9;
        up = qmul([0, 0, 0, 1], qaxis(turn, r[0] / l, r[1] / l, r[2] / l, l), up) as number[];
        qmul(this.Q[a + k], up, old[k]);
      }
    }
    for (let k = 0; k < 3; k++) { for (let c = 0; c < 4; c++) this.Q[a + k][c] = best[k][c]; if (k < 2) this.put(a + k + 1); }
  }
  /** How far the upper arm of arm i is from where it carries well: beside the trunk, not up over the shoulder nor far back. 0 = easy. */
  strain(i: number) {
    const b = B.arm[i], r = qrel(q1, this.Q[2], this.Q[b]), n = r[3] < 0 ? -1 : 1, l = Math.hypot(r[1], r[3]) || 1, ty = (n * r[1]) / l, tw = (n * r[3]) / l, sx = n * (r[0] * tw + r[2] * ty), sz = n * (r[2] * tw - r[0] * ty), e = Math.hypot(sx, sz), k = e < 1e-9 ? 2 : (2 * Math.atan2(e, l)) / e;
    return Math.max(0, Math.abs(sz * k) - 1.1) ** 2 + Math.max(0, sx * k - 0.9) ** 2 + Math.max(0, -sx * k - 1.2) ** 2;
  }
  /** How far arm i misses the hand it is asked for, as limits of shoulder and wrist leave it: place in arm lengths and turn in rad. The trunk has to be solved. */
  missed(p: Pose, i: number, out: number[]) {
    this.arm(p, i);
    const a = P.arm[i], h = this.at[B.hand[i]], o = this.Q[B.hand[i]];
    out[0] = Math.hypot(h[0] - p[a + A.hand], h[1] - p[a + A.hand + 1], h[2] - p[a + A.hand + 2]) / (this.s.upper + this.s.fore);
    out[1] = 2 * Math.acos(Math.min(1, Math.abs(o[0] * p[a + A.turn] + o[1] * p[a + A.turn + 1] + o[2] * p[a + A.turn + 2] + o[3] * p[a + A.turn + 3])));
    return out;
  }
  private arm(p: Pose, i: number) {
    const { Q, at, s } = this, a = P.arm[i], side = i ? -1 : 1, b = B.arm[i], reach = p[a + A.reach];
    // The collar bone lifts and leads the shoulder: first by the angles, for a reaching arm by the direction of the target.
    let up = Math.max(0, 1 - Math.cos(Math.min(Math.PI, Math.hypot(p[a + A.swing] > 0 ? p[a + A.swing] : 0, p[a + A.out])))) * 0.5, fore = Math.sin(clamp(p[a + A.swing], -1.2, 1.57));
    if (reach > 0) {
      this.put(b);
      for (let k = 0; k < 3; k++) v[k] = p[a + A.hand + k] - at[b][k];
      const l = Math.sqrt(dot(v, v)) || 1;
      qrot(v, [-Q[2][0], -Q[2][1], -Q[2][2], Q[2][3]], v);
      const far = clamp(l / (s.upper + s.fore), 0.3, 1);
      up = up * (1 - reach) + reach * 0.5 * (1 + v[1] / l) * far;
      fore = fore * (1 - reach) + (reach * v[2] * far) / l;
    }
    const lift = clamp((up - 0.25) * 0.55, -0.02, 0.42) + p[a + A.shrug], lead = clamp(fore * 0.24, -0.2, 0.3);
    qmul(this.collar[i], qaxis(q1, 0, 1, 0, -side * lead), qaxis(q2, 0, 0, 1, side * lift));
    const o = s.offset[b], sh = this.shoulder[i], c = this.clavicle[i];
    for (let k = 0; k < 3; k++) v[k] = o[k] - c[k];
    qrot(sh, this.collar[i], v);
    for (let k = 0; k < 3; k++) sh[k] += c[k];
    this.put(b, sh);
    qmul(Q[b], Q[2], swingTwist(q1, -p[a + A.swing], side * p[a + A.out], side * p[a + A.twist]));
    qmul(Q[b + 1], Q[b], qaxis(q1, 1, 0, 0, -p[a + A.elbow]));
    if (reach > 0) this.reach(b, p.subarray(a + A.hand, a + A.hand + 3), s.upper, s.fore, p.subarray(a + A.elbowTo, a + A.elbowTo + 3), true, reach);
    this.human(b);
    this.put(b + 1);
    this.human(b + 1);
    this.put(b + 2);
    qmul(Q[b + 2], Q[b + 1], swingTwist(q1, p[a + A.cock], side * p[a + A.wrist], side * p[a + A.roll]));
    if (p[a + A.hold] > 0) qslerp(Q[b + 2], Q[b + 2], p.subarray(a + A.turn, a + A.turn + 4), p[a + A.hold]);
    this.human(b + 2);
  }
  oneLeg(p: Pose, i: number) {
    const { Q, s } = this, l = P.leg[i], side = i ? -1 : 1, b = B.leg[i], free = p[l + L.free];
    this.put(b);
    this.miss[i] = 0;
    const bare = s.bare[i], turn = p.subarray(l + L.turn, l + L.turn + 4), ankle = p.slice(l + L.ankle, l + L.ankle + 3);
    if (bare) { const d = qrot([0, 0, 0], turn, bare.move); for (let k = 0; k < 3; k++) ankle[k] += d[k]; }
    if (free < 1) this.miss[i] = this.reach(b, ankle, s.thigh, s.shin, p.subarray(l + L.kneeTo, l + L.kneeTo + 3), false, 1);
    if (free > 0) {
      const a = qmul([0, 0, 0, 1], Q[0], swingTwist(q1, -p[l + L.lift], side * p[l + L.out], side * p[l + L.twist])), c = qmul([0, 0, 0, 1], a, qaxis(q1, 1, 0, 0, p[l + L.knee]));
      qslerp(Q[b], Q[b], a, free);
      qslerp(Q[b + 1], Q[b + 1], c, free);
    }
    this.put(b + 1);
    this.put(b + 2);
    for (let k = 0; k < 4; k++) Q[b + 2][k] = p[l + L.turn + k];
    if (bare) qmul(Q[b + 2], Q[b + 2], bare.turn);
    if (free > 0) qslerp(Q[b + 2], Q[b + 2], qmul([0, 0, 0, 1], Q[b + 1], qaxis(q1, 1, 0, 0, p[l + L.foot])), free);
    if (free > 0) this.human(b + 2);
    else if (p[l + L.air] > 0) {
      const keep = Q[b + 2].slice();
      this.human(b + 2);
      if (p[l + L.air] < 1) qslerp(Q[b + 2], keep, Q[b + 2], p[l + L.air]);
    }
  }
  /** Joints again from the turns, after somebody has changed those. */
  stack() {
    for (let b = 1; b < N; b++) this.put(b, b === 4 ? this.shoulder[0] : b === 7 ? this.shoulder[1] : undefined);
  }
  /** Centres of mass, for the body to follow. */
  centres(TX: Float64Array, TQ: Float64Array) {
    for (let b = 0; b < N; b++) {
      qrot(v, this.Q[b], this.s.com[b]);
      for (let k = 0; k < 3; k++) TX[b * 3 + k] = this.at[b][k] + v[k];
      for (let k = 0; k < 4; k++) TQ[b * 4 + k] = this.Q[b][k];
    }
  }
}
export { qnorm };
