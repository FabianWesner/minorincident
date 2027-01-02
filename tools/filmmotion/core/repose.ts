// Everyday life: how somebody stands, sits, talks and listens, and what the hands do meanwhile. No clips: every tick each hand has a place on or before the own
// body, measured in its own arms and laid on its own skin, and goes there softly from wherever it is. Whoever comes from one thing to the next so never jumps.
import { clamp, cross, ease, follow, mix, qbasis, qeuler, qmul, qrel, qrot, qslerp, wander, wrap } from './math';
import { A, L, P, Solved, type Pose } from './pose';
import { bedOf, type Bed } from './bed';
import { B, type Skeleton } from './skeleton';
import { deep, depth, type Drawn } from './surface';
import type { Gait, Intent } from './gait';
import { type Hands, wait, waiting, type Wait, waits } from './waiting';

/** What somebody at rest does. */
export const doings = ['stand', 'talk', 'listen', 'plead', 'glance', 'hug', 'bang', 'press', 'give', 'sign', 'wave', 'lie', 'kneel', ...(Object.keys(waits) as Wait[])] as const;
export type Doing = (typeof doings)[number];
/** Who it is, 0 to 1 each, as the game has it (sim/character): what a person does with the hands while nothing happens. */
export type Nature = { courage: number; temper: number; company: number; wits: number; expression: number };
/** What the street says of somebody at rest. All of it may change at any tick. */
export type Rest = {
  does: Doing;
  /** Which sentence it is, a number that changes with each: another sentence has other gestures. And how long it lasts by now, seconds. */
  turn: number; said: number;
  /** The top of the seat under the middle of the hips, in the world. */
  seat?: number[];
  /** Where it is if not where the game's body stands: x, z and the game's heading. */
  place?: number[];
  /** What it holds, by its number in `things`; and how far that is up at the mouth or tipped over, 0 to 1. */
  thing?: number; lift?: number;
  /** Places in the world for the left and the right wrist: both hands on something that moves by itself. */
  grips?: number[];
  /** Bent forward over what the hands do, radians; they follow the grips at once. */
  bow?: number;
  /** Relative cadence in a walking group. */
  pace?: number;
  /** Metres it has climbed already on the step of a car, on its way in or out. */
  rise?: number;
  /** How high that step is. */
  sill?: number;
  /** How far it keeps its eyes shut, 0 to 1. */
  shut?: number;
  /** Its recorded voice is heard: how far that opens the mouth now, 0 to 1. Without it the syllables are made up. */
  voice?: number;
  nature: Nature;
};
/** What people carry about with them. */
export const things = ['coffee', 'phone', 'bag', 'watering-can', 'parcel', 'cane'] as const;
/** In which hand somebody has his cup: 0 the left. */
export const cupHand = (seed: number) => seed % 2;
/** How high the pillow of a bed is, under the weight of a head. */
const cushion = 0.07;
/** How far a cup is tipped, by how far it is up. */
export const sipTilt = (lift: number) => 0.55 * ease(0.72, 1, lift);
type Goal = {
  /** How far the hand is there; 0: it hangs. */
  w: number;
  /** The place is meant as it is, also if the own body thinks otherwise. */
  lies?: boolean; firm?: boolean;
  /** Goes there as fast as a blow or a shake does, not as somebody who has time. */
  quick?: boolean;
  /** The wrist from the chest joint, and where the elbow points: to its own side, up, ahead. Metres. */
  at: number[]; pole: number[];
  /** Where the fingers point and where the palm looks, and how much that counts. */
  tips: number[]; palm: number[]; sure: number;
  curl: number; shrug: number;
  /** Part of a waiting action (waiting.ts), not of the way it keeps its hands. */
  acts?: boolean;
};
const down = [0.45, -1, -0.45];
/** What a hand comes to lie on besides the thighs. */
const trunk = [B.hip, B.belly, B.chest], below = [B.hip, B.belly, B.leg[0], B.leg[1]];
/** Where a thing comes nearest to who carries it, seen from its grip: to the own side, down, ahead. Metres. */
const near: Partial<Record<(typeof things)[number], number[][]>> = {
  bag: [0.12, 0.25, 0.4].flatMap(y => [-0.08, 0, 0.08].map(z => [-0.12, y, z])),
  'watering-can': [0.12, 0.25, 0.36].flatMap(y => [-0.1, 0, 0.1, 0.22].map(z => [-0.13, y, z])),
};
const hang = (): Goal => ({ w: 0, at: [0, 0, 0], pole: [...down], tips: [0, -1, 0], palm: [-1, 0, 0], sure: 0, curl: 0.3, shrug: 0 });
/** The way arms are kept while they have nothing to do. */
export const stances = ['hang', 'clasp', 'cross', 'hip', 'hips', 'elbow', 'back'] as const;
export type Stance = (typeof stances)[number];
const hash = (a: number, b: number) => { const x = Math.sin((a % 9973) * 127.1 + (b % 9973) * 311.7) * 43758.5453; return x - Math.floor(x); };
const upper = [B.head], lower = [B.hip, B.belly, B.chest];
const w3 = [0, 0, 0], w = [0, 0, 0], v = [0, 0, 0], u = [0, 0, 0], q = [0, 0, 0, 1], q2 = [0, 0, 0, 1];

export class Repose implements Hands {
  rest?: Rest;
  /** How far it sits, 0 to 1, and when it began to go down or up. */
  sits = 0;
  private go = 0;
  /** How far the eyes are shut: by its own will, and most of those who lie sleep. */
  get asleep() { return Math.max(this.rest?.shut ?? 0, hash(this.odd, 26) < 0.65 ? ease(0.7, 1, this.flat) : 0); }
  /** How far it lies on its back, from sitting there. */
  flat = 0;
  /** For pictures and checks: these arms, whoever it is. */
  only?: Stance;
  private seat = [0, 0, 0];
  private lift = 0;
  private readonly arms = [0, 1].map(() => ({ w: 0, at: [0, 0, 0], pole: [...down], turn: [0, 0, 0, 1], sure: 0, curl: 0.3, shrug: 0, speed: [0, 0, 0], fast: 2.1, off: [0, 0, 0], waits: 0 }));
  readonly goals = [hang(), hang()];
  /** Nod, turn and tilt of the head, bend and turn of the trunk, as they are. */
  private readonly small = new Float64Array(6);
  readonly wish = new Float64Array(6);
  /** How far the hips are to go down, and are, share of the leg. */
  sink = 0; /** On one knee, 0 to 1: is to be, and is. */ private knee = 0; private knelt = 0; kick = 0; private kicks = 0; private settled = 0; private stirs = 0; private late = -1; private low = 0;
  /** Seen from the chest: the shoulder of whoever sits beside it. */
  beside?: ArrayLike<number>;
  get sat() { return this.sits > 0.5; }
  /** Goals of a waiting action, not of the way it keeps its hands. */
  private acts = false; private turns = 0;
  private t = 0;
  private bed?: Bed;
  private readonly solve: Solved;
  private readonly odd: number;
  readonly long: number;
  /** Half the breadth of the shoulders, and how high they are above the chest joint. */
  readonly broad: number; private readonly high: number;
  private readonly drawn: Drawn & { at: Float64Array; turn: Float64Array };
  /** `one`: the only hand that is free, the other one always has a stick or a shield. */
  constructor(readonly s: Skeleton, seed: number, private readonly one?: number) {
    this.solve = new Solved(s);
    this.odd = seed;
    this.long = s.upper + s.fore;
    const o = s.offset[B.arm[0]];
    this.broad = Math.abs(o[0]); this.high = o[1];
    this.drawn = { s, at: new Float64Array(48), turn: new Float64Array(64) };
  }
  /** Set down as it is meant to be, without a way there. */
  now() { if (this.rest?.seat) { this.sits = this.go = 1; this.seat.splice(0, 3, ...this.rest.seat); this.flat = +(this.rest.does === 'lie'); } this.fresh = true; }
  private fresh = false;
  /** How far the mouth is open with what it says, 0 to 1. */
  voice = 0;
  /** Hands laid on the own body, 0 to 1: they touch it, where a body of balls would keep them off. */
  readonly laid = [0, 0];
  get busy() { return this.sits > 0 || !!this.rest; }
  /** How it keeps its arms, by who it is: always the same for one person, but the two or three it likes take turns. */
  private stance(): Stance {
    if (this.only) return this.only;
    const { nature: n } = this.rest!, shy = 1 - n.company, k = Math.floor(this.t / (9 + 7 * hash(this.odd, 5)) + hash(this.odd, 6));
    // In between the hands are free, for all the small habits; children keep them so nearly always.
    if (this.rest!.does === 'stand' && (k % 3 === 1 || (this.s.height < 1.35 && k % 4))) return 'hang';
    const like: [Stance, number][] = [['hang', 0.55], ['clasp', 0.35 + 0.9 * (1 - n.courage)], ['cross', 1.5 * n.temper + 0.5 * shy - 0.55], ['hip', 0.9 * n.expression], ['hips', 1.4 * n.courage - 0.5], ['elbow', 1.5 * shy - 0.35], ['back', 1.2 * n.wits - 0.45]];
    for (const [i, l] of like.entries()) l[1] = Math.max(0, l[1]) * (0.35 + 1.3 * hash(this.odd, 20 + i));
    like.sort((a, b) => b[1] - a[1]);
    return like[k % 3 === 2 ? 1 : k % 6 === 4 ? 2 : 0][0];
  }
  /** Hand `i` at a place seen from the own shoulder, in lengths of the arm. */
  put(i: number, x: number, y: number, z: number, tips: number[], palm: number[], curl = 0.25, sure = 1, w = 1, pole = down) {
    const g = this.goals[i], { long, broad, high } = this;
    g.w = w; g.at[0] = broad + x * long; g.at[1] = high + y * long; g.at[2] = z * long;
    for (let k = 0; k < 3; k++) { g.tips[k] = tips[k]; g.palm[k] = palm[k]; g.pole[k] = pole[k]; }
    g.curl = curl; g.sure = sure; g.shrug = 0; g.lies = g.firm = false; g.acts = this.acts;
  }
  private keepArms(stance: Stance, side: number) {
    const { long, broad, goals } = this, mid = -broad / long, o = 1 - side, b = this.s.belly;
    for (const g of goals) { g.w = 0; g.shrug = 0; g.curl = 0.3; }
    if (stance === 'clasp') {
      // One hand in the other below the belt.
      this.put(side, mid + 0.04, -0.8, b[2] / long + 0.13, [-0.65, -0.75, 0.1], [-0.35, 0, -1], 0.3);
      this.put(o, mid + 0.06, -0.77, b[2] / long + 0.08, [-0.65, -0.75, 0.1], [-0.35, 0, -1], 0.35);
    } else if (stance === 'cross') {
      this.put(side, mid * 2 + 0.06, -0.4, b[2] / long + 0.17, [-0.75, 0.3, -0.6], [-0.4, -0.1, -0.9], 0.45, 0.9, 1, [0.6, -1, 0.35]);
      this.put(o, mid - 0.13, -0.47, b[2] / long + 0.13, [-1, 0.1, -0.35], [0, -0.25, -1], 0.4, 0.7, 1, [0.6, -1, 0.35]);
    } else if (stance === 'hip' || stance === 'hips') {
      for (const i of stance === 'hips' ? [0, 1] : [side]) this.put(i, 0.13, -0.66, -0.06, [-0.2, -0.6, 0.75], [-1, -0.1, -0.2], 0.3, 0.9, 1, [1, 0.1, -0.75]);
    } else if (stance === 'elbow') {
      // It holds the other arm above the elbow.
      this.put(side, mid * 2 + 0.05, -0.46, 0.2, [-0.8, 0.1, -0.6], [-0.4, 0, -0.9], 0.6, 0.8, 1, [0.35, -1, 0.2]);
    } else if (stance === 'back') {
      this.put(side, mid + 0.08, -0.74, -0.3, [-0.7, -0.6, 0], [0.1, 0, -1], 0.4, 0.4, 1, [0.6, -0.1, -1]);
      this.put(o, mid + 0.1, -0.7, -0.34, [-0.7, -0.6, 0], [0.1, 0, -1], 0.5, 0.4, 1, [0.6, -0.1, -1]);
    }
  }
  /** A sentence: strokes of one hand or both, each a little different, in the beat of speech; between them the hands rest before the body. */
  private speak(r: Rest) {
    const { nature: n } = r, key = r.turn * 7 + this.odd, size = 0.72 + 0.6 * n.expression, pace = 0.85 + 0.5 * n.temper + 0.2 * n.wits;
    const at = r.said * pace / 1.25, stroke = Math.floor(at), way = at - stroke, a = hash(key, stroke), side = hash(key, 3) < 0.7 ? 1 : 0;
    // The shy speak with one hand and keep the other arm to themselves.
    const both = hash(key, stroke + 40) < 0.2 + 0.45 * n.expression, beat = Math.sin(r.said * pace * 9.2) * 0.022 * (1 + n.temper), up = -0.5 + 0.1 * size;
    const { wish } = this;
    wish[0] += 0.07 * Math.sin(r.said * pace * 5.1 + key) + (way < 0.35 ? 0.06 : 0);
    wish[2] += 0.1 * (hash(key, stroke + 9) - 0.5); wish[1] += 0.16 * (hash(key, stroke + 5) - 0.5);
    wish[3] += 0.05 * size * (a - 0.2); wish[5] += 0.16 * size * (hash(key, stroke + 12) - 0.5);
    const hands = both ? [side, 1 - side] : [side];
    const kind = a < 0.3 ? 'open' : a < 0.48 ? 'chop' : a < 0.6 ? 'me' : a < 0.72 ? 'there' : a < 0.84 ? 'frame' : a < 0.92 ? 'shrug' : 'rest';
    for (const [k, i] of hands.entries()) {
      // On a bench somebody sits beside the elbow.
      const wide = this.sat ? 0.2 : 1, late = k * 0.03, out = 0.02 + 0.14 * size * hash(key, stroke + 60) * wide;
      if (kind === 'open') this.put(i, out, up + beat - late, 0.55 * size + 0.05, [0.3, 0.15, 1], [-0.25, 1, 0.1], 0.12);
      else if (kind === 'chop') this.put(i, -0.1, up + 0.05 + 2.6 * beat, 0.5 * size + 0.05, [-0.15, 0.25, 1], [-1, 0.15, 0], 0.15);
      else if (kind === 'me' && !k) this.put(i, -this.broad / this.long + 0.12, -0.27 + beat, 0.24, [-0.9, 0.35, 0], [0, 0, -1], 0.2);
      else if (kind === 'there') this.put(i, 0.3 * size * wide, up + 0.16 + beat, 0.62 * size, [0.45 * wide, 0.25, 1], [-0.7, 0.6, 0], 0.18);
      else if (kind === 'frame') this.put(i, 0.02, up + 0.04 + beat, 0.5 * size, [-0.1, 0.2, 1], [-1, 0, 0.1], 0.12);
      else if (kind === 'shrug') { this.put(i, 0.22 * size * wide, up + 0.02, 0.36 * size, [0.75 * wide, 0.1, 0.7], [0, 1, 0.1], 0.08); this.goals[i].shrug = 0.22 * size; }
      else this.put(i, -0.12, -0.62, 0.32, [-0.6, -0.1, 0.8], [-0.7, 0.3, -0.5], 0.35);
    }
    if (kind === 'shrug') wish[2] += 0.12;
  }
  /** Listens: nods, tilts the head, now and then bends a little nearer. */
  private hear(r: Rest) {
    const { nature: n } = r, key = r.turn * 11 + this.odd, every = 2.2 + 2.2 * (1 - n.company), k = Math.floor(r.said / every), t = r.said - k * every - 0.8 * hash(key, k), w = this.wish;
    if (t > 0 && t < 1.1 && hash(key, k + 3) < 0.75) w[0] += (0.09 + 0.12 * n.expression) * Math.sin(t * 2 * Math.PI * 1.8) ** 2;
    w[2] += 0.16 * (hash(this.odd, 31) - 0.5) + 0.1 * (hash(key, k + 8) - 0.5);
    w[3] += 0.07 * n.company;
  }
  /** Hand `i` on the thigh of side `t`, that far along it, on the cloth; `mid` 1: in the lap between both. */
  onThigh(i: number, t: number, far: number, mid = 0, curl = 0.35) {
    const { last, s, goals } = this, g = goals[i], hip = last.at[B.leg[t]], knee = last.at[B.shin[t]], other = 1 - t, h2 = last.at[B.leg[other]], k2 = last.at[B.shin[other]], Q = last.Q[B.chest], from = last.at[B.arm[i]];
    for (let k = 0; k < 3; k++) u[k] = knee[k] - hip[k];
    const l = Math.hypot(u[0], u[1], u[2]) || 1, up = u[1] / l;
    // Up square to the thigh, as far as leg and hand are thick there; over a knee straight up.
    const place = (far: number) => {
      const r = mix(s.radius[B.leg[0]], s.radius[B.shin[0]], far * 0.7) * 0.9 + s.radius[B.hand[i]] * 0.5, over = ease(0.7, 1, far);
      for (let k = 0; k < 3; k++) { const a = mix(hip[k], knee[k], far), b = mix(h2[k], k2[k], far); w[k] = mix(a, (a + b) / 2, mid) + (+(k === 1) - up * (u[k] / l) * (1 - over)) * r; }
      return Math.hypot(w[0] - from[0], w[1] - from[1], w[2] - from[2]) < 0.97 * this.long;
    };
    // As far as the arm reaches; and where a belly lies on the thigh, before it.
    for (; far > 0.12 && !place(far); ) far -= 0.04;
    for (let n = far + 0.03; n < 1.02 && depth(this.drawn, trunk, w) > -0.5 * s.radius[B.hand[i]]; n += 0.03) if (!place(n)) { place(n - 0.03); break; }
    // On a high seat the thigh lies level and its cloth is what the hand rests on: up to half a hand above it. On a low one the belly is in the way first.
    if (up < 0.05) w[1] += clamp(depth(this.drawn, B.leg, w) + (0.5 + 0.3 * this.edge) * s.radius[B.hand[i]], 0, 0.02 + 0.04 * this.edge);
    for (let k = 0; k < 3; k++) w[k] -= last.at[B.chest][k];
    qrot(v, [-Q[0], -Q[1], -Q[2], Q[3]], w);
    const sg = i ? -1 : 1;
    g.w = 1; g.at[0] = v[0] * sg; g.at[1] = v[1]; g.at[2] = v[2];
    // Fingers along the leg and over it, palm down; over a knee that stands high they go down with it.
    qrot(u, [-Q[0], -Q[1], -Q[2], Q[3]], [u[0] / l, u[1] / l - 0.12 - 0.7 * Math.max(0, up) * ease(0.4, 0.7, far), u[2] / l]);
    g.tips[0] = u[0] * sg - 0.25 - 0.8 * mid; g.tips[1] = u[1]; g.tips[2] = u[2];
    g.palm[0] = -0.15; g.palm[1] = -1; g.palm[2] = 0.1;
    g.pole[0] = 0.9; g.pole[1] = -0.5; g.pole[2] = -0.5; g.sure = 0.95; g.curl = curl; g.shrug = 0; g.lies = true;
  }
  /** How far ahead of the chest joint something of this breadth must be to touch the own trunk there, and no deeper. */
  private before(x: number, y: number, room: number) {
    const { last } = this, Q = last.Q[B.chest], root = last.at[B.chest];
    let a = 0.02, b = 0.6;
    for (let z = b; z > a; z -= 0.03) { if (this.within(Q, root, x, y, z) > -room) { a = z; break; } b = z; }
    for (let n = 0; n < 3; n++) { const m = (a + b) / 2; if (this.within(Q, root, x, y, m) > -room) a = m; else b = m; }
    return b;
  }
  private within(Q: number[], root: number[], x: number, y: number, z: number) {
    v[0] = x; v[1] = y; v[2] = z;
    qrot(v, Q, v);
    for (let k = 0; k < 3; k++) v[k] += root[k];
    return depth(this.drawn, trunk, v);
  }
  /** Whose arms do not reach round the own belly to the thighs folds the hands on it: as low as they get there. */
  private tight = 0;
  private onBelly(side: number) {
    const { s, long, broad, high } = this, room = 0.58 * s.radius[B.hand[0]], low = s.at[B.belly][1] + s.belly[1] - s.at[B.chest][1];
    for (const i of [side, 1 - side]) {
      const g = this.goals[i], sg = i ? -1 : 1, x = 0.055 * s.height;
      this.put(i, 0, 0, 0, [-1, -0.05, 0.12], [-0.1, -0.35, -1], 0.3, 0.95, 1, [0.9, -0.6, -0.4]);
      let y = low + (i === side ? 0 : 0.02 * s.height), z = this.before(sg * x, y, room);
      for (let n = 0; n < 8 && Math.hypot(x - broad, y - high, z) > 0.95 * long; n++) z = this.before(sg * x, (y += 0.025), room);
      g.at[0] = x; g.at[1] = y; g.at[2] = z; g.firm = true;
    }
  }
  /** Hands of somebody who sits: on both knees, in the lap, one here and one there; leaning on the knees when it has a temper. */
  private keepSeated(side: number) {
    const { nature: n } = this.rest!, k = Math.floor(this.t / (11 + 8 * hash(this.odd, 5)) + hash(this.odd, 6)), a = (hash(this.odd, 30) * 0.7 + 0.3 * hash(this.odd, 31 + (k % 3))), w = this.wish;
    if (this.tight > 0.25) this.onBelly(side);
    else if (a < 0.3 + 0.25 * (1 - n.courage)) { this.onThigh(1 - side, 1 - side, 0.42, 0.85); this.onThigh(side, side, 0.5, 0.8); this.goals[side].at[1] += 0.028; }
    else if (a < 0.72 || n.temper < 0.45) { this.onThigh(side, side, 0.72); this.onThigh(1 - side, 1 - side, 0.5 + 0.3 * hash(this.odd, 33)); }
    else { this.onThigh(0, 0, 0.85, 0.2); this.onThigh(1, 1, 0.85, 0.2); w[3] += 0.34; w[0] -= 0.2; }
    // Each looks somewhere else while nothing happens: before the feet, to one side, straight ahead.
    if (this.rest!.does === 'lie') return;
    w[1] += 0.56 * (hash(this.odd, 50 + (k % 4)) - 0.5); w[0] += 0.4 * (hash(this.odd, 60 + (k % 4)) - 0.4); w[2] += 0.16 * (hash(this.odd, 70 + (k % 4)) - 0.5);
  }
  /** The only hand that has nothing to hold; nothing: both. */
  private free(r: Rest) { return r.thing === undefined ? this.one : things[r.thing] === 'coffee' ? 1 - cupHand(this.odd) : 0; }
  private patTurn = -1;
  private lookInstead = false;
  /** The decision for this shoulder, held through the gesture. */
  get tooClose() { return this.rest?.does === 'comfort' && !!this.beside && this.lookInstead; }
  private act(r: Rest, i: Intent) {
    const { does, nature: n } = r, side = hash(this.odd, 2) < 0.6 ? 1 : 0, w = this.wish, t = r.said;
    w.fill(0);
    if (this.sits > 0.25 && does !== 'hug') this.keepSeated(side);
    else if (!waiting(does)) this.keepArms(does === 'hug' ? 'cross' : does === 'stand' || does === 'listen' || does === 'talk' ? this.stance() : 'hang', side);
    if (waiting(does)) {
      // On the way down or up it only does that; once it sits, the hands it does not need stay where they lie.
      if (this.sits <= 0.25) for (const g of this.goals) g.w = g.shrug = 0;
      this.beside = does === 'comfort' && r.grips ? this.toChest(r.grips, 3 * +Number.isNaN(r.grips[0])) : undefined;
      // Decide once, before leaning. A wrist closer than this folds the elbow past about 114 degrees and turns the palm up.
      if (this.beside && this.patTurn !== r.turn) {
        this.patTurn = r.turn;
        const [x, y, z] = Array.from(this.beside), back = 0.75 * this.s.radius[B.hand[x < 0 ? 1 : 0]];
        this.lookInstead = Math.hypot(Math.abs(x) - this.broad - 0.1 * back, y - this.high - 0.65 * back, z - 0.75 * back) < 0.55 * this.long;
      }
      if (this.beside && this.lookInstead) {
        // In the street the gaze already follows the neighbour, just as when listening.
        if (!i.look) w[1] = Math.sign(this.beside[0]) * 0.95 * ease(0.1, 0.65, t) * (1 - ease(2.6, 3.3, t));
        return;
      }
      this.acts = true;
      if (!this.sits || this.sits > 0.95) wait(this, does, t, side, this.odd, i, this.free(r));
      // What hangs from the hand would swing into the legs of whoever bends or goes down.
      if (r.thing !== undefined && (things[r.thing] === 'bag' || things[r.thing] === 'watering-can')) { this.sink = 0; w[3] = clamp(w[3], -0.12, 0.05); w[4] *= 0.4; }
      this.acts = false;
    }
    else if (does === 'lie') this.lain();
    else if (does === 'kneel') { this.knee = 1; w[3] += 0.3; w[0] += 0.12; for (const a of [0, 1]) this.put(a, -0.02, -0.52, 0.5, [-0.2, -0.3, 1], [-0.5, -0.7, 0], 0.2); }
    else if (does === 'talk') {
      this.speak(r);
      if (this.sat) {
        this.towards(i);
        // The elbows stay at its sides.
        for (const g of this.goals) if (!g.lies && !g.firm) { g.at[0] = Math.min(g.at[0], this.broad); g.pole[0] = 0.05; }
      }
    }
    else if (does === 'listen') { this.hear(r); if (this.sat) this.towards(i); }
    else if (does === 'plead') {
      // Both open hands towards whoever could help, shaken in short bursts; the trunk goes after them.
      const beat = ease(-0.35, 0.25, Math.sin(t * 1.9 + this.odd)), k = 0.5 + 0.5 * Math.sin(t * 16), far = 0.5 + 0.5 * beat;
      for (const i of [0, 1]) { this.put(i, -0.06 + 0.07 * far, -0.5 + 0.12 * far + (0.3 * k - 0.12) * beat, 0.44 + 0.24 * far, [0.1, 0.35 + 0.5 * k * beat, 1], [-0.35, 1, 0.1], 0.12); this.goals[i].quick = true; this.goals[i].shrug = 0.25 * beat; }
      w[3] += 0.1 + 0.24 * far; w[0] += -0.2 * far + 0.08 * k * beat; w[2] += 0.16 * Math.sin(t * 1.3 + this.odd); w[4] += 0.08 * Math.sin(t * 0.95);
    } else if (does === 'glance') {
      const k = Math.sin(t * 0.8 + this.odd);
      w[1] += 0.75 * Math.sign(k) * ease(0.15, 0.6, Math.abs(k)); w[5] += 0.12 * k;
      if (this.sits < 0.25) this.keepArms(n.courage < 0.5 ? 'elbow' : 'hang', side);
    } else if (does === 'hug') {
      // Rocks, and rubs the arm that the upper hand holds.
      const k = Math.sin(t * 5.5) * ease(-0.3, 0.3, Math.sin(t * 0.9 + this.odd)), g = this.goals[side];
      g.at[1] += 0.055 * this.long * k; g.at[0] += 0.02 * k; g.quick = true;
      w[3] += 0.2 + 0.05 * Math.sin(t * 1.7); w[0] += 0.14; w[4] += 0.09 * Math.sin(t * 1.7 + 1); w[5] += 0.05 * Math.sin(t * 0.85);
    } else if (does === 'bang') {
      // Three to five blows, then a breath with the fists against it; one after the other, some with both, the trunk behind each.
      const long = 2.3 + 0.5 * hash(this.odd, 31), part = Math.floor(t / long), at = t - part * long, count = 3 + Math.floor(3 * hash(part, this.odd)), both = hash(part + 7, this.odd) < 0.35, one = 0.32, n = Math.floor(at / one), x = (at - n * one) / one;
      // Draws back with weight, then lands in a quarter of the time.
      const pull = n < count ? Math.sin(Math.PI * ease(0, 1, Math.min(1, x < 0.68 ? x / 1.36 : 0.5 + (x - 0.68) / 0.44))) : 0;
      for (const i of [0, 1]) {
        const k = both || n % 2 === i ? pull : 0;
        this.put(i, 0.04 + 0.1 * k, 0.1 + 0.2 * k + 0.05 * i, 0.74 - 0.48 * k, [-0.1, 1, 0.3 - 0.7 * k], [-0.5, 0, 1], 0.9, 1, 1, [0.9, -0.8, -0.2]); this.goals[i].quick = true;
      }
      w[3] += 0.24 - 0.26 * pull; w[4] += both ? 0 : (n % 2 ? -1 : 1) * 0.3 * pull; w[0] -= 0.1; this.brisk = true;
      if (n >= count) w[0] += 0.3 * ease(count * one, count * one + 0.4, at);
    } else if (does === 'press') {
      // The weight goes in, holds trembling, and gives way.
      const x = (t / 2.4 + hash(this.odd, 32)) % 1, k = ease(0, 0.28, x) * (1 - ease(0.72, 0.95, x)), shake = 0.012 * Math.sin(t * 41) * k;
      for (const i of [0, 1]) { this.put(i, 0.02, -0.08 - 0.06 * k + 0.04 * i + shake, 0.56 + 0.2 * k, [0.1, 1, 0.12], [0, -0.1, 1], 0.08, 1, 1, [1, -0.9, -0.2]); this.goals[i].quick = true; this.goals[i].shrug = 0.3 * k; }
      w[3] += 0.12 + 0.42 * k; w[0] += -0.1 + 0.32 * k; w[4] += 0.05 * Math.sin(t * 1.1);
    } else if (does === 'give' || does === 'sign') {
      // Holds it out, a little farther when nobody takes it.
      if (does === 'give') { const k = ease(0.2, 0.7, Math.sin(t * 1.4 + this.odd)); for (const i of [0, 1]) this.put(i, -0.12, -0.5 + 0.07 * k, 0.55 + 0.16 * k, [-0.1, 0.05, 1], [-0.7, 0.7, 0], 0.25); w[3] += 0.05 + 0.08 * k; w[0] += 0.1 * k; }
      else {
        // Small loops along a line, a lift, the next line; at the end of three he looks up.
        const line = (t / 1.5) % 1, on = ease(0, 0.06, line) * (1 - ease(0.84, 0.94, line)), up = Math.floor(t / 1.5) % 4 === 3 ? 1 : 0;
        this.put(1, -0.22 + 0.2 * (line - 0.5) + 0.018 * on * Math.sin(t * 24) * (1 - up), -0.44 + 0.022 * on * Math.cos(t * 24) * (1 - up) + 0.05 * (1 - on) + 0.08 * up, 0.4, [-0.5, -0.25, 0.8], [-0.4, -0.9, 0], 0.7); this.put(0, -0.2, -0.52, 0.42, [-0.35, 0.05, 1], [0, 1, -0.2], 0.3);
        this.goals[1].quick = true; w[0] += 0.4 * (1 - up);
      }
    } else if (does === 'wave') {
      // The elbow stays, forearm and hand swing about it; a rest after four or five. With the hand that is free.
      const on = ease(-0.75, -0.45, Math.sin(t * 1.5 + 0.9)), k = Math.sin(t * 10.5) * on;
      const hand = r.thing === undefined ? 1 : (this.free(r) ?? 1);
      this.put(hand, 0.5 + 0.24 * k, 0.4 - 0.05 * Math.abs(k), 0.2, [0.75 * k, 1, 0.05], [0, 0, 1], 0.06, 1, 1, [1, -0.5, -0.1]); this.goals[hand].quick = true; w[2] += 0.06 * k; w[5] += 0.08 * on;
    }
  }
  /** The trunk follows its wishes as fast as a blow. */
  private brisk = false;
  /** How far the arm gives way for what it carries: as far as the own hip and thighs need it, back slowly, or it would swing with every step. */
  private room = 0;
  private aside(i: number, points: number[][], tips: number, dt: number) {
    const { last, s, goals } = this, g = goals[i], sg = i ? -1 : 1, Q = last.Q[B.chest], root = last.at[B.chest], H = last.Q[B.hip], c = Math.cos(0.88 * tips), sn = Math.sin(0.88 * tips);
    g.at[0] += this.room;
    v[0] = g.at[0] * sg; v[1] = g.at[1]; v[2] = g.at[2];
    qrot(v, Q, v);
    const fist = s.grip[i][1] * (1 - 0.4 * tips), x = [0, 0, 0], a = Math.atan2(2 * (H[0] * H[2] + H[3] * H[1]), 1 - 2 * (H[0] ** 2 + H[1] ** 2)), ox = Math.cos(a) * sg, oz = -Math.sin(a) * sg, ax = Math.sin(a), az = Math.cos(a);
    let most = -9;
    for (const [side, y, z] of points) {
      // A can that pours goes over ahead.
      const ahead = z * c - y * sn, up = -z * sn - y * c;
      x[0] = root[0] + v[0] + ox * side + ax * ahead; x[1] = root[1] + v[1] + fist + up; x[2] = root[2] + v[2] + oz * side + az * ahead;
      most = Math.max(most, depth(this.drawn, below, x));
    }
    if (this.fresh) this.room = clamp(this.room + Math.max(0, most), 0, 0.17);
    else this.room = clamp(this.room + (most > -0.01 ? (most + 0.01) * follow(9, dt) : -0.03 * dt), 0, 0.17);
  }
  /** What it holds has the hand first: the other one goes on with whatever it does. */
  private carry(r: Rest, walks: boolean, dt: number) {
    const { long } = this, thing = things[r.thing!], w = this.wish, front = this.s.belly[2] / long;
    if (thing === 'coffee') {
      const i = cupHand(this.odd), k = r.lift ?? 0;
      this.put(i, mix(-0.06, 0, k), -0.5 - 0.05 * hash(this.odd, 8), front + 0.27, [-0.45, 0.1, 1], [-1, 0, 0], 0.5);
      if (k > 0.001) {
        // To the mouth: under the nose, where the lips are, less the way from the wrist to the rim.
        const g = this.goals[i], sg = i ? -1 : 1, m = this.mouth(), reach = 0.09 * this.s.height / 1.5;
        for (let n = 0; n < 3; n++) g.at[n] = mix(g.at[n], (n ? m[n] : m[0] * sg) + (n === 0 ? reach : n === 1 ? -0.075 : 0.062), k);
        g.tips[0] = mix(g.tips[0], -0.95, k); g.tips[1] = mix(g.tips[1], 0.35, k); g.tips[2] = mix(g.tips[2], 0.25, k); g.palm[0] = mix(-1, -0.3, k); g.palm[2] = -0.95 * k;
        g.pole[0] = mix(g.pole[0], 0.9, k); w[0] -= 0.12 * ease(0.7, 1, k); w[1] *= 1 - k; w[2] *= 1 - k; w[3] *= 1 - k; w[5] *= 1 - k;
        g.firm = k > 0.3;
      }
    } else if (thing === 'phone') {
      if (r.does === 'talk' || r.does === 'listen') {
        const m = this.mouth();
        // Beside the ear, the elbow down and out.
        this.put(1, 0, 0, 0, [0.12, 1, 0.12], [-1, 0, 0.12], 0.5, 1, 1, [0.8, -1, 0.2]);
        const g = this.goals[1];
        g.at[0] = this.s.radius[B.head] * 1.02 + 0.01; g.at[1] = m[1] - 0.05; g.at[2] = m[2] - 0.13; g.firm = true;
        w[2] += 0.1;
      } else {
        this.put(1, -0.16, -0.3, front + 0.36, [-0.45, 0.85, 0.35], [-0.15, 0.35, -1], 0.4);
        if (!walks && !waiting(r.does)) { w[0] += 0.34; w[1] *= 0.3; }
      }
    } else if (thing === 'parcel') {
      // Between both hands before the belly, borne from below.
      for (const i of [0, 1]) { this.put(i, 0, -0.62 + 0.9 * clamp(front - 0.4, 0, 0.3), 0, [-0.12, 0.12, 1], [-1, 0.25, 0], 0.18); this.goals[i].at[0] = 0.155 + 0.4 * this.s.radius[B.hand[i]]; this.goals[i].at[2] = this.s.belly[2] + 0.1; this.goals[i].firm = true; }
      w[3] -= 0.05;
    } else if (thing === 'cane') this.put(1, 0.12, -0.8, 0.2, [-0.1, -1, 0.5], [-1, 0, 0], 0.85, 0.8);
    else {
      const k = thing === 'watering-can' ? r.lift ?? 0 : 0, g = this.goals[1];
      this.put(1, mix(0.23, 0.08, k), mix(-0.93, -0.42, k), mix(0.03, 0.72, k), [-0.05, mix(-1, -0.45, k), mix(0.05, 0.9, k)], [-1, 0, 0], 0.88, mix(0.8, 1, k));
      w[3] += 0.12 * k; w[0] += 0.12 * k; g.shrug = -0.05;
      const points = near[thing];
      if (points) this.aside(1, points, k, dt);
    }
  }
  private readonly lips = [0, 0, 0];
  /** The mouth, seen from the chest. */
  private mouth() { const r = this.s.radius[B.head]; return this.seen([0, 0.42 * r, 0.95 * r]); }
  seen(p: number[]) {
    const { last } = this, Q = last.Q[B.chest], j = last.at[B.head];
    qrot(v, last.Q[B.head], p);
    for (let k = 0; k < 3; k++) v[k] += j[k] - last.at[B.chest][k];
    return qrot(this.lips, [-Q[0], -Q[1], -Q[2], Q[3]], v);
  }
  /** Whoever sits leans over to whom he talks to. */
  private towards(i: Intent) {
    if (!i.look) return;
    const way = wrap(Math.atan2(i.look[0] - i.x, i.look[2] - i.z) - i.yaw), k = (1 - 0.6 * this.tight) * clamp(way, -1, 1) * ease(4, 2, Math.hypot(i.look[0] - i.x, i.look[2] - i.z));
    this.wish[4] -= 0.1 * k; this.wish[5] += 0.16 * k; this.wish[3] += 0.05 * Math.abs(k);
  }
  private readonly side = [0, 0, 0];
  /** A place in the world as the chest sees it. */
  private toChest(p: ArrayLike<number>, n: number) {
    const Q = this.last.Q[B.chest];
    for (let k = 0; k < 3; k++) v[k] = p[n + k] - this.last.at[B.chest][k];
    return qrot(this.side, [-Q[0], -Q[1], -Q[2], Q[3]], v);
  }
  /** Both hands where something else in the world wants them. */
  private grasp(to: number[]) {
    const { last, goals } = this, Q = last.Q[B.chest];
    for (const i of [0, 1]) {
      if (Number.isNaN(to[i * 3])) continue;
      const g = goals[i], sg = i ? -1 : 1;
      for (let k = 0; k < 3; k++) v[k] = to[i * 3 + k] - last.at[B.chest][k];
      qrot(v, [-Q[0], -Q[1], -Q[2], Q[3]], v);
      this.put(i, 0, 0, 0, [-0.5, -0.1, 1], [-0.75, -0.6, 0], 0.75, 0.7);
      g.at[0] = v[0] * sg; g.at[1] = v[1]; g.at[2] = v[2]; g.firm = true;
      if (this.rest?.pace || this.rest?.bow !== undefined) g.quick = true;
    }
  }
  /** Brace down over a rounded obstacle, keeping the stride instead of planting both feet on a sill. */
  private braceDown(bow: number, standing: boolean) {
    this.sink = 0.48 * bow;
    if (!standing) this.wish[3] = bow;
    for (const a of [0, 1]) {
      this.put(a, 0.14, -0.92, 0.26, [0, -1, 0.2], [0, -0.3, -1], 0.08);
      this.goals[a].quick = true;
    }
  }
  /** Every tick, over the standing pose. */
  write(p: Pose, dt: number, i: Intent, gait: Gait, busy: number[], last: Solved, quiet: boolean) {
    if (this.rest?.does !== 'comfort') this.patTurn = -1;
    const given = this.rest, stands = quiet && !gait.moving, act = given && waiting(given.does);
    this.t += dt;
    // Who still sets its feet when a small action begins leaves it out: it would come in half way through.
    if (!act) this.late = -1; else if (!stands && given.said > 0.1) this.late = given.turn;
    const r: Rest | undefined = act && this.late === given.turn ? { ...given, does: 'stand' } : given, on = !!r && stands;
    const holds = !!r && quiet && (r.thing !== undefined || (!!r.pace && !!r.grips));
    this.where(last);
    this.brisk = false; this.sink = this.kick = this.knee = 0;
    for (const g of this.goals) g.firm = g.quick = g.lies = g.acts = false;
    if (on || holds) {
      if (on) { this.act(r, i); this.wish[3] += r.bow ?? 0; } else { this.wish.fill(0); for (const g of this.goals) { g.w = 0; g.shrug = 0; } }
      if (holds && r.thing !== undefined) this.carry(r, !on, dt);
      else if (r.grips && r.does !== 'comfort') this.grasp(r.grips);
    } else { this.wish.fill(0); for (const g of this.goals) { g.w = 0; g.shrug = 0; } }
    const scramble = quiet && r?.rise && r.bow;
    if (scramble) this.braceDown(scramble, on);
    else if (quiet && r?.rise && r.rise > 0.03) for (const a of [0, 1]) { this.put(a, 0.12, 0.05 + 0.1 * a, 0.72, [0, 0.7, 1], [-0.5, 0, 1], 0.7); this.goals[a].quick = true; }
    // Hands that have a place do nothing else.
    gait.seated = this.sits > 0.5;
    gait.quietly = this.goals.some(g => g.w > 0) || this.go > 0 || (on && waiting(r.does));
    this.sit(p, dt, on ? r.seat : undefined, i);
    if (scramble) {
      p[P.hip + 1] += r.rise!;
      for (const leg of P.leg) p[leg + L.ankle + 1] += r.rise!;
    } else if (quiet && (r?.rise || this.rise)) this.climb(p, dt, r?.rise ?? 0, i, r?.sill);
    // Syllables, with a breath between two groups of them.
    const says = on && r.voice !== undefined ? r.voice : on && (r.does === 'talk' || r.does === 'plead') ? Math.max(0, Math.sin(r.said * 21 + this.odd) * 0.6 + Math.sin(r.said * 13.7) * 0.5) * ease(-0.75, -0.45, Math.sin(r.said * 2.3 + this.odd)) : 0;
    this.voice += (says - this.voice) * follow(24, dt);
    const { small, wish, arms, goals, solve } = this;
    for (let k = 0; k < 6; k++) small[k] += (wish[k] - small[k]) * follow(this.brisk ? 22 : k < 3 ? 9 : 5, dt);
    p[P.head + 1] += small[0]; p[P.head] += small[1]; p[P.head + 2] += small[2];
    p[P.pitch] += 0.4 * small[3] * (1 - this.sits); p[P.belly] += 0.5 * small[3]; p[P.chest] += 0.5 * small[3]; p[P.chest + 1] += small[4]; p[P.belly + 2] += 0.4 * small[5]; p[P.chest + 2] += 0.6 * small[5];
    this.kicks += (this.kick - this.kicks) * follow(4, dt);
    // Down on bent knees and up again; whoever is startled is up at once.
    this.low += (this.sink - this.low) * follow(on ? 9 : 16, dt);
    if (this.low > 1e-3) { const k = this.low * gait.leg; p[P.hip + 1] -= k; p[P.hip] -= 0.24 * k * Math.sin(i.yaw); p[P.hip + 2] -= 0.24 * k * Math.cos(i.yaw); p[P.pitch] += 0.8 * this.low; p[P.belly] += 0.35 * this.low; } else this.low = 0;
    this.kneel(p, dt, i);
    if (!on && !holds && !r?.rise && !this.low && !this.knelt && arms[0].w < 1e-3 && arms[1].w < 1e-3) { arms[0].w = arms[1].w = this.laid[0] = this.laid[1] = 0; this.fresh = false; return; }
    solve.solve(p, true);
    const chest = solve.Q[B.chest], root = solve.at[B.chest];
    // One hand a tick is looked after on its way round the body: that is enough, and half the work.
    this.turns = 1 - this.turns;
    const waits = on && waiting(r.does), free = waits ? this.free(r) : undefined;
    for (const a of [0, 1]) {
      const arm = arms[a], g = goals[a], o = P.arm[a], sg = a ? -1 : 1;
      // Where the hand hangs now, seen from the chest: from there it sets off, and there it goes back to.
      if (arm.w < 1e-3 || this.fresh) {
        if (!g.w) { arm.w = this.laid[a] = 0; continue; }
        qrel(q, last.Q[B.chest], last.Q[B.hand[a]]);
        for (let k = 0; k < 4; k++) arm.turn[k] = q[k];
        for (let k = 0; k < 3; k++) v[k] = last.at[B.hand[a]][k] - last.at[B.chest][k];
        qrot(v, [-last.Q[2][0], -last.Q[2][1], -last.Q[2][2], last.Q[2][3]], v);
        for (let k = 0; k < 3; k++) { arm.at[k] = v[k]; arm.speed[k] = 0; arm.pole[k] = g.pole[k] * (k ? 1 : sg); }
        arm.sure = 0; arm.curl = p[P.curl + a];
      }
      const idle = waits && (free ?? a) === a && (!this.sat || g.acts);
      arm.w += clamp(g.w - arm.w, -dt / 0.7, dt / (idle ? 0.15 : 0.3));
      if (this.fresh) arm.w = g.w;
      if (g.w) {
        for (let k = 0; k < 3; k++) u[k] = g.at[k] * (k ? 1 : sg);
        if (!g.firm) this.clear(u, a, g.lies);
        if (g.lies && this.sits > 0.95 && this.tight < 0.25 && (this.settled < 2 || !this.stirs)) this.tight = Math.max(0, this.tight + (Math.hypot(u[0] - sg * this.broad, u[1] - this.high, u[2]) > 0.97 * this.long || this.within(chest, root as number[], u[0], u[1], u[2]) > -0.01 ? dt : -dt));
        // Soft at both ends, as quick as somebody who has time.
        const f = arm.fast * 2 * Math.PI * (waits && this.sat ? 0.85 : 1) * (idle ? 0.7 + 0.3 * ease(0, 0.4, r.said) : 1);
        // From one to the other over a moment, or the hand leaps into the first blow.
        arm.fast += ((g.quick ? 8 : 1.95) - arm.fast) * follow(g.quick ? 3 : 10, dt);
        const fade = Math.exp(-f * dt);
        for (let k = 0; k < 3; k++) {
          if (this.fresh) { arm.at[k] = u[k]; arm.pole[k] = g.pole[k] * (k ? 1 : sg); continue; }
          // Exactly, not step by step: figures far off take two ticks in one, and a quick hand would overshoot farther each time.
          const x = arm.at[k] - u[k], go = (arm.speed[k] + f * x) * dt;
          arm.at[k] = u[k] + (x + go) * fade; arm.speed[k] = (arm.speed[k] - f * go) * fade;
          arm.pole[k] += (g.pole[k] * (k ? 1 : sg) - arm.pole[k]) * follow(7, dt);
        }
        const X = [-g.palm[0], -sg * g.palm[1], -sg * g.palm[2]], Y = [-sg * g.tips[0], -g.tips[1], -g.tips[2]];
        // Seen from its left side the palm of a left hand looks to -X, of a right one to +X.
        const along = (X[0] * Y[0] + X[1] * Y[1] + X[2] * Y[2]) / (Y[0] ** 2 + Y[1] ** 2 + Y[2] ** 2);
        for (let k = 0; k < 3; k++) X[k] -= along * Y[k];
        qbasis(q, X, Y, cross([0, 0, 0], X, Y));
        qslerp(arm.turn, arm.turn, q, this.fresh ? 1 : follow(arm.fast > 5 ? 26 : 9, dt));
      }
      arm.sure += ((g.w ? g.sure : 0) - arm.sure) * (this.fresh ? 1 : follow(8, dt));
      arm.curl += ((g.w ? g.curl : 0.3) - arm.curl) * (this.fresh ? 1 : follow(8, dt));
      arm.shrug += (g.shrug - arm.shrug) * follow(7, dt);
      this.laid[a] += ((g.w && (g.lies || g.firm) ? 1 : 0) - this.laid[a]) * (this.fresh ? 1 : follow(6, dt));
      const w = ease(0, 1, arm.w) * (1 - busy[a]);
      arm.waits = idle ? Math.min(0.7, arm.waits + 4 * dt) : Math.max(0, arm.waits - dt);
      if (w <= 0) continue;
      if (arm.waits > 0) {
        if (a === this.turns) this.around(a, 2 * dt);
        const way = ease(0, 0.4, arm.waits);
        for (let k = 0; k < 3; k++) w3[k] = arm.at[k] + arm.off[k] * way;
        const dx = w3[0] - sg * this.broad, dy = w3[1] - this.high, dz = w3[2], dl = Math.hypot(dx, dy, dz);
        if (w3[1] > this.high && dl > 0.95 * this.long) { const sc = (0.95 * this.long) / dl; w3[0] = sg * this.broad + dx * sc; w3[1] = this.high + dy * sc; w3[2] = dz * sc; }
        qrot(v, chest, w3);
      } else qrot(v, chest, arm.at);
      qrot(u, chest, arm.pole);
      const had = p[o + A.reach];
      for (let k = 0; k < 3; k++) { p[o + A.hand + k] = mix(had ? p[o + A.hand + k] : v[k] + root[k], v[k] + root[k], w); p[o + A.elbowTo + k] = u[k]; }
      p[o + A.reach] = Math.max(had, w);
      p.set(qmul(q2, chest, arm.turn), o + A.turn);
      p[o + A.hold] = Math.max(p[o + A.hold], w * arm.sure);
      p[P.curl + a] = mix(p[P.curl + a], arm.curl, w);
      p[o + A.shrug] += arm.shrug * w;
      busy[a] = Math.max(busy[a], (g.firm || g.lies || holds ? 1 : 0.7) * w);
    }
    this.fresh = false;
  }
  /** The own body as it was a tick ago, seen from the chest, to lay hands on. */
  private where(last: Solved) {
    const { at, turn } = this.drawn;
    for (const b of [B.hip, B.belly, B.chest, B.head, B.leg[0], B.leg[1]]) { for (let k = 0; k < 3; k++) at[b * 3 + k] = last.at[b][k]; for (let k = 0; k < 4; k++) turn[b * 4 + k] = last.Q[b][k]; }
    this.last = last;
  }
  private last!: Solved;
  /** A hand on its way from one thing to the next goes round the own trunk and head, not through them: wrist, palm and finger tips, straight out from the middle of what is in the way. */
  private around(a: number, dt: number) {
    const { last, s } = this, arm = this.arms[a], Q = last.Q[B.chest], root = last.at[B.chest], tips = 0.08 * s.height, high = arm.at[1] > 0.4 * this.high;
    let most = 0, from: number = B.chest;
    for (let y = 0; y > -1.1 * tips; y -= tips / 2) {
      // As the hand was drawn: a wrist does not turn as far as it is asked to.
      qrot(u, last.Q[B.hand[a]], [0, y, 0]); qrot(v, Q, arm.at);
      for (let k = 0; k < 3; k++) v[k] += u[k] + root[k];
      // Only what is as high as that can be in the way.
      for (const b of high ? upper : lower) { const d = deep(this.drawn, b, v) + 0.6 * s.radius[B.hand[a]]; if (d > most) { most = d; from = b; } }
    }
    w3.fill(0);
    if (most > 0) {
      for (let k = 0; k < 3; k++) v[k] = last.at[from][k] - root[k];
      qrot(u, [-Q[0], -Q[1], -Q[2], Q[3]], v);
      // Above the lap it goes ahead: to either side it would leap as it crosses the middle.
      const x = (arm.at[0] - u[0]) * (this.sat ? 0.3 : 1), z = arm.at[2] - u[2], l = Math.hypot(x, z) || 1;
      w3[0] = (x / l) * most * 1.2; w3[2] = (z / l) * most * 1.2;
    }
    for (let k = 0; k < 3; k++) arm.off[k] += (w3[k] - arm.off[k]) * follow(most ? 24 : 5, dt);
  }
  /** Brings the wrist out of the own body, ahead or behind, until hand and sleeve lie on the clothes. */
  private clear(at: number[], a: number, lies = false) {
    const { last, s } = this, Q = last.Q[B.chest], root = last.at[B.chest], room = s.radius[B.hand[a]] * (this.sits > 0.5 ? 0.54 : 0.85), out = at[2] < -0.02 && !lies ? -1 : 1;
    for (let n = 0; n < 4; n++) {
      qrot(v, Q, at);
      for (let k = 0; k < 3; k++) v[k] += root[k];
      let most = -9;
      // Off the thighs upward, off the trunk ahead.
      if (this.sits > 0.25 && out > 0) {
        let up = -9;
        for (const b of B.leg) up = Math.max(up, deep(this.drawn, b, v));
        if (up > -room) at[1] += (up + room) * 0.8;
      }
      for (const b of [B.hip, B.belly, B.chest]) most = Math.max(most, deep(this.drawn, b, v));
      if (most < -room) break;
      at[2] += out * (most + room);
    }
    // A hand that lies somewhere sinks until it does: a thigh, a skirt and a belly are not where a measure says.
    if (lies && this.sits > 0.5) for (let n = 0, most = 0.16; n < 4 && most > 0; n++) {
      qrot(v, Q, at);
      for (let k = 0; k < 3; k++) v[k] += root[k];
      const over = -room - Math.max(depth(this.drawn, trunk, v), depth(this.drawn, B.leg, v));
      if (over < 0.004) break;
      const down = Math.min(most, over * 0.9);
      at[1] -= down; most -= down;
    }
  }
  private rise = 0;
  /** Seconds since it last went up or down on the step. */
  private stays = 0;
  /** Up the step of a car: one foot goes onto it, the hands take hold ahead, the other foot follows with the hips. Who stands there has both soles on it. */
  private climb(p: Pose, dt: number, to: number, i: Intent, sill = 0.34) {
    const was = this.rise;
    this.rise = this.fresh ? to : was + (to - was) * follow(30, dt);
    if (this.rise < 0.004) return void (this.rise = this.stays = 0);
    this.stays = Math.abs(this.rise - was) > 0.002 ? 0 : this.stays + dt;
    const { rise, s } = this, k = ease(0, 0.3, rise), on = ease(0, 0.25, this.stays), sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), hip = P.hip;
    p[hip + 1] += rise - 0.1 * s.thigh * Math.sin(Math.PI * ease(0, 0.65, rise)) * (1 - on); p[P.pitch] += 0.35 * k * (1 - ease(0.35, 0.65, rise)) * (1 - on);
    const least = p[hip + 1] + s.hipDrop - s.thigh - s.shin, step = Math.max(rise, sill * (1 - on));
    for (const a of [0, 1]) {
      const o = P.leg[a], sg = a ? -1 : 1, first = a === this.odd % 2, up = Math.max(on, first ? ease(0.02, 0.22, rise) : ease(0.5 * sill, sill, rise)), far = first ? 0.35 * s.thigh * (1 - ease(0.3, 0.65, rise)) : -0.3 * s.thigh * (1 - up), x = sg * s.hipSide;
      const at = [p[hip] + sn * far + cs * x, Math.max(p[o + L.ankle + 1] + up * (first ? step : Math.min(rise, step)), least), p[hip + 2] + cs * far - sn * x];
      for (let n = 0; n < 3; n++) p[o + L.ankle + n] = mix(p[o + L.ankle + n], at[n], k);
      // The sole lies flat on the step once it is there.
      p[o + L.air] = Math.max(p[o + L.air], k * (1 - ease(0.9, 1, up)));
    }
  }
  /** How far it has moved to the edge of a seat that is a little high for it, 0 to 1. */
  private edge = 0;
  /** How much the cloth of its thighs in the seat keeps it from the edge, 0 to 1. */
  private pressed = 0;
  /** The hips go down to the seat over the feet that stand before it, the trunk bowing first, and the same way up again. */
  private sit(p: Pose, dt: number, seat: number[] | undefined, i: Intent) {
    if (seat) for (let k = 0; k < 3; k++) this.seat[k] = this.sits ? mix(this.seat[k], seat[k], follow(8, dt)) : seat[k];
    this.flat = clamp(this.flat + (seat && this.rest?.does === 'lie' && this.go === 1 ? dt / 1.6 : -dt / (this.rest ? 1.4 : 0.6)), 0, 1);
    if (!this.flat) this.go = clamp(this.go + (seat ? dt / 1.15 : -dt / (this.rest ? 0.95 : 0.5)), 0, 1);
    const k = (this.sits = ease(0, 1, this.go));
    if (!k) return void (this.edge = this.pressed = this.settled = this.stirs = 0);
    // While it bends and leans its clothes say nothing about the seat.
    this.stirs = this.rest && this.rest.does !== 'stand' ? 1 : Math.max(0, this.stirs - dt);
    if (k === 1) this.settled += dt;
    const { s } = this, hip = P.hip, top = this.seat[1] + s.radius[B.leg[0]] - s.hipDrop + this.lift, bow = Math.sin(Math.PI * Math.min(1, this.go * 1.12)) * 0.5;
    // What it wears decides how high it sits: measured under the own hip joints as soon as it nearly sits.
    if (k > 0.8 && (this.settled < 2 || !this.stirs)) {
      let in_ = -9;
      for (const b of B.leg) {
        const j = this.last.at[b], to = this.last.at[b + 1];
        for (let n = 0; n < 3; n++) v[n] = n === 1 ? this.seat[1] : mix(j[n], to[n], 0.12);
        in_ = Math.max(in_, deep(this.drawn, B.hip, v), deep(this.drawn, b, v));
      }
      this.pressed = clamp(this.pressed + (in_ - 0.017) * 40 * dt, 0, 1);
      if (in_ > -0.2) this.lift = clamp(this.lift + clamp(in_ - 0.006 - 0.014 * this.edge, -0.05, 0.05) * follow(this.fresh ? 30 : 5, dt), -0.08, 0.09);
    }
    // Back first, then down.
    const back = ease(0, 0.75, this.go);
    p[hip] = mix(p[hip], this.seat[0], back); p[hip + 2] = mix(p[hip + 2], this.seat[2], back);
    p[hip + 1] = mix(p[hip + 1], top, k);
    p[P.yaw] += wrap(i.yaw - p[P.yaw]) * k; p[P.pitch] = mix(p[P.pitch], -0.1, k) + bow * 0.8; p[P.roll] *= 1 - k;
    p[P.belly] = mix(p[P.belly], 0.12, k) + 0.3 * bow; p[P.chest] = mix(p[P.chest], 0.1, k) + 0.2 * bow; p[P.belly + 1] *= 1 - k; p[P.chest + 1] *= 1 - k;
    p[P.head + 1] -= 0.5 * bow;
    if (this.flat) this.stretch(p, i);
    // Whose soles do not quite reach the ground moves to the edge, and the thighs slope down until they do, as far as the clothes let them.
    const floor = p[P.leg[0] + L.ankle + 1], short = (top + s.hipDrop - 0.3 * s.thigh - 0.94 * s.shin - floor) / s.thigh, high = short - this.lift / s.thigh, edge = (this.edge = ease(0, 0.06, short) * (1 - ease(0.41, 0.46, high)) * (1 - this.pressed) * k * (1 - this.flat));
    p[hip] += Math.sin(i.yaw) * 0.35 * s.thigh * edge; p[hip + 2] += Math.cos(i.yaw) * 0.35 * s.thigh * edge;
    // Legs too short even for that hang from the knee, and swing a little; they come up with the hips.
    const want = floor + short * s.thigh, hangs = clamp(short * 4 * (s.thigh / s.shin), 0, 1) * k * (1 - this.flat) * (1 - edge), under = Math.max(hangs, edge);
    if (!under) return;
    const sn = Math.sin(i.yaw), cs = Math.cos(i.yaw);
    for (const a of [0, 1]) {
      const o = P.leg[a], sg = a ? -1 : 1, swing = 0.05 * s.shin * Math.sin(this.t * 2.6 + a * 2.2 + this.odd) * (0.4 + wander(this.t * 0.3, a)) * (1 - edge) + 0.17 * s.shin * this.kicks * Math.sin(this.t * 5.4 + a * Math.PI) * (1 - edge), far = 0.9 * s.thigh + swing, x = sg * 1.05 * s.hipSide;
      p[o + L.ankle] = mix(p[o + L.ankle], p[hip] + sn * far + cs * x, under); p[o + L.ankle + 1] = mix(p[o + L.ankle + 1], Math.max(floor, want), hangs); p[o + L.ankle + 2] = mix(p[o + L.ankle + 2], p[hip + 2] + cs * far - sn * x, under);
      p[o + L.air] = Math.max(p[o + L.air], hangs);
    }
  }
  /** Down on one knee: the other foot stands ahead, the hips are a thigh above the ground. */
  private kneel(p: Pose, dt: number, i: Intent) {
    this.knelt = this.fresh ? this.knee : clamp(this.knelt + clamp(this.knee - this.knelt, -dt / 0.8, dt / 0.9), 0, 1);
    const k = ease(0, 1, this.knelt);
    if (!k) return;
    const { s } = this, hip = P.hip, back = 1 - this.odd % 2, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), r = s.radius[B.shin[0]], sole = p[P.leg[0] + L.ankle + 1];
    p[hip + 1] = mix(p[hip + 1], sole - s.ankle + r + 0.97 * s.thigh - s.hipDrop, k); p[P.pitch] = mix(p[P.pitch], 0.12, k);
    for (const a of [0, 1]) {
      const o = P.leg[a], sg = a ? -1 : 1, x = sg * s.hipSide * (a === back ? 1.1 : 1.5), far = a === back ? -0.86 * s.shin : 0.95 * s.thigh, up = a === back ? r + 0.02 - s.ankle : 0;
      const to = [p[hip] + sn * far + cs * x, sole + up, p[hip + 2] + cs * far - sn * x];
      for (let n = 0; n < 3; n++) p[o + L.ankle + n] = mix(p[o + L.ankle + n], to[n], k);
      const down = a === back ? 1 : 0;
      p[o + L.kneeTo] = mix(p[o + L.kneeTo], sn, k); p[o + L.kneeTo + 1] = mix(p[o + L.kneeTo + 1], -0.8 * down, k); p[o + L.kneeTo + 2] = mix(p[o + L.kneeTo + 2], cs, k);
      if (!down) continue;
      // It rests on the ball of the foot, the toes bent.
      qeuler(q, i.yaw, 1.15, 0);
      const t = p.subarray(o + L.turn, o + L.turn + 4);
      qslerp(t, t, q, k);
      p[o + L.air] = Math.max(p[o + L.air], k);
    }
  }
  /** From sitting on it to lying there: the trunk goes back while the legs come up, one after the other; one knee stays up with some. */
  private stretch(p: Pose, i: Intent) {
    const { s, flat } = this, k = ease(0, 0.85, flat), sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), hip = P.hip, breath = 0.012 * Math.sin(this.t * 1.5 + this.odd), bed = (this.bed ??= bedOf(s));
    p[P.pitch] = mix(p[P.pitch], -Math.PI / 2 - bed.tilt, k); p[P.belly] = mix(p[P.belly], 0, k) + breath; p[P.chest] = mix(p[P.chest], 0, k) - breath;
    p[P.head] = mix(p[P.head], 0.25 * (hash(this.odd, 21) - 0.5), k); p[P.head + 1] = mix(p[P.head + 1], bed.nod(cushion), k); p[P.head + 2] = mix(p[P.head + 2], 0, k); p[P.headFree] = mix(p[P.headFree], 1, k);
    // Seat and shoulder blades lie on it, and the hips are where they were.
    const top = this.seat[1];
    p[hip + 1] = mix(p[hip + 1], top + bed.hip, k);
    for (const a of [0, 1]) {
      const o = P.leg[a], sg = a ? -1 : 1, up = ease(0.12 + 0.2 * a, 0.75 + 0.25 * a, flat), bent = a === this.odd % 2 && hash(this.odd, 22) < 0.45 ? 0.24 : 0.02, x = sg * s.hipSide * (1.25 + 0.3 * hash(this.odd, 23 + a)), long = (s.thigh + s.shin) * (1 - bent);
      const to = [p[hip] + sn * long + cs * x, top + (bent > 0.1 ? s.ankle : s.rear - 0.025), p[hip + 2] + cs * long - sn * x], arc = 0.16 * Math.sin(Math.PI * up);
      for (let n = 0; n < 3; n++) p[o + L.ankle + n] = mix(p[o + L.ankle + n], to[n], up) + (n === 1 ? arc : 0);
      // Toes up, a little outward; the knee looks at the ceiling. A foot below a bent knee stands on its sole.
      qeuler(q, i.yaw + sg * 0.2, bent > 0.1 ? 0 : -1.25, 0);
      const t = p.subarray(o + L.turn, o + L.turn + 4);
      qslerp(t, t, q, up);
      p[o + L.kneeTo] = mix(p[o + L.kneeTo], sn * 0.2, up); p[o + L.kneeTo + 1] = mix(p[o + L.kneeTo + 1], 1, up); p[o + L.kneeTo + 2] = mix(p[o + L.kneeTo + 2], cs * 0.2, up);
      p[o + L.air] = Math.max(p[o + L.air], up); p[o + L.toe] *= 1 - up;
    }
  }
  /** Arms of whoever lies: one or both hands on the belly, or beside. */
  private lain() {
    const { long, broad } = this, n = Math.floor(hash(this.odd, 25) * 3);
    for (const a of [0, 1]) {
      if (n === 2 || a === n) this.put(a, (-broad / long) * 0.62 + 0.02 * a, -0.72 - 0.2 * a, (this.s.belly[2] / long) + 0.1, [-1, -0.25, 0], [0, 0, -1], 0.25, 1, 1, [1, -0.5, -0.3]);
      else this.put(a, 0.3, -1.02, -0.02, [0.1, -1, 0], [-0.6, 0, -0.8], 0.3);
    }
  }
}
