// Everyday life: how somebody stands, sits, talks and listens, and what the hands do meanwhile. No clips: every tick each hand has a place on or before the own
// body, measured in its own arms and laid on its own skin, and goes there softly from wherever it is. Whoever comes from one thing to the next so never jumps.
import { clamp, cross, ease, follow, mix, qbasis, qmul, qrel, qrot, qslerp, wander, wrap, type Vec } from './math';
import { A, L, P, Solved, type Pose } from './pose';
import { B, type Skeleton } from './skeleton';
import { deep, type Drawn } from './surface';
import type { Gait, Intent } from './gait';

/** What somebody at rest does. */
export const doings = ['stand', 'talk', 'listen', 'plead', 'glance', 'hug', 'bang', 'press', 'give', 'sign', 'wave'] as const;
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
  /** What it holds, by its number in `things`. */
  thing?: number;
  nature: Nature;
};
type Goal = {
  /** How far the hand is there; 0: it hangs. */
  w: number;
  /** The wrist from the chest joint, and where the elbow points: to its own side, up, ahead. Metres. */
  at: number[]; pole: number[];
  /** Where the fingers point and where the palm looks, and how much that counts. */
  tips: number[]; palm: number[]; sure: number;
  curl: number; shrug: number;
};
const down = [0.45, -1, -0.45];
const hang = (): Goal => ({ w: 0, at: [0, 0, 0], pole: [...down], tips: [0, -1, 0], palm: [-1, 0, 0], sure: 0, curl: 0.3, shrug: 0 });
/** The way arms are kept while they have nothing to do. */
export const stances = ['hang', 'clasp', 'cross', 'hip', 'hips', 'elbow', 'back'] as const;
export type Stance = (typeof stances)[number];
const hash = (a: number, b: number) => { const x = Math.sin((a % 9973) * 127.1 + (b % 9973) * 311.7) * 43758.5453; return x - Math.floor(x); };
const w = [0, 0, 0], v = [0, 0, 0], u = [0, 0, 0], q = [0, 0, 0, 1], q2 = [0, 0, 0, 1];

export class Repose {
  rest?: Rest;
  /** How far it sits, 0 to 1, and when it began to go down or up. */
  sits = 0;
  private go = 0;
  /** For pictures and checks: these arms, whoever it is. */
  only?: Stance;
  private seat = [0, 0, 0];
  private lift = 0;
  private readonly arms = [0, 1].map(() => ({ w: 0, at: [0, 0, 0], pole: [...down], turn: [0, 0, 0, 1], sure: 0, curl: 0.3, shrug: 0, speed: [0, 0, 0] }));
  private readonly goals = [hang(), hang()];
  /** Nod, turn and tilt of the head, bend and turn of the trunk, as they are. */
  private readonly small = new Float64Array(6);
  private readonly wish = new Float64Array(6);
  private t = 0;
  private readonly solve: Solved;
  private readonly odd: number;
  private readonly long: number;
  /** Half the breadth of the shoulders, and how high they are above the chest joint. */
  private readonly broad: number; private readonly high: number;
  private readonly drawn: Drawn & { at: Float64Array; turn: Float64Array };
  constructor(private readonly s: Skeleton, seed: number) {
    this.solve = new Solved(s);
    this.odd = seed;
    this.long = s.upper + s.fore;
    const o = s.offset[B.arm[0]];
    this.broad = Math.abs(o[0]); this.high = o[1];
    this.drawn = { s, at: new Float64Array(48), turn: new Float64Array(64) };
  }
  /** Set down as it is meant to be, without a way there. */
  now() { if (this.rest?.seat) (this.sits = this.go = 1), this.seat.splice(0, 3, ...this.rest.seat); this.fresh = true; }
  private fresh = false;
  /** How far the mouth is open with what it says, 0 to 1. */
  voice = 0;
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
  private put(i: number, x: number, y: number, z: number, tips: number[], palm: number[], curl = 0.25, sure = 1, w = 1, pole = down) {
    const g = this.goals[i], { long, broad, high } = this;
    g.w = w; g.at[0] = broad + x * long; g.at[1] = high + y * long; g.at[2] = z * long;
    for (let k = 0; k < 3; k++) (g.tips[k] = tips[k]), (g.palm[k] = palm[k]), (g.pole[k] = pole[k]);
    g.curl = curl; g.sure = sure; g.shrug = 0;
  }
  private keepArms(stance: Stance, side: number) {
    const { long, broad, goals } = this, mid = -broad / long, o = 1 - side, b = this.s.belly;
    for (const g of goals) (g.w = 0), (g.shrug = 0), (g.curl = 0.3);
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
      const late = k * 0.03, out = 0.02 + 0.14 * size * hash(key, stroke + 60);
      if (kind === 'open') this.put(i, out, up + beat - late, 0.55 * size + 0.05, [0.3, 0.15, 1], [-0.25, 1, 0.1], 0.12);
      else if (kind === 'chop') this.put(i, -0.1, up + 0.05 + 2.6 * beat, 0.5 * size + 0.05, [-0.15, 0.25, 1], [-1, 0.15, 0], 0.15);
      else if (kind === 'me' && !k) this.put(i, -this.broad / this.long + 0.12, -0.27 + beat, 0.24, [-0.9, 0.35, 0], [0, 0, -1], 0.2);
      else if (kind === 'there') this.put(i, 0.3 * size, up + 0.16 + beat, 0.62 * size, [0.45, 0.25, 1], [-0.7, 0.6, 0], 0.18);
      else if (kind === 'frame') this.put(i, 0.02, up + 0.04 + beat, 0.5 * size, [-0.1, 0.2, 1], [-1, 0, 0.1], 0.12);
      else if (kind === 'shrug') this.put(i, 0.22 * size, up + 0.02, 0.36 * size, [0.75, 0.1, 0.7], [0, 1, 0.1], 0.08), (this.goals[i].shrug = 0.22 * size);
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
  private onThigh(i: number, t: number, far: number, mid = 0, curl = 0.35) {
    const { last, s, goals } = this, g = goals[i], hip = last.at[B.leg[t]], knee = last.at[B.shin[t]], other = 1 - t, h2 = last.at[B.leg[other]], k2 = last.at[B.shin[other]], Q = last.Q[B.chest], from = last.at[B.arm[i]];
    // As far as the arm reaches.
    for (; far > 0.12; far -= 0.08) if (Math.hypot(mix(hip[0], knee[0], far) - from[0], mix(hip[1], knee[1], far) + 0.08 - from[1], mix(hip[2], knee[2], far) - from[2]) < 0.9 * this.long) break;
    for (let k = 0; k < 3; k++) { const a = mix(hip[k], knee[k], far), b = mix(h2[k], k2[k], far); w[k] = mix(a, (a + b) / 2, mid); }
    // Up square to the thigh, as far as leg and hand are thick there.
    for (let k = 0; k < 3; k++) u[k] = knee[k] - hip[k];
    const l = Math.hypot(u[0], u[1], u[2]) || 1, up = u[1] / l, r = mix(s.radius[B.leg[0]], s.radius[B.shin[0]], far * 0.7) * 1.02 + s.radius[B.hand[i]] * 0.75;
    for (let k = 0; k < 3; k++) w[k] += (+(k === 1) - up * (u[k] / l)) * r - last.at[B.chest][k];
    qrot(v, [-Q[0], -Q[1], -Q[2], Q[3]], w);
    const sg = i ? -1 : 1;
    g.w = 1; g.at[0] = v[0] * sg; g.at[1] = v[1]; g.at[2] = v[2];
    // Fingers along the leg and over it, palm down.
    qrot(u, [-Q[0], -Q[1], -Q[2], Q[3]], [u[0] / l, u[1] / l - 0.12, u[2] / l]);
    g.tips[0] = u[0] * sg - 0.25 - 0.8 * mid; g.tips[1] = u[1]; g.tips[2] = u[2];
    g.palm[0] = -0.15; g.palm[1] = -1; g.palm[2] = 0.1;
    g.pole[0] = 0.9; g.pole[1] = -0.5; g.pole[2] = -0.5; g.sure = 0.95; g.curl = curl; g.shrug = 0;
  }
  /** Hands of somebody who sits: on both knees, in the lap, one here and one there; leaning on the knees when it has a temper. */
  private keepSeated(side: number) {
    const { nature: n } = this.rest!, k = Math.floor(this.t / (11 + 8 * hash(this.odd, 5)) + hash(this.odd, 6)), a = (hash(this.odd, 30) * 0.7 + 0.3 * hash(this.odd, 31 + (k % 3))), w = this.wish;
    if (a < 0.3 + 0.25 * (1 - n.courage)) this.onThigh(1 - side, 1 - side, 0.42, 0.85), this.onThigh(side, side, 0.5, 0.8), (this.goals[side].at[1] += 0.028);
    else if (a < 0.72 || n.temper < 0.45) this.onThigh(side, side, 0.72), this.onThigh(1 - side, 1 - side, 0.5 + 0.3 * hash(this.odd, 33));
    else this.onThigh(0, 0, 0.85, 0.2), this.onThigh(1, 1, 0.85, 0.2), (w[3] += 0.34), (w[0] -= 0.2);
  }
  private act(r: Rest) {
    const { does, nature: n } = r, side = hash(this.odd, 2) < 0.6 ? 1 : 0, w = this.wish, t = r.said;
    w.fill(0);
    if (this.sits > 0.25 && does !== 'hug') this.keepSeated(side);
    else this.keepArms(does === 'hug' ? 'cross' : does === 'stand' || does === 'listen' || does === 'talk' ? this.stance() : 'hang', side);
    if (does === 'talk') this.speak(r);
    else if (does === 'listen') this.hear(r);
    else if (does === 'plead') {
      // Both open hands towards whoever could help, again and again.
      const k = 0.5 + 0.5 * Math.sin(t * 2.4 + this.odd);
      for (const i of [0, 1]) this.put(i, -0.02 + 0.08 * k, -0.42 + 0.1 * k, 0.52 + 0.14 * k * n.expression, [0.1, 0.45, 1], [-0.35, 1, 0.1], 0.12);
      w[3] += 0.14 + 0.06 * k; w[0] -= 0.08; w[2] += 0.12 * Math.sin(t * 1.3 + this.odd);
    } else if (does === 'glance') {
      const k = Math.sin(t * 0.8 + this.odd);
      w[1] += 0.75 * Math.sign(k) * ease(0.15, 0.6, Math.abs(k)); w[5] += 0.12 * k;
      if (this.sits < 0.25) this.keepArms(n.courage < 0.5 ? 'elbow' : 'hang', side);
    } else if (does === 'hug') { w[3] += 0.16; w[0] += 0.12; w[4] += 0.05 * Math.sin(t * 1.1); }
    else if (does === 'bang' || does === 'press') {
      const hits = does === 'bang';
      for (const i of [0, 1]) {
        // Fists by turns against what is before it; palms lean on it.
        const k = hits ? Math.max(0, Math.sin(t * 7.5 + i * Math.PI + this.odd)) ** 0.7 : 0.9 + 0.1 * Math.sin(t * 1.4 + this.odd);
        this.put(i, -0.05, 0.02 + 0.06 * (1 - k) + 0.05 * i, 0.4 + 0.36 * k, hits ? [-0.1, 1, 0.25] : [0, 1, 0.12], hits ? [-0.5, 0, 1] : [0, -0.1, 1], hits ? 0.8 : 0.08);
      }
      w[3] += hits ? 0.1 : 0.18; w[0] -= 0.05;
    } else if (does === 'give' || does === 'sign') {
      if (does === 'give') for (const i of [0, 1]) this.put(i, -0.12, -0.46, 0.68, [-0.1, 0.05, 1], [-0.7, 0.7, 0], 0.25);
      else this.put(1, -0.2 + 0.05 * Math.sin(t * 6), -0.44, 0.42, [-0.5, -0.25, 0.8], [-0.4, -0.9, 0], 0.7), this.put(0, -0.2, -0.52, 0.42, [-0.35, 0.05, 1], [0, 1, -0.2], 0.3), (w[0] += 0.32);
    } else if (does === 'wave') this.put(1, 0.14 + 0.1 * Math.sin(t * 9), 0.32, 0.3, [0.25 * Math.sin(t * 9), 1, 0], [0, 0, 1], 0.06, 1, 1, [1, -0.6, -0.1]);
  }
  /** Every tick, over the standing pose. */
  write(p: Pose, dt: number, i: Intent, gait: Gait, busy: number[], last: Solved, quiet: boolean) {
    const r = this.rest;
    this.t += dt;
    const on = !!r && quiet && !gait.moving;
    this.where(last);
    if (on) this.act(r); else { this.wish.fill(0); for (const g of this.goals) (g.w = 0), (g.shrug = 0); }
    // Hands that have a place do nothing else.
    gait.seated = this.sits > 0.5;
    gait.quietly = this.goals.some(g => g.w > 0) || this.go > 0;
    this.sit(p, dt, on ? r.seat : undefined, i);
    // Syllables, with a breath between two groups of them.
    const says = on && (r.does === 'talk' || r.does === 'plead') ? Math.max(0, Math.sin(r.said * 21 + this.odd) * 0.6 + Math.sin(r.said * 13.7) * 0.5) * ease(-0.75, -0.45, Math.sin(r.said * 2.3 + this.odd)) : 0;
    this.voice += (says - this.voice) * follow(24, dt);
    const { small, wish, arms, goals, solve } = this;
    for (let k = 0; k < 6; k++) small[k] += (wish[k] - small[k]) * follow(k < 3 ? 9 : 5, dt);
    p[P.head + 1] += small[0]; p[P.head] += small[1]; p[P.head + 2] += small[2];
    p[P.belly] += 0.5 * small[3]; p[P.chest] += 0.5 * small[3]; p[P.chest + 1] += small[4]; p[P.belly + 2] += 0.4 * small[5]; p[P.chest + 2] += 0.6 * small[5];
    if (!on && arms[0].w < 1e-3 && arms[1].w < 1e-3) { arms[0].w = arms[1].w = 0; this.fresh = false; return; }
    solve.solve(p, true);
    const chest = solve.Q[B.chest], root = solve.at[B.chest];
    for (const a of [0, 1]) {
      const arm = arms[a], g = goals[a], o = P.arm[a], sg = a ? -1 : 1;
      // Where the hand hangs now, seen from the chest: from there it sets off, and there it goes back to.
      if (arm.w < 1e-3 || this.fresh) {
        if (!g.w) { arm.w = 0; continue; }
        qrel(q, last.Q[B.chest], last.Q[B.hand[a]]);
        for (let k = 0; k < 4; k++) arm.turn[k] = q[k];
        for (let k = 0; k < 3; k++) v[k] = last.at[B.hand[a]][k] - last.at[B.chest][k];
        qrot(v, [-last.Q[2][0], -last.Q[2][1], -last.Q[2][2], last.Q[2][3]], v);
        for (let k = 0; k < 3; k++) (arm.at[k] = v[k]), (arm.speed[k] = 0), (arm.pole[k] = g.pole[k] * (k ? 1 : sg));
        arm.sure = 0; arm.curl = p[P.curl + a];
      }
      arm.w += clamp(g.w - arm.w, -dt / 0.45, dt / 0.3);
      if (this.fresh) arm.w = g.w;
      if (g.w) {
        for (let k = 0; k < 3; k++) u[k] = g.at[k] * (k ? 1 : sg);
        this.clear(u, a);
        // Soft at both ends, as quick as somebody who has time.
        const f = 2.1 * 2 * Math.PI;
        for (let k = 0; k < 3; k++) {
          if (this.fresh) { arm.at[k] = u[k]; arm.pole[k] = g.pole[k] * (k ? 1 : sg); continue; }
          arm.speed[k] += (f * f * (u[k] - arm.at[k]) - 2 * f * arm.speed[k]) * dt;
          arm.at[k] += arm.speed[k] * dt;
          arm.pole[k] += (g.pole[k] * (k ? 1 : sg) - arm.pole[k]) * follow(7, dt);
        }
        const X = [-g.palm[0], -sg * g.palm[1], -sg * g.palm[2]], Y = [-sg * g.tips[0], -g.tips[1], -g.tips[2]];
        // Seen from its left side the palm of a left hand looks to -X, of a right one to +X.
        const along = (X[0] * Y[0] + X[1] * Y[1] + X[2] * Y[2]) / (Y[0] ** 2 + Y[1] ** 2 + Y[2] ** 2);
        for (let k = 0; k < 3; k++) X[k] -= along * Y[k];
        qbasis(q, X, Y, cross([0, 0, 0], X, Y));
        qslerp(arm.turn, arm.turn, q, this.fresh ? 1 : follow(9, dt));
      }
      arm.sure += ((g.w ? g.sure : 0) - arm.sure) * (this.fresh ? 1 : follow(8, dt));
      arm.curl += ((g.w ? g.curl : 0.3) - arm.curl) * (this.fresh ? 1 : follow(8, dt));
      arm.shrug += (g.shrug - arm.shrug) * follow(7, dt);
      const w = ease(0, 1, arm.w) * (1 - busy[a]);
      if (w <= 0) continue;
      qrot(v, chest, arm.at); qrot(u, chest, arm.pole);
      const had = p[o + A.reach];
      for (let k = 0; k < 3; k++) (p[o + A.hand + k] = mix(had ? p[o + A.hand + k] : v[k] + root[k], v[k] + root[k], w)), (p[o + A.elbowTo + k] = u[k]);
      p[o + A.reach] = Math.max(had, w);
      p.set(qmul(q2, chest, arm.turn), o + A.turn);
      p[o + A.hold] = Math.max(p[o + A.hold], w * arm.sure);
      p[P.curl + a] = mix(p[P.curl + a], arm.curl, w);
      p[o + A.shrug] += arm.shrug * w;
      busy[a] = Math.max(busy[a], 0.7 * w);
    }
    this.fresh = false;
  }
  /** The own body as it was a tick ago, seen from the chest, to lay hands on. */
  private where(last: Solved) {
    const { at, turn } = this.drawn;
    for (const b of [B.hip, B.belly, B.chest, B.leg[0], B.leg[1]]) { for (let k = 0; k < 3; k++) at[b * 3 + k] = last.at[b][k]; for (let k = 0; k < 4; k++) turn[b * 4 + k] = last.Q[b][k]; }
    this.last = last;
  }
  private last!: Solved;
  /** Brings the wrist out of the own body, ahead or behind, until hand and sleeve lie on the clothes. */
  private clear(at: number[], a: number) {
    const { last, s } = this, Q = last.Q[B.chest], root = last.at[B.chest], room = s.radius[B.hand[a]] * 0.85, out = at[2] < -0.02 ? -1 : 1;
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
      if (most < -room) return;
      at[2] += out * (most + room);
    }
  }
  /** The hips go down to the seat over the feet that stand before it, the trunk bowing first, and the same way up again. */
  private sit(p: Pose, dt: number, seat: number[] | undefined, i: Intent) {
    if (seat) for (let k = 0; k < 3; k++) this.seat[k] = this.sits ? mix(this.seat[k], seat[k], follow(8, dt)) : seat[k];
    this.go = clamp(this.go + (seat ? dt / 1.15 : -dt / 0.95), 0, 1);
    const k = (this.sits = ease(0, 1, this.go));
    if (!k) return;
    const { s } = this, hip = P.hip, top = this.seat[1] + s.radius[B.leg[0]] - s.hipDrop + this.lift, bow = Math.sin(Math.PI * Math.min(1, this.go * 1.12)) * 0.5;
    // What it wears decides how high it sits: measured under the own hip joints as soon as it nearly sits.
    if (k > 0.8) {
      let in_ = -9;
      for (const b of B.leg) {
        const j = this.last.at[b], to = this.last.at[b + 1];
        for (let n = 0; n < 3; n++) v[n] = n === 1 ? this.seat[1] : mix(j[n], to[n], 0.12);
        in_ = Math.max(in_, deep(this.drawn, B.hip, v), deep(this.drawn, b, v));
      }
      if (in_ > -0.2) this.lift = clamp(this.lift + clamp(in_ - 0.006, -0.05, 0.05) * follow(this.fresh ? 30 : 5, dt), -0.08, 0.09);
    }
    // Back first, then down.
    const back = ease(0, 0.75, this.go);
    p[hip] = mix(p[hip], this.seat[0], back); p[hip + 2] = mix(p[hip + 2], this.seat[2], back);
    p[hip + 1] = mix(p[hip + 1], top, k);
    p[P.yaw] += wrap(i.yaw - p[P.yaw]) * k; p[P.pitch] = mix(p[P.pitch], -0.1, k) + bow * 0.8; p[P.roll] *= 1 - k;
    p[P.belly] = mix(p[P.belly], 0.12, k) + 0.3 * bow; p[P.chest] = mix(p[P.chest], 0.1, k) + 0.2 * bow; p[P.belly + 1] *= 1 - k; p[P.chest + 1] *= 1 - k;
    p[P.head + 1] -= 0.5 * bow;
    // Legs too short for this seat hang from the knee, and swing a little; they come up with the hips.
    const floor = p[P.leg[0] + L.ankle + 1], want = top + s.hipDrop - 0.3 * s.thigh - 0.94 * s.shin, hangs = clamp((want - floor) / (0.25 * s.shin), 0, 1) * k;
    if (!hangs) return;
    const sn = Math.sin(i.yaw), cs = Math.cos(i.yaw);
    for (const a of [0, 1]) {
      const o = P.leg[a], sg = a ? -1 : 1, swing = 0.05 * s.shin * Math.sin(this.t * 2.6 + a * 2.2 + this.odd) * (0.4 + wander(this.t * 0.3, a)), far = 0.9 * s.thigh + swing, x = sg * 1.05 * s.hipSide;
      p[o + L.ankle] = mix(p[o + L.ankle], p[hip] + sn * far + cs * x, hangs); p[o + L.ankle + 1] = mix(p[o + L.ankle + 1], Math.max(floor, want), hangs); p[o + L.ankle + 2] = mix(p[o + L.ankle + 2], p[hip + 2] + cs * far - sn * x, hangs);
      p[o + L.air] = Math.max(p[o + L.air], hangs);
    }
  }
}
