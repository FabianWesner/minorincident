// From the turns of the 16 bodies to every joint of the figure's skeleton.
import { clamp, qaxis, qconj, qmul, qrel, qrot, qslerp, type Vec } from './math';
import { B, type Skeleton } from './skeleton';

const special = ['spine', 'neck', 'clavicleL', 'clavicleR', 'foreArmTwistL', 'foreArmTwistR', 'kneeL', 'kneeR', 'toeL', 'toeR'];
const q = [0, 0, 0, 1], r = [0, 0, 0, 1], v = [0, 0, 0];
export type Finger = { side: number; tip: number; thumb: boolean; fan: number };
/** The finger a joint moves. */
export const fingerOf = (joint: string): Finger | undefined => {
  const m = /^(thumb|index|middle|little)(Tip)?([LR])$/.exec(joint);
  return m ? { side: m[3] === 'L' ? 1 : -1, tip: m[2] ? 1 : 0, thumb: m[1] === 'thumb', fan: { thumb: 0, index: -0.13, middle: 0.02, little: 0.12 }[m[1]]! } : undefined;
};
/** How far a finger of a hand closed by `curl` (0 to 1) turns about the hand's Z: towards the palm, which looks at the body. Half closed fingers fan out: the first is the straightest, the last the most bent. */
export function closing(f: Finger, curl: number) {
  const o = clamp(curl, 0, 1), c = clamp(o + f.fan * 4 * o * (1 - o), 0, 1);
  return -f.side * (f.thumb ? 0.15 + c * 0.5 : f.tip ? 0.35 + c * 2.35 : 0.18 + c * 1.2);
}
export class Skinning {
  /** World turn since the bind pose, and place, of every joint; and the turn against the parent joint: x y z w each. */
  readonly world: number[][];
  readonly place: number[][];
  readonly local: Float64Array;
  /** Hip joint in the world. */
  readonly hip = [0, 0, 0];
  private readonly kind: number[];
  private readonly finger: Finger[] = [];
  constructor(readonly s: Skeleton) {
    this.world = s.joints.map(() => [0, 0, 0, 1]);
    this.place = s.bind.map(b => b.slice());
    this.local = new Float64Array(s.joints.length * 4);
    this.kind = s.joints.map(n => special.indexOf(n));
    s.joints.forEach((n, j) => {
      const f = fingerOf(n);
      if (f) this.finger[j] = f;
    });
  }
  private readonly view = Array.from({ length: 16 }, () => [0, 0, 0, 1]);
  private readonly way: Record<string, number[]> = {};
  /** The way from joint a to joint b, standing, as its bone carries it. */
  private step(a: string, b: string) {
    const { s } = this, i = s.joints.indexOf(a), j = s.joints.indexOf(b);
    return (this.way[a + b] ??= qrot([0, 0, 0], s.toStand[i], s.bind[j].map((x, k) => x - s.bind[i][k])) as number[]);
  }
  /**
   * Where the chest (2) or the head (3) is drawn, seen from the joint below: the spine and the neck share their bend with a bone
   * halfway, which straight bones between the 16 bodies would miss by centimetres. The head's place is that of its skin, which is measured from the neck.
   */
  above(b: number, turn: Vec, out: number[]) {
    const { s } = this, t = (i: number, to: number[]) => { for (let k = 0; k < 4; k++) to[k] = turn[i * 4 + k]; return to; };
    const [low, mid, high] = b === B.chest ? ['torso', 'spine', 'chest'] : ['chest', 'neck', 'head'];
    if (!s.joints.includes(mid) || !s.joints.includes(high)) return qrot(out, t(b - 1, q), s.offset[b]);
    qrot(out, t(b - 1, q), this.step(low, mid));
    qslerp(q, t(b - 1, this.lower), t(b, this.upper), b === B.chest ? 0.5 : 0.45);
    qrot(v, q, this.step(mid, high));
    for (let k = 0; k < 3; k++) out[k] += v[k];
    if (b === B.head) { qrot(v, this.upper, this.step(mid, high)); for (let k = 0; k < 3; k++) out[k] -= v[k]; }
    return out;
  }
  private readonly lower = [0, 0, 0, 1];
  private readonly upper = [0, 0, 0, 1];
  /** `turn`: 16 body turns; `toe`: how far each toe bends up; `curl`: how far each hand is closed (0 to 1). */
  write(turn: Vec, hip: Vec, collar: number[][], toe: Vec, curl: Vec) {
    const { s, world, place, local, view } = this, body = (b: number) => view[b];
    for (let b = 0; b < view.length; b++) for (let k = 0; k < 4; k++) view[b][k] = turn[b * 4 + k];
    for (let j = 0; j < s.joints.length; j++) {
      const w = world[j], b = s.carrier[j], up = s.parents[j];
      switch (this.kind[j]) {
        case 0: qslerp(q, body(B.belly), body(B.chest), 0.5); break;
        case 1: qslerp(q, body(B.chest), body(B.head), 0.45); break;
        case 2: case 3: qmul(q, body(B.chest), collar[this.kind[j] - 2]); break;
        case 4: case 5: {
          // Half of the wrist's turn sits in the middle of the forearm.
          const i = this.kind[j] - 4, f = body(B.fore[i]), rel = qrel(r, f, body(B.hand[i]));
          qmul(q, f, qaxis(r, 0, 1, 0, Math.atan2(rel[1] * Math.sign(rel[3] || 1), Math.abs(rel[3]))));
          break;
        }
        case 6: case 7: qslerp(q, body(B.leg[this.kind[j] - 6]), body(B.shin[this.kind[j] - 6]), 0.5); break;
        case 8: case 9: qmul(q, body(B.foot[this.kind[j] - 8]), qaxis(r, 1, 0, 0, -toe[this.kind[j] - 8])); break;
        default: for (let k = 0; k < 4; k++) q[k] = turn[b * 4 + k];
      }
      const f = this.finger[j];
      if (f) {
        qmul(q, q, qaxis(r, 0, 0, 1, closing(f, curl[f.side > 0 ? 0 : 1])));
      }
      qmul(w, q, s.toStand[j]);
      if (up < 0) (place[j][0] = 0), (place[j][1] = 0), (place[j][2] = 0), (w[0] = w[1] = w[2] = 0), (w[3] = 1);
      else if (s.joints[j] === 'hip') for (let k = 0; k < 3; k++) place[j][k] = this.hip[k] = hip[k];
      else {
        for (let k = 0; k < 3; k++) v[k] = s.bind[j][k] - s.bind[up][k];
        qrot(v, world[up], v);
        for (let k = 0; k < 3; k++) place[j][k] = place[up][k] + v[k];
      }
      if (up >= 0) qrel(q, world[up], w);
      else for (let k = 0; k < 4; k++) q[k] = w[k];
      for (let k = 0; k < 4; k++) local[j * 4 + k] = q[k];
    }
  }
}
export { qconj };
