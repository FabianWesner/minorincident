// A four-legged animal: gait with feet that stay where they were put, a back that bends, and head, ears, tail, tongue on top.
// Free of three.js and of the game: plain numbers, fixed tick, same input gives the same movement. Knows no animal by name: sizes come from the joints of the file, manners from `nature`.
import { clamp, dot, ease, follow, len, mix, qaxis, qbetween, qeuler, qmul, qrel, qrot, qslerp, spring, unit, wander, wrap, type Vec } from '../core/math';

export type Gait = { /** Speed in leg lengths per second at which it begins and is fullest. */ from: number; to: number; /** Strides per second at both. */ rate: [number, number]; duty: number; /** Phase at which FL FR BL BR touch down. */ off: [number, number, number, number]; lift: number; bob: number; rock: number; bend: number };
export const gaits: Record<string, Gait> = {
  walk: { from: 0, to: 4.6, rate: [1.25, 2.5], duty: 0.64, off: [0.25, 0.75, 0, 0.5], lift: 0.17, bob: 0.018, rock: 0, bend: 0.1 },
  trot: { from: 4.6, to: 12, rate: [2.45, 3.25], duty: 0.46, off: [0, 0.5, 0.5, 0], lift: 0.26, bob: 0.06, rock: 0, bend: 0.08 },
  gallop: { from: 12, to: 28, rate: [2.9, 3.9], duty: 0.3, off: [0.5, 0.62, 0, 0.13], lift: 0.4, bob: 0.03, rock: 0.092, bend: 0.8 },
};
export type Nature = { gaits?: Partial<Record<string, Partial<Gait>>>; /** Tail at rest: raised (radians), and how far and fast it wags when happy. */ tail: { up: number; wag: number; hz: number }; /** Ears: 0 stiff, 1 soft. */ ears: number; /** How much the head goes along with every step. */ nod: number; /** Head raised at rest, radians. */ proud: number; /** Hip height when it sits, share of standing; 1: this animal does not sit. */ seat: number; /** Infected, 0 to 1: hanging head, slack jaw, one bad leg, jerks. */ sick: number };
export const nature: Nature = { tail: { up: 0.1, wag: 0.55, hz: 3.4 }, ears: 0.6, nod: 1, proud: 0.12, seat: 0.5, sick: 0 };
export type Mood = 'calm' | 'happy' | 'alert' | 'growl' | 'afraid';
export type Joints = Record<string, [number, number, number]>;
export const legs = ['FL', 'FR', 'BL', 'BR'] as const;
const chain = (l: string) => (l[0] === 'F' ? ['arm', 'foreArm', 'hand', 'pawF'] : ['leg', 'shin', 'foot', 'pawB']).map(n => n + l[1]);
const sub = (a: Vec, b: Vec) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
type Leg = { name: string; front: boolean; names: string[]; rest: number[][]; l: number[]; /** The foot under the shoulder, from the middle of the body. */ home: number[]; at: number[]; from: number[]; air: number; w0: number; /** Carried by its own clock instead of the gait: a step to stand well, a late foot, the end of a leap. */ quick: boolean; /** The body has left it behind. */ late: boolean; clock: number; up: number; toe: number };
type Act = { name: string; t: number; long: number };
const lengths: Record<string, number> = { bark: 0.46, shake: 1.25, leap: 0.72, hurt: 0.5, bite: 0.62 };

export class Beast {
  readonly parents: Record<string, string>;
  /** World turn and place of every joint; `local` is the turn against the parent. */
  readonly world: Record<string, number[]> = {};
  readonly place: Record<string, number[]> = {};
  readonly local: Record<string, number[]> = {};
  readonly root = { at: [0, 0, 0], yaw: 0 };
  /** Moods of the face, 0 to 1, by the names in the file. */
  readonly face: Record<string, number> = { blinkL: 0, blinkR: 0, blinkMidL: 0, blinkMidR: 0, browUp: 0, browDown: 0, smile: 0, bare: 0, wide: 0 };
  readonly intent: { speed: number; yaw: number; look: number[] | null; mood: Mood; sit: boolean; lie: boolean; dead: boolean; tongue: boolean } = { speed: 0, yaw: 0, look: null, mood: 'calm', sit: false, lie: false, dead: false, tongue: false };
  /** Height of the ground. */
  ground: (x: number, z: number) => number = () => 0;
  speed = 0;
  time = 0;
  gait = 'walk';
  readonly legs: Leg[];
  /** Length of the shorter pair of legs: everything scales with it. */
  readonly leg: number;
  /** How far a foot can go forward and back on the ground without lifting the body off it. */
  private readonly way: number;
  private readonly dip = [0, 0];
  private readonly need = [0, 0];
  private turn = 0;
  private phase = 0;
  private off = [...gaits.walk.off];
  private act_: Act | null = null;
  private readonly s = { hipY: [0, 0], chestY: [0, 0], bend: [0, 0], side: [0, 0], roll: [0, 0], lean: [0, 0], headYaw: [0, 0], headPitch: [0, 0], headRoll: [0, 0], sit: [0, 0], lie: [0, 0], jaw: [0, 0], tongue: [0, 0], dead: [0, 0], out: [0, 0], earF: [0, 0], pack: [0, 0], packSide: [0, 0], bell: [0, 0], bellSide: [0, 0] } as Record<string, number[]>;
  private readonly tail = Array.from({ length: 3 }, () => ({ up: [0, 0], side: [0, 0] }));
  private readonly trunk = Array.from({ length: 4 }, () => ({ up: [0, 0], side: [0, 0] }));
  private readonly ears = ['L', 'R'].map(() => ({ fold: [0, 0], side: [0, 0] }));
  private headWas: number[] | null = null;
  private headSpeed = [0, 0, 0];
  private packWas: number[] | null = null;
  private packSpeed = [0, 0, 0];
  private calm = 0;
  private pant = 0;
  private fallen = 0;
  private lift = 0;
  private readonly gaze = [0, 0];
  private readonly beat = { rate: 0, duty: 0, dr: 0, dd: 0 };
  private still = 0;
  constructor(readonly joints: Joints, readonly parentOf: Record<string, string>, readonly manner: Nature = nature, readonly seed = 1) {
    this.parents = parentOf;
    this.legs = legs.map(name => {
      const names = chain(name), rest = names.map(n => [...joints[n]]), front = name[0] === 'F';
      return { name, front, names, rest, l: [0, 1, 2].map(i => len(sub(rest[i + 1], rest[i]))), home: [rest[3][0], 0, rest[3][2]], at: [rest[3][0], 0, rest[3][2]], from: [0, 0, 0], air: 0, w0: 0, quick: false, late: false, clock: 0, up: 0, toe: 0 };
    });
    this.leg = Math.min(...this.legs.map(l => l.rest[0][1]));
    this.way = Math.min(...this.legs.map(l => 1.55 * Math.sqrt(Math.max(0.0001, (l.l[0] + l.l[1] + l.l[2]) ** 2 - (0.95 * (l.rest[0][1] - l.rest[3][1])) ** 2)))) + 0.3 * this.leg;
    for (const n of Object.keys(joints)) (this.world[n] = [0, 0, 0, 1]), (this.place[n] = [...joints[n]]), (this.local[n] = [0, 0, 0, 1]);
    this.s.hipY[0] = joints.hip[1];
    this.s.chestY[0] = joints.chest[1];
  }
  put(x: number, z: number, yaw = 0) {
    this.root.at = [x, this.ground(x, z), z];
    this.root.yaw = this.intent.yaw = yaw;
    this.place.root = [...this.root.at];
    this.world.root = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    for (const l of this.legs) (l.at = this.homeOf(l)), (l.air = 0), (l.quick = false);
    this.headWas = this.packWas = null;
  }
  act(name: 'bark' | 'shake' | 'leap' | 'hurt' | 'bite') {
    if (name === 'leap') for (const l of this.legs) l.from = [...l.at];
    if (!this.intent.dead) this.act_ = { name, t: 0, long: lengths[name] };
  }
  get acting() {
    return this.act_?.name;
  }
  private rule(name: string): Gait {
    return { ...gaits[name], ...this.manner.gaits?.[name] };
  }
  /** Where a foot stands when the body is at rest over it, seconds from now. */
  private homeOf(l: Leg, ahead = 0) {
    const yaw = this.root.yaw + this.turn * ahead, mid = this.root.yaw + (this.turn * ahead) / 2, c = Math.cos(yaw), s = Math.sin(yaw), sit = this.s.sit[0], lie = this.s.lie[0];
    // Sitting: the hind feet come forward and out.
    const x = l.home[0] * (1 + (l.front ? 0.02 : 0.32) * sit + (l.front ? 0.1 : 0.4) * lie), z = l.home[2] + (l.front ? -0.12 * sit + 0.5 * lie : 0.42 * sit + 0.3 * lie) * this.leg, d = this.speed * ahead;
    const o = [this.root.at[0] + Math.sin(mid) * d + x * c + z * s, 0, this.root.at[2] + Math.cos(mid) * d - x * s + z * c];
    o[1] = this.ground(o[0], o[2]);
    return o;
  }
  step(dt = 1 / 60) {
    const { intent, s, leg } = this, dead = intent.dead ? 1 : 0;
    this.time += dt;
    if (this.act_ && (this.act_.t += dt) > this.act_.long) this.act_ = null;
    const leap = this.act_?.name === 'leap' ? this.act_.t / this.act_.long : 0;
    // ---- way
    const want = dead || intent.sit || intent.lie || s.sit[0] > 0.5 ? 0 : intent.speed, was = this.speed;
    // What is big takes longer to get going and to stop.
    const heave = Math.sqrt(0.22 * Math.min(leg, 0.22 * 0.22 / leg));
    this.speed += clamp(want - this.speed, -60 * heave * dt, 33 * heave * dt);
    const push = (this.speed - was) / dt, off = wrap(intent.yaw - this.root.yaw), most = dead ? 0 : mix(2.6, 5.4, ease(0, 14, this.speed / leg)) * Math.min(1, Math.sqrt(0.22 / leg)) /* long legs need longer to step round */;
    this.turn += clamp(clamp(off * 7, -most, most) - this.turn, -26 * dt, 26 * dt);
    this.root.yaw += this.turn * dt;
    this.root.at[0] += Math.sin(this.root.yaw) * this.speed * dt;
    this.root.at[2] += Math.cos(this.root.yaw) * this.speed * dt;
    this.root.at[1] += (this.ground(this.root.at[0], this.root.at[2]) - this.root.at[1]) * follow(14, dt);
    this.still = this.speed < 0.05 ? this.still + dt : 0;
    // ---- gait
    const pace = Math.max(this.speed, Math.abs(this.turn) * this.joints.chest[2] * 2.4), v = pace / leg, k = this.gait;
    this.gait = v > (k === 'gallop' ? 10.6 : 12.2) ? 'gallop' : v > (k === 'walk' ? 4.9 : 4.1) ? 'trot' : 'walk';
    const g = this.rule(this.gait), t = clamp((v - g.from) / (g.to - g.from), 0, 1), rate0 = mix(g.rate[0], g.rate[1], t) * Math.sqrt(0.2 / leg);
    // The way of a foot on the ground is bounded by the leg: short legs step faster and are longer in the air.
    const lack = Math.max(1, (pace * g.duty) / (rate0 * this.way)), moving = pace > 0.06, rate1 = rate0 * lack ** 0.45, duty1 = g.duty / lack ** 0.55, B = this.beat;
    // From one gait to the next the beat glides: a foot in the air must not jump on its way.
    if (this.gait !== k && B.rate) (B.dr = B.rate - rate1), (B.dd = B.duty - duty1);
    B.dr *= 1 - follow(9, dt);
    B.dd *= 1 - follow(9, dt);
    const rate = (B.rate = rate1 + B.dr), duty = (B.duty = duty1 + B.dd);
    if (moving) this.phase += rate * dt;
    for (let i = 0; i < 4; i++) {
      const d = g.off[i] - this.off[i];
      this.off[i] += clamp(d - Math.round(d), -1.6 * dt, 1.6 * dt);
    }
    const here = this.legs.map(l => this.homeOf(l));
    let f2 = 0, h2 = 0, f1 = 0, h1 = 0;
    this.legs.forEach((l, i) => {
      const u = this.phase - this.off[i] - Math.floor(this.phase - this.off[i]);
      if (dead) return;
      const mid = 2 * Math.PI * (u - duty / 2);
      if (moving) l.front ? ((f1 += Math.cos(mid) / 2), (f2 += Math.cos(2 * mid) / 2)) : ((h1 += Math.cos(mid) / 2), (h2 += Math.cos(2 * mid) / 2));
      if (leap && leap < 0.86) {
        // In the air: gathered at first, then the front reaches out.
        if (!l.air) l.w0 = 0;
        const home = this.homeOf(l), c = Math.cos(this.root.yaw), sn = Math.sin(this.root.yaw), z = l.front ? mix(0.25, 0.95, ease(0.05, 0.4, leap)) - 0.75 * ease(0.62, 0.86, leap) : mix(-0.2, -1.05, ease(0.1, 0.35, leap)) + 1.35 * ease(0.45, 0.86, leap), up = this.leapUp(leap) + 0.3 * leg * ease(0.05, 0.25, leap) * (1 - ease(0.6, 0.86, leap));
        const in_ = ease(0, 0.2, leap), o = [home[0] + sn * z * leg, home[1] + up, home[2] + c * z * leg], back = [Math.sin(this.root.yaw) * this.speed * dt, 0, Math.cos(this.root.yaw) * this.speed * dt];
        l.from = add(l.from, back);
        l.at = o.map((x, k) => mix(l.from[k], x, in_));
        l.air = 1; l.up = up; l.toe = 0.7; l.quick = false;
        return;
      }
      const hurry = (from = l.at) => ((l.air = 1), (l.quick = true), (l.clock = 0), (l.from = [...from]));
      if (leap && l.air && !l.quick) hurry();
      else if (!moving && !leap && l.air && !l.quick) hurry();
      else if (moving && !l.air && (l.late || Math.hypot(l.at[0] - here[i][0], l.at[2] - here[i][2]) > 0.54 * this.way + 1.5 * this.speed * dt)) hurry();
      if (moving && !l.quick) {
        if (u >= duty) {
          const w = (u - duty) / (1 - duty);
          if (!l.air) (l.air = 1), (l.w0 = Math.min(w, 0.6)), (l.from = [...l.at]);
          const p = clamp((w - l.w0) / (1 - l.w0), 0, 1), left = ((1 - w) * (1 - duty)) / rate, to = this.homeOf(l, left + duty / rate / 2);
          this.swing(l, p, to, g.lift * mix(0.55, 1, t) * leg * (this.manner.sick && i === 2 + (this.seed & 1) ? 1 - 0.75 * this.manner.sick : 1));
        } else if (l.air) (l.at = this.homeOf(l, (duty / 2 - u) / rate)), this.land(l);
        return;
      }
      // Standing: a foot that is off its place steps home, one at a time.
      const to = this.homeOf(l, moving ? 0.15 * (1 - l.clock) + (0.35 * this.way) / Math.max(pace, 0.1) : 0);
      if (!l.air) {
        const d = Math.hypot(to[0] - l.at[0], to[2] - l.at[2]), busy = this.legs.some(o => o.air);
        if (d > (s.sit[0] > 0.1 || intent.sit || s.lie[0] > 0.1 ? 0.05 : 0.2) * leg && !busy) hurry();
      } else {
        l.clock = Math.min(1, l.clock + dt / (0.15 * Math.sqrt(leg / 0.22)));
        this.swing(l, l.clock, to, 0.16 * leg * (1 - 0.75 * clamp(s.sit[0] + s.lie[0], 0, 1)));
        if (l.clock >= 1) this.land(l);
      }
    });
    // ---- trunk: chest and hip each ride on their pair of legs
    const calm = wander(this.time * 0.8, this.seed), breath = Math.sin(this.pant * 2 * Math.PI), bark = this.act_?.name === 'bark' ? Math.exp(-(((this.act_.t - 0.13) / 0.06) ** 2)) + 0.35 * Math.exp(-(((this.act_.t - 0.3) / 0.07) ** 2)) : 0, ready = this.act_?.name === 'bark' ? Math.exp(-(((this.act_.t - 0.03) / 0.05) ** 2)) : 0;
    const bump = (t: number, at: number, w: number) => Math.exp(-(((t - at) / w) ** 2)), at = this.act_?.t ?? 0, does = this.act_?.name, hurt = does === 'hurt' ? bump(at, 0.09, 0.09) : 0;
    // A bite: back on the haunches, forward with an open mouth, shut, and two shakes.
    const wind = does === 'bite' ? bump(at, 0.09, 0.07) : 0, lunge = does === 'bite' ? ease(0.1, 0.2, at) * (1 - ease(0.4, 0.62, at)) : 0, gape = does === 'bite' ? ease(0.06, 0.15, at) * (1 - ease(0.19, 0.24, at)) : 0, worry = does === 'bite' ? Math.sin((at - 0.22) * 38) * ease(0.2, 0.26, at) * (1 - ease(0.42, 0.56, at)) : 0;
    const { sick } = this.manner, jerk = sick * Math.max(0, Math.sin(this.time * 2.3 + this.seed * 4.1) * Math.sin(this.time * 3.7 + this.seed)) ** 8 * Math.sin(this.time * 47);
    const growl = intent.mood === 'growl' ? 1 : 0, afraid = intent.mood === 'afraid' ? 1 : 0, happy = intent.mood === 'happy' ? 1 : 0, alert = intent.mood === 'alert' ? 1 : 0;
    spring(s.sit, intent.sit && this.manner.seat < 1 && !dead && this.speed < 0.25 ? 1 : 0, 1.5 * Math.sqrt(0.22 / leg), 0.95, dt);
    spring(s.lie, intent.lie && !dead && this.speed < 0.25 ? 1 : 0, 1.3 * Math.sqrt(0.22 / leg), 0.95, dt);
    const J = this.joints, amp = leg * (moving ? 1 : 0), up = leap ? this.leapUp(leap) : 0, crouch = leap ? 0.32 * leg * Math.exp(-(((leap - 0.02) / 0.07) ** 2)) + 0.3 * leg * Math.exp(-(((leap - 0.93) / 0.07) ** 2)) : 0;
    const low = 0.035 * leg * ease(0, 14, v) + 0.12 * leg * ease(12, 26, v) + 0.16 * leg * growl + 0.2 * leg * afraid;
    const hipTo = J.hip[1] - amp * (g.bob * h2 + g.rock * h1) - low * (growl ? 0.4 : 1) - crouch - s.sit[0] * J.hip[1] * (1 - this.manner.seat) - s.lie[0] * (J.hip[1] - 0.66 * leg), chestTo = J.chest[1] - amp * (g.bob * f2 + g.rock * f1) - low - crouch * 0.8 - s.sit[0] * 0.05 * leg - s.lie[0] * (J.chest[1] - 0.78 * leg) + 0.05 * leg * bark + 0.012 * leg * breath * (moving ? 0 : 1);
    const drop = leg * (0.1 * wind + 0.09 * hurt + (0.07 + 0.05 * clamp(this.speed, 0, 1)) * sick);
    if (!dead) {
      s.hipY[0] += (hipTo - drop - this.dip[0] - s.hipY[0]) * follow(30, dt);
      s.chestY[0] += (chestTo - drop - this.dip[1] - s.chestY[0]) * follow(30, dt);
    }
    // Hind feet forward and front feet back: the back is round; the other way round it stretches.
    const c0 = Math.cos(this.root.yaw), s0 = Math.sin(this.root.yaw), ahead = (l: Leg) => (l.at[0] - this.root.at[0]) * s0 + (l.at[2] - this.root.at[2]) * c0 - l.home[2];
    const [FL, FR, BL, BR] = this.legs, gather = clamp((ahead(BL) + ahead(BR) - ahead(FL) - ahead(FR)) / 4 / leg, -1.1, 1.1);
    spring(s.bend, (moving || leap ? g.bend * (leap ? 0.8 / g.bend : 1) : 0) * gather * 0.62 + 0.24 * s.sit[0] + 0.12 * afraid, 9, 0.8, dt);
    spring(s.side, clamp(this.turn * 0.085, -0.4, 0.4) + (moving ? 0.045 * Math.sin(2 * Math.PI * (this.phase - 0.1)) * (this.gait === 'walk' ? 1 : 0.3) : 0.02 * calm), 5, 0.9, dt);
    spring(s.roll, clamp(-this.turn * this.speed * 0.022, -0.26, 0.26) + (moving && this.gait !== 'gallop' ? 0.035 * Math.sin(2 * Math.PI * (this.phase + 0.2)) : 0) + this.shake(1) * 0.3, 7, 0.7, dt);
    spring(s.lean, clamp(-push * 0.012, -0.12, 0.16), 4, 0.6, dt);
    const long = J.chest[2] - J.hip[2], slope0 = Math.atan2(J.chest[1] - J.hip[1], long), rise = clamp((s.chestY[0] - s.hipY[0]) / Math.hypot(long, J.chest[1] - J.hip[1]), -0.95, 0.95);
    // Positive pitch puts the nose down.
    const pitch = -(Math.asin(rise) - slope0) + s.lean[0] + (leap ? -0.42 * ease(0.03, 0.2, leap) + 0.86 * ease(0.32, 0.8, leap) - 0.44 * ease(0.8, 0.97, leap) : 0);
    this.fallen = dead ? this.fallen + dt : 0;
    const over = dead ? this.fall(this.fallen) : 0, W = this.world, R = this.place, yaw = [0, 0, 0, 1], q = [0, 0, 0, 1];
    qaxis(yaw, 0, 1, 0, this.root.yaw);
    const trunk = (o: number[], y: number, p: number, r: number) => qmul(o, yaw, qeuler(q, y, p, r));
    const b = s.bend[0], sd = s.side[0], rl = s.roll[0] + over * 1.5;
    trunk(W.hip, -sd * 0.5, pitch - b * 0.55, rl);
    trunk(W.spine, 0, pitch - b * 0.1, rl);
    trunk(W.chest, sd * 0.55, pitch + b * 0.5 * (1 - 0.5 * s.sit[0]), rl * (dead ? 0.94 : 0.8));
    // The hip's place: the middle between hip and chest stays over the way. Sitting it slides forward under the back.
    const mid = (J.hip[2] + J.chest[2]) / 2, half = Math.cos(pitch - slope0) * long * 0.5, sway = moving ? 0.03 * leg * Math.sin(2 * Math.PI * (this.phase + 0.18)) * (this.gait === 'walk' ? 1 : 0.2) : 0.012 * leg * calm, hz = mix(mid - half, J.chest[2] - 2 * half, s.sit[0] * 0.9) + 0.05 * leg * (bark - ready * 0.7) + leg * (0.34 * lunge - 0.2 * wind - 0.22 * hurt);
    const wide = 0.55 * leg * over;
    R.root = [this.root.at[0], this.root.at[1], this.root.at[2]];
    const hipY = dead ? mix(s.hipY[0], this.lying(), ease(0, 1, Math.min(1, over * 1.05))) + this.bounce(this.fallen) : s.hipY[0] + up;
    R.hip = [R.root[0] + hz * s0 + (sway + wide) * c0, R.root[1] + hipY, R.root[2] + hz * c0 - (sway + wide) * s0];
    W.root = [...yaw];
    this.hang('spine'); this.hang('chest'); this.hang('neck');
    for (const i of [0, 1]) (this.dip[i] += (Math.min(this.need[i] * 1.6, 0.14 * leg) - this.dip[i]) * follow(this.need[i] * 1.6 > this.dip[i] ? 40 : 6, dt)), (this.need[i] = 0);
    // ---- legs
    for (const l of this.legs) dead ? this.limp(l, over) : this.stand(l);
    // ---- head: looks where it wants, the rest of the body hangs behind
    const look = intent.look, neck = R.neck;
    let ty = clamp(this.turn * 0.16, -0.5, 0.5), tp = -this.manner.proud + 0.04 * calm;
    if (look) {
      const d = sub(look, neck);
      ty = clamp(wrap(Math.atan2(d[0], d[2]) - this.root.yaw), -1.25, 1.25);
      tp = clamp(-Math.atan2(d[1] - 0.05, Math.hypot(d[0], d[2])), -0.75, 0.6);
    } else if (!moving && this.still > 0.5) ty += 0.42 * ease(0.25, 0.6, Math.abs(wander(this.time * 0.45, this.seed + 3))) * Math.sign(wander(this.time * 0.45, this.seed + 3));
    const nod = this.manner.nod * (moving ? (this.gait === 'gallop' ? 0.09 * f1 : this.gait === 'walk' ? 0.05 * Math.cos(4 * Math.PI * (this.phase + 0.1)) : 0.035 * f2) : 0);
    tp += nod + 0.2 * growl + 0.1 * afraid - 0.34 * bark + 0.12 * ready + 0.3 * hurt - 0.2 * lunge + 0.25 * wind + 0.34 * sick * (look ? 0.4 : 1) + 0.10 * ease(6, 20, v) + (look ? 0 : 0.0);
    ty += 0.3 * worry + 0.35 * jerk;
    spring(s.headYaw, ty, worry || jerk ? 7 : 2.6, 0.85, dt); spring(s.headPitch, tp, 4.6, 0.8, dt);
    spring(s.headRoll, (alert || (intent.sit && look) ? 0.22 * ease(0.1, 0.5, wander(this.time * 0.6, this.seed + 8)) : 0) + this.shake(2.4) * 0.6 + 0.35 * worry + sick * 0.14 * Math.sin(this.time * 0.9 + this.seed) + 0.3 * jerk - 0.3 * clamp(this.turn * 0.03, -0.1, 0.1), 5, 0.7, dt);
    if (dead) {
      const h = [0, 0, 0, 1], hold = [[...W.neck], [...W.head]], soft = follow(3 + 40 * over, dt);
      qeuler(h, 0.1 * over, 0.42 * over, 0.18 * over);
      qmul(W.neck, W.chest, qeuler(q, 0, 0.12 * over, 0.05 * over)); qmul(W.head, W.neck, h);
      // From where the head was, not from the pose in the file.
      qslerp(W.neck, hold[0], W.neck, soft); qslerp(W.head, hold[1], W.head, soft);
    } else {
      const y = s.headYaw[0], p = s.headPitch[0];
      trunk(W.head, y, p, s.headRoll[0] + rl * 0.2);
      trunk(W.neck, y * 0.5 + sd * 0.3, mix(p, pitch + b * 0.3, 0.55) - 0.06 + 0.24 * growl * (1 - sick) + 0.42 * sick, rl * 0.5 + s.headRoll[0] * 0.3);
    }
    this.hang('neck'); this.hang('head');
    // Eyes are quicker than the head: they are there first and come back to the middle as it follows.
    const n0 = Math.floor(this.time * 1.3 + this.seed * 3.7), glance = look || moving || dead ? 0 : 0.22 * Math.sin(n0 * 78.2) * (Math.sin(n0 * 12.9) > 0 ? 1 : 0);
    for (const [i, k] of [[0, ty - s.headYaw[0] + glance], [1, tp - s.headPitch[0]]] as const) this.gaze[i] += (clamp(dead ? 0 : k, -0.4, 0.4) - this.gaze[i]) * follow(28, dt);
    for (const n of ['eyeL', 'eyeR']) if (J[n]) qmul(W[n], W.head, qeuler(q, this.gaze[0], this.gaze[1], 0)), this.hang(n);
    this.muzzle(dt, Math.max(bark, gape * 1.15), growl, breath, v, over);
    this.behind(dt, happy, alert, growl, afraid, bark, over);
    if (dead) {
      let low = 0;
      for (const n of Object.keys(this.joints)) low = Math.max(low, this.ground(R[n][0], R[n][2]) + (n === 'head' ? 0.42 : 0.06) * leg * over - R[n][1]);
      this.lift += (low - this.lift) * follow(this.fallen < 0.02 ? 1e3 : 40, dt);
      for (const n of Object.keys(this.joints)) R[n][1] += Math.max(low, this.lift);
    } else this.lift = 0;
    for (const n of Object.keys(this.joints)) {
      const p = this.parents[n];
      if (p) qrel(this.local[n], W[p], W[n]);
    }
    this.brows(dt, happy, alert, growl, afraid, bark, dead);
  }
  /** Height of a leap over the ground, at its share t. */
  private leapUp(t: number) {
    const u = clamp((t - 0.1) / 0.76, 0, 1);
    return 4 * u * (1 - u) * 1.15 * this.leg;
  }
  private shake(turns: number) {
    const a = this.act_;
    if (a?.name !== 'shake') return 0;
    const u = a.t / a.long;
    return Math.sin(a.t * 34 - turns * 0.6) * ease(0, 0.2, u) * (1 - ease(0.7, 1, u));
  }
  private fall(t: number) {
    // Over like a tree, faster and faster.
    const u = clamp(t / 0.7, 0, 1);
    return u * u * (1.7 - 0.7 * u);
  }
  private bounce(t: number) {
    const u = (t - 0.7) / 0.22;
    return u > 0 && u < 1 ? 0.1 * this.leg * 4 * u * (1 - u) : 0;
  }
  /** Height of the hip when it lies on its side: half the width of the trunk. */
  private lying() {
    return Math.abs(this.joints.legL[0]) + 0.16 * this.leg;
  }
  private swing(l: Leg, p: number, to: number[], lift: number) {
    const w = p * p * (3 - 2 * p) * 0.55 + p * 0.45, up = Math.sin(Math.PI * Math.pow(p, l.front ? 0.85 : 0.75)) ** 1.3, base = mix(l.from[1], to[1], w), step = Math.max(0, to[1] - l.from[1]);
    l.at[0] = mix(l.from[0], to[0], w);
    l.at[2] = mix(l.from[2], to[2], w);
    l.at[1] = base + (lift + step * 0.4) * up;
    l.up = lift * up;
    // The paw hangs while it is carried and opens before it lands.
    l.toe = Math.sin(Math.PI * Math.min(1, p * 1.25)) * 0.95;
  }
  private land(l: Leg) {
    l.air = l.up = l.toe = l.w0 = 0;
    l.quick = false;
    l.at[1] = this.ground(l.at[0], l.at[2]);
  }
  /** A joint's place from its parent. */
  private hang(n: string) {
    const p = this.parents[n], o = [0, 0, 0];
    qrot(o, this.world[p], sub(this.joints[n], this.joints[p]));
    this.place[n] = add(this.place[p], o);
  }
  private stand(l: Leg) {
    const [a, b, c, d] = l.names, top = l.front ? 'chest' : 'hip', W = this.world, yaw = this.root.yaw, s = Math.sin(yaw), k = Math.cos(yaw), fwd = [s, 0, k], sit = this.s.sit[0], lie = this.s.lie[0];
    this.hang(a);
    const A = this.place[a], foot = l.at, glide = clamp(((foot[0] - A[0]) * s + (foot[2] - A[2]) * k) * 0.3, -0.15 * this.leg, 0.15 * this.leg) * (1 - sit) * (1 - lie);
    // The shoulder blade glides along the ribs, the hip comes with the pelvis.
    (A[0] += s * glide), (A[2] += k * glide);
    const behind = clamp(-((foot[0] - A[0]) * s + (foot[2] - A[2]) * k) / this.leg, -1, 1.2), under = [foot[0], foot[1] + l.rest[3][1], foot[2]];
    // Heel: comes up as the leg goes behind the body, hangs while the foot is carried; sitting or lying the hind foot lies flat.
    const heel = (l.front ? 0.5 : 0.42) * ease(0.15, 1.1, behind) * (l.air ? 0.6 : 1) + l.toe * (l.front ? 1.15 : 0.5) * (1 - sit) * (1 - lie) - (l.front ? 1.1 * lie : 1.02 * sit + 1.05 * lie);
    const rest = sub(l.rest[2], l.rest[3]), foot2 = [0, 0, 0, 1], t = [0, 0, 0];
    qeuler(foot2, yaw, heel, 0);
    qrot(t, foot2, rest);
    let to = add(under, t);
    const reach = l.l[0] + l.l[1], dist = len(sub(to, A));
    let spent = 0;
    if (dist > reach * 0.985) {
      // Out of reach: the last bone turns into the line of the leg, as far as it must.
      const d = sub(A, under), along = Math.atan2(d[0] * s + d[2] * k, d[1]) - Math.atan2(rest[2], rest[1]);
      let lo = 0, hi = 1;
      for (let i = 0; i < 9; i++) {
        const u = (lo + hi) / 2;
        qrot(t, qeuler(foot2, yaw, mix(heel, along, u), 0), rest);
        to = add(under, t);
        len(sub(to, A)) > reach * 0.985 ? (lo = u) : (hi = u);
      }
      spent = hi;
    }
    // Still too far: the body goes down to it.
    const far = l.air ? 0 : Math.max(0, len(sub(to, A)) - reach * 0.985), w = l.front ? 1 : 0;
    l.late = far > 0.004 || (spent > 0.7 && behind > 0.3); // lifted a moment before it would be dragged
    this.need[w] = Math.max(this.need[w], far);
    const line = sub(to, A), n = Math.min(len(line), reach * 0.996);
    unit(line);
    to = add(A, line, n);
    // The elbow points back, the knee forward and a little out: a quarter turn from the line of the leg, so that it never jumps to the other side.
    const f = line[0] * s + line[2] * k, u = line[1], way = l.front ? -1 : 1, side = Math.sign(l.rest[0][0]) * (l.front ? 0.1 : 0.12 + 0.55 * sit + 0.6 * lie), pole = [-u * s * way + k * side, f * way, -u * k * way - s * side], x = (l.l[0] ** 2 - l.l[1] ** 2 + n * n) / (2 * n), h = Math.sqrt(Math.max(0, l.l[0] ** 2 - x * x)), e = add(pole, line, -dot(pole, line));
    unit(e);
    const E = add(add(A, line, x), e, h);
    this.bone(a, l.rest[0], l.rest[1], A, E, W[top]);
    this.bone(b, l.rest[1], l.rest[2], E, to, W[a]);
    W[c] = foot2;
    const p = [0, 0, 0];
    qrot(p, foot2, sub(l.rest[3], l.rest[2]));
    this.place[b] = E; this.place[c] = to; this.place[d] = add(to, p);
    // The sole lies on the ground when it stands on it.
    qeuler((W[d] = [0, 0, 0, 1]), yaw, l.air ? l.toe * 1.25 : 0, 0);
  }
  /** Turn of a bone whose rest direction is `from`-`to`, as little as possible from the turn of what it hangs on. */
  private bone(n: string, r0: number[], r1: number[], a: number[], b: number[], base: number[]) {
    const now = [0, 0, 0], want = unit(sub(b, a)), t = [0, 0, 0, 1];
    qrot(now, base, unit(sub(r1, r0)));
    this.world[n] = [...qmul([0, 0, 0, 1], qbetween(t, now, want), base)];
  }
  /** A leg without strength: it hangs from the trunk, a little bent, and lies on the ground in the end. */
  /** What reaches under the ground once it lies lifts the whole body. */
  private limp(l: Leg, over: number) {
    const [a, b, c, d] = l.names, W = this.world, q = [0, 0, 0, 1], low = l.rest[0][0] > 0 ? -1 : 1, side = Math.sign(l.rest[0][0]), swing = 0.12 * Math.sin(this.fallen * 9 + l.home[2] * 20) * Math.exp(-this.fallen * 2.6);
    const fold = l.front ? [-0.42 - 0.14 * side, 0.62, 0.42] : [-0.28 + 0.12 * side, 0.5, -0.3];
    qmul((W[a] = [0, 0, 0, 1]), W[l.front ? 'chest' : 'hip'], qeuler(q, 0, (fold[0] + swing) * over, low * -side * 0.0 + (low > 0 ? -0.24 : -0.02) * over));
    qmul((W[b] = [0, 0, 0, 1]), W[a], qeuler(q, 0, (l.front ? -0.5 * fold[1] : fold[1]) * over, 0));
    qmul((W[c] = [0, 0, 0, 1]), W[b], qeuler(q, 0, fold[2] * over, 0));
    qmul((W[d] = [0, 0, 0, 1]), W[c], qeuler(q, 0, 0.4 * over, 0));
    for (const n of [a, b, c, d]) this.hang(n);
    l.at = [...this.place[d]]; l.air = 0;
  }
  private muzzle(dt: number, bark: number, growl: number, breath: number, v: number, over: number) {
    const { s, intent, world: W } = this, q = [0, 0, 0, 1];
    this.calm = this.manner.sick ? 0 : v > 9 || intent.tongue ? 5 : Math.max(0, this.calm - dt);
    const out = this.calm > 0 && !growl && !bark && !intent.dead ? 1 : 0;
    this.pant += dt * mix(0.45, 3.1, s.out[0]);
    spring(s.out, out, 1.2, 1, dt);
    spring(s.tongue, out || over > 0.6 ? 1 : 0, 2.6, 0.8, dt);
    const pant = clamp(s.out[0], 0, 1), open = 0.02 * (1 - pant) + pant * (0.22 + 0.045 * breath) + 0.52 * clamp(bark, 0, 1) + growl * (1 - 0.7 * this.manner.sick) * (0.13 + 0.02 * Math.sin(this.time * 41)) + 0.1 * over + 0.1 * this.manner.sick * (bark > 0.05 ? 0 : 1);
    spring(s.jaw, open, 13, 0.8, dt);
    qmul(W.jaw, W.head, qeuler(q, 0, Math.max(0, s.jaw[0]), 0));
    this.hang('jaw');
    if (!this.joints.tongue1) return;
    const lap = clamp(s.tongue[0], 0, 1.1), wag = pant * breath;
    this.push = lap * 0.88 * (this.joints.tongue2[2] - this.joints.tongue1[2]);
    qmul(W.tongue1, W.jaw, qeuler(q, 0.05 * Math.sin(this.time * 2.1) * lap, (-0.03 + 0.03 * wag) * lap, 0));
    // Past the lip it hangs down by its weight, however high the head: the bend makes up for the way the jaw points.
    const way = [0, 0, 0];
    qrot(way, W.tongue1, [0, 0, 1]);
    const fold = clamp(1.2 + Math.asin(clamp(way[1], -1, 1)), 0.45, 1.8);
    qmul(W.tongue2, W.tongue1, qeuler(q, 0.12 * Math.sin(this.time * 1.7 + 1) * lap, (fold + 0.12 * wag) * lap, 0.1 * Math.sin(this.time * 1.3) * lap));
    this.hang('tongue1'); this.hang('tongue2');
  }
  /** How far the tongue is out, metres: the drawing pushes its first joint forward. */
  push = 0;
  /** Ears, tail, bags, bell: all that trails behind. */
  private behind(dt: number, happy: number, alert: number, growl: number, afraid: number, bark: number, over: number) {
    const { s, world: W, place: R, joints: J, manner: M } = this, q = [0, 0, 0, 1], inv = (o: number[], by: number[]) => { const r = [0, 0, 0]; qrot(r, [-by[0], -by[1], -by[2], by[3]], o); return r; };
    const felt = (at: number[], was: number[] | null, speed: number[]) => {
      const now = was ? sub(at, was).map(x => x / dt) : [0, 0, 0], a = was ? sub(now, speed).map(x => clamp(x / dt, -90, 90)) : [0, 0, 0];
      for (let i = 0; i < 3; i++) speed[i] += (now[i] - speed[i]) * 0.6;
      return a;
    };
    const tip = add(R.head, [0, 0.8 * this.leg, 0]), a = inv(felt(tip, this.headWas, this.headSpeed), W.head);
    this.headWas = tip;
    const drag = ease(8, 24, this.speed / this.leg), back = 0.62 * afraid + 0.42 * growl + 0.5 * drag + 0.3 * over + 0.8 * M.sick + 0.5 * (this.act_?.name === 'hurt' || this.act_?.name === 'bite' ? 1 : 0) + (happy ? 0.16 : 0) - 0.12 * alert;
    this.ears.forEach((e, i) => {
      const side = i ? -1 : 1, n = 'ear1' + 'LR'[i], m = 'ear2' + 'LR'[i];
      if (!J[n]) return;
      const way = J[m] && J[m][1] < J[n][1] ? -0.7 : 1; // an ear that hangs swings the other way round: its tip is below
      const twitch = Math.max(0, Math.sin(this.time * 1.7 + i * 2.6 + this.seed)) ** 60 * 0.5 * (1 - over);
      spring(e.fold, clamp(-back * way - a[2] * 0.009 * M.ears - a[1] * 0.006 * M.ears - twitch, -1.1, 0.7), 5.5, 0.32, dt);
      spring(e.side, clamp(side * (0.22 * afraid + 0.1 * back) - a[0] * 0.01 * M.ears, -0.6, 0.6), 5.5, 0.35, dt);
      qmul(W[n], W.head, qeuler(q, -0.35 * side * back * way, e.fold[0] * 0.65, -e.side[0] * 0.8));
      qmul(W[m], W[n], qeuler(q, 0, e.fold[0] * 0.55 * M.ears, -e.side[0] * 0.5));
      this.hang(n); this.hang(m);
    });
    // A trunk hangs from the head and trails its swings; it goes up for a call.
    let hold = W.head;
    this.trunk.forEach((t, i) => {
      const n = 'trunk' + (i + 1);
      if (!J[n]) return;
      const idle = 0.09 * i * Math.sin(this.time * 0.9 - i * 0.7 + this.seed) * (1 - over);
      spring(t.up, [0.5, 0.5, 0.45, 0.3][i] * clamp(bark, 0, 1) + 0.12 * growl + idle * 0.6 - clamp(a[2] * 0.012, -0.12, 0.12) - 0.25 * over * i, 2.4 - 0.3 * i, 0.55, dt);
      spring(t.side, idle - clamp(a[0] * 0.02 + this.turn * 0.08, -0.25, 0.25) + this.shake(-2 - i) * 0.4 + 0.12 * M.sick * Math.sin(this.time * 2.3 + i), 2.2 - 0.3 * i, 0.4, dt);
      this.hang(n);
      qmul(W[n], hold, qeuler(q, t.side[0] * 0.3, t.up[0], t.side[0]));
      hold = W[n];
    });
    // Tail: the root says the mood, the rest follows a moment later.
    const joy = happy + 0.35 * alert + (s.tongue[0] > 0.5 ? 0.45 : 0) + 0.25 * (this.act_?.name === 'bark' ? 1 : 0), wag = (1 - over) * M.tail.wag * clamp(0.16 + joy, 0, 1.15) * (1 - 0.9 * growl) * (1 - afraid) * (1 - M.sick) * Math.sin(this.time * 2 * Math.PI * M.tail.hz * mix(0.55, 1, clamp(joy, 0, 1)));
    let last = W.hip;
    this.tail.forEach((t, i) => {
      const n = 'tail' + (i + 1);
      if (!J[n]) return;
      spring(t.up, (i ? 0 : M.tail.up) + 0.18 * alert - (0.85 * afraid + 0.45 * M.sick) * (i ? 0.5 : 1) - 0.1 * growl - 0.12 * drag * (i ? -1 : 1) + 0.05 * bark - over * 0.5, 4.5 - i, 0.5, dt);
      spring(t.side, wag * [1, 0.7, 0.5][i] + this.shake(-1 - i) * 0.4 - clamp(this.turn * 0.05, -0.3, 0.3), 9 - 2 * i, 0.6, dt);
      this.hang(n);
      // A tail lies on the ground, it does not go into it.
      const end = J['tail' + (i + 2)] ? sub(J['tail' + (i + 2)], J[n]) : sub(J[n], J['tail' + i]), tip = [0, 0, 0], floor = (up: number) => (qmul(W[n], last, qeuler(q, t.side[0], up, t.side[0] * 0.35)), qrot(tip, W[n], end), R[n][1] + tip[1] - this.ground(R[n][0], R[n][2]) - 0.08 * this.leg);
      if (floor(t.up[0]) < 0 && !over) {
        let lo = 0, hi = 1.8;
        for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; floor(t.up[0] + m) < 0 ? (lo = m) : (hi = m); }
        floor(t.up[0] + hi);
      }
      last = W[n];
    });
    if (J.backpackSocket) {
      const at = R.chest.slice(), p = inv(felt(at, this.packWas, this.packSpeed), W.spine);
      this.packWas = at;
      spring(s.pack, clamp(p[1] * 0.0022, -0.06, 0.06), 7, 0.35, dt);
      spring(s.packSide, clamp(-p[0] * 0.006, -0.14, 0.14) + this.shake(0) * 0.12, 5, 0.35, dt);
      qmul(W.backpackSocket, W.spine, qeuler(q, 0, s.pack[0], s.packSide[0]));
      this.hang('backpackSocket');
    }
    if (J.bell) {
      spring(s.bell, clamp(-a[2] * 0.03, -0.9, 0.9) - s.bend[0] * 0.2, 3.4, 0.16, dt); spring(s.bellSide, clamp(a[0] * 0.03, -0.8, 0.8) + this.shake(1) * 0.7, 3.1, 0.16, dt);
      const y = [0, 0, 0, 1];
      qeuler(y, this.root.yaw, Math.min(0, s.bell[0]), s.bellSide[0] + over * 1.3);
      W.bell = y;
      this.hang('bell');
    }
  }
  private brows(dt: number, happy: number, alert: number, growl: number, afraid: number, bark: number, dead: number) {
    const f = this.face, to = (n: string, v: number, r = 12) => (f[n] += (clamp(v, -1, 1) - f[n]) * follow(r, dt)), t = this.time + this.seed * 1.7, period = 3.1, u = t - Math.floor(t / period) * period, n = Math.floor(t / period), at = 0.6 + 1.6 * Math.abs(Math.sin(n * 12.9)), blink = Math.max(0, 1 - Math.abs(u - at) / 0.075), joy = Math.max(happy, 0.8 * clamp(this.s.tongue[0], 0, 1));
    const w = dead ? 0.72 : growl ? 0 : Math.max(blink, 0.12 * joy, 0.1 * this.s.lie[0]);
    for (const k of 'LR') (f['blink' + k] = Math.max(w, 0)), (f['blinkMid' + k] = 4 * w * (1 - w));
    // An infected one snarls all the time: corners of the mouth down, lips off the teeth, brows on the eyes.
    const { sick } = this.manner;
    to('smile', dead ? 0 : mix(clamp(0.25 + 0.75 * joy - growl - afraid, 0, 1), -0.9, sick)); to('browUp', (alert * 0.8 + afraid + 0.25 * (this.intent.look ? 1 : 0) - growl) * (1 - sick)); to('browDown', 0.95 * sick + growl + 0.4 * clamp(bark, 0, 1), 18);
    to('bare', (0.8 + 0.12 * Math.sin(this.time * 1.7 + this.seed)) * sick + growl * (0.85 + 0.15 * Math.sin(this.time * 37)) + 0.25 * clamp(bark, 0, 1), 18); to('wide', (afraid + 0.35 * alert) * (1 - sick));
  }
  /** Feet that slide, sink or are out of reach, for the checks: metres. */
  feet() {
    return this.legs.map(l => ({ name: l.name, down: !l.air, at: [...l.at], drawn: [...this.place[l.names[3]]], gap: len(sub(this.place[l.names[3]], [l.at[0], l.at[1] + l.rest[3][1], l.at[2]])) }));
  }
}
