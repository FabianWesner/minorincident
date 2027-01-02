// Feet first: where each foot stands, when it leaves and where it lands follow from the speed and the length of the legs; the
// hip rides over them, the trunk answers the legs, the head stays with what it looks at. There is no walk clip and no run clip:
// speed changes the share of a step during which a foot stands, and running is what happens when that falls below a half.
import { clamp, ease, follow, mix, qbetween, qeuler, qmul, qrot, spring, wander, wrap, type Vec } from './math';
import { carryBody, neutral, responses, type Bearing } from './bearing';
import { A, L, mixPose, P, type Pose } from './pose';
import type { Sheet } from './characters';
import type { HabitName } from './habit';
import type { Solved } from './pose';
import type { Skeleton } from './skeleton';
import { Habit } from './habit';
import type { World } from './world';

/** What the game or a player wants of a figure. All of it may change at any tick. */
export type Intent = {
  /** Place and front of the figure in the game, and its speed. The body follows, never the other way round. */
  x: number; z: number; vx: number; vz: number; yaw: number;
  /** What it looks at, or nothing. */
  look?: number[];
  bearing?: Bearing;
  /** Slower beat and a dragging foot on a walk. */
  slow?: number;
  cadence?: number;
  /** Tension interrupts idle habits. For the infected it also brings the hands up. */
  tension?: number;
  /** 0 to 1 each. */
  tired: number; scared: number; drunk: number; hurtL: number; hurtR: number;
  /** Off balance after a blow, 0 to 1: wide quick steps, arms out. */
  stagger: number;
  /** Largest height it may step up. */
  reach?: number;
};
export const calm = (x = 0, z = 0, yaw = 0): Intent => ({ x, z, vx: 0, vz: 0, yaw, tired: 0, scared: 0, drunk: 0, hurtL: 0, hurtR: 0, stagger: 0 });
export type Foot = {
  swing: boolean;
  /** Where the flat foot stands: below the ankle, on the ground; its turn and the slope under it. */
  x: number; y: number; z: number; yaw: number; slope: number[];
  /** Heel up (+) or toes up (-). */
  pitch: number;
  /** Ankle and turn as they are now. */
  ankle: number[]; turn: number[]; toe: number;
  /** Swing: way done, seconds it takes when no clock drives it, where it started, where it goes. */
  u: number; time: number; from: number[]; fromYaw: number; fromPitch: number; to: number[]; toYaw: number; high: number;
  /** Ankle in the last two ticks, and what is left of a way given up in mid-air. */
  was: number[]; rest: number[]; anew: boolean; /** Moved outwards to pass the other foot, m. */ aside: number;
  /** How this step differs from the last, -1 to 1; counts when it staggers or is drunk. */
  stray: number[];
  /** How far hip and foot are turned against each other, and how far this step turns it: counted on past half a turn, or a foot flips round. */
  twist: number; way: number;
  /** How far it may still pivot in this tick. */
  may: number;
  /** Moved ahead along the foot so that it stands on a step and not in the next one. */
  fit: number; hold: number;
  /** Way done in the last tick, 0 to 1. */
  pace: number;
  /** Where the sole rolls off: the ball, or the edge of the step it stands on. */
  front: number;
  /** Heel up (+) or down (-) as it lands. */
  land: number;
  /** The leg is at its end: this foot has to leave now, or it would be dragged. */
  late: boolean;
  /** Length of a standing leg a tick ago, while the body drops. */
  long: number;
  /** In the air, and the leg does not reach the ground yet. */
  far: boolean;
  /** For how long it has waited at the end of its flight for the leg to get there, s. */
  held: number;
  /** How far the drawn foot is behind this one, share of the hip height. */
  wait: number;
  /** Pitch a tick ago. */
  had: number;
  /** Lowest the ankle may be in the air. */
  floor: number;
};
const newFoot = (): Foot => ({ swing: false, x: 0, y: 0, z: 0, yaw: 0, slope: [0, 0, 0, 1], pitch: 0, ankle: [0, 0, 0], turn: [0, 0, 0, 1], toe: 0, u: 0, time: 0.3, from: [0, 0, 0], fromYaw: 0, fromPitch: 0, to: [0, 0, 0], toYaw: 0, high: 0, was: [0, 0, 0, 0, 0, 0], rest: [0, 0, 0], anew: false, aside: 0, stray: [0, 0], twist: 0, way: 0, may: 0.3, fit: 0, hold: 0, pace: 0.1, front: 1, land: 0, late: false, long: 9, far: false, held: 0, wait: 0, had: 0, floor: -1e9 });
const v = [0, 0, 0], q = [0, 0, 0, 1], up = [0, 1, 0];
/** After sitting up, step the travelling shoe back under the hip. The other
 * foot bears the weight. A prone rise already swings a foot through. */
export function finishRise(plan: Pose, live: Pose, k: number, prone: boolean) {
  const t = ease(0.75, 1, k);
  let shoe = 0, travel = 0;
  if (!prone) for (const leg of P.leg) {
    const i = leg + L.ankle;
    const distance = Math.hypot(plan[i] - live[i], plan[i + 2] - live[i + 2]);
    if (distance > travel) {
      shoe = i;
      travel = distance;
    }
  }
  mixPose(plan, plan, live, t);
  if (travel) plan[shoe + 1] += Math.min(0.075, travel * 0.35) * Math.sin(Math.PI * t);
}
export class Gait {
  /** Personal things while waiting. */
  readonly habit = new Habit();
  private nextHabit = 1.5;
  private readonly habits: HabitName[];
  /** No habit by itself: somebody else decides, for scenes and pictures. */
  quietly = false;
  /** Something else bears it: the feet stay where they are, and no weight goes from one to the other. */
  seated = false;
  /** Going to a mark, for instance backing up to a seat. */
  settling = false;
  private lastHabit = '';
  /** The body as solved a tick ago: a hand on a strap needs to know where the strap is. */
  last?: Solved;
  /** 1: relaxed, weight on one leg and the other foot set free; 0: ready, both feet work. */
  private calm = 1;
  private readonly fore2 = [[0, 0], [0, 0]];
  readonly feet = [newFoot(), newFoot()];
  /** The leg that is not there any more: it hops on the other one. */
  gone?: number;
  /** Hopping: height of the hip over its walking height, share of the leg. */
  private hop = 0;
  /** Clock of the steps: the left foot lands at 0, the right one at a half. */
  phase = 0;
  /** A foot that lifts early jumps ahead in the beat; hip, trunk and arms follow within a few steps' time, by this share of a cycle behind. */
  private behind = 0;
  moving = false;
  speed = 0;
  /** 0 walk, 1 run. */
  run = 0;
  /** Length of a whole step cycle in seconds, and the share a foot stands. */
  cycle = 1;
  stand = 0.62;
  readonly leg: number;
  private t = 0;
  readonly ground = [0, 0];
  private readonly lean = [0, 0];
  private readonly side = [0, 0];
  private slowX = 0;
  private slowZ = 0;
  private readonly shift = [0, 0];
  private shiftTo = 1;
  private nextShift = 2;
  private gaze = [0, 0];
  /** In a blow or aiming: nobody looks around then. */
  /** Both feet off the ground, share of the leg: a jump that belongs to an action. */
  leap = 0;
  minded = false;
  private nod = [0, 0];
  private glance = [0, 0];
  /** 1: a bat in the right hand. */
  carry = 0;
  /** A neighbour beside the handle or ahead of its end. */
  tuck = 0;
  /** How the right arm carries what it has, instead of the sheet's own way. */
  arm?: number[];
  private carried = 0;
  private rub = 0;
  private rubs = false;
  private nextRub = 1;
  private nextGlance = 1;
  private readonly pelvisYaw = [0, 0];
  /** The delayed swing against the opposite leg, fading to rest. */
  get rightSwing() { return this.armSwing[1][0] * this.go; }
  /** Which way the hips face now; on the spot they follow the intent step by step. */
  get heading() { return this.pelvisYaw[0]; }
  private jerk = [0, 0];
  /** Out of breath, 0 to 1. */
  winded = 0;
  private nextJerk = 1;
  /** Arms that hang out past a belly swing shorter in a walk: wide and swung high they would come up to the shoulder. */
  private readonly short: number;
  private readonly armSwing = [[0, 0], [0, 0]];
  private readonly dip = [0, 0];
  still = 0;
  private hipYaw = 0;
  private go = 0;
  /** Goes slowly, or only puts its feet right: 0 to 1. */
  private strolls = 0;
  private seedStep = 0;
  private back = false;
  private acts = false;
  private breadth = 1;
  private readonly bearing = neutral();
  /** Off balance: where the trunk hangs against the feet (x, z in the world) and how fast. */
  readonly sway = [0, 0, 0, 0];
  /** What an action adds to the hip: shift (left, up, ahead, shares of the leg), yaw, pitch, roll. */
  readonly more = new Float64Array(6);
  /** Feet of an action: left ahead, right ahead, wider. */
  readonly guard = [0, 0, 1];
  constructor(readonly s: Skeleton, readonly c: Sheet, readonly world: World, readonly seed: number) {
    this.leg = s.thigh + s.shin + s.ankle;
    // Hands on the hips are behind a big belly: whoever has one lays them on it.
    this.short = 1 - Math.min(0.45, (1.6 * s.girth) / s.upper);
    this.habits = s.girth > 0.03 ? c.habits.map(n => (n === 'akimbo' ? 'belly' : n)) : c.habits;
  }
  private random() {
    const n = Math.sin(++this.seedStep * 12.9898 + this.seed * 78.233) * 43758.5453;
    return n - Math.floor(n);
  }
  /** It crouches with its arms over its head, for as long as this is set and nothing else is going on. */
  hiding = false;
  /** Height of the ground it stands on, or stood on last: where a foot is only planned to go does not count. */
  support = 0;
  /** The ground a foot can choose: nothing higher than a knee above that, so never the top of a wall. */
  /** Seconds left in which it may step up nearly as high as its leg is long. */
  private scramble = 0;
  private top(x: number, z: number) {
    return this.world.top(x, z, this.support + (this.scramble ? Math.max(this.high, 0.95 * this.leg) : this.high));
  }
  private high = 1e9;
  /** Beside a kerb nobody stands half on it: how far the whole of it stands aside, and how far that has come. */
  private readonly beside = [0, 0, 0, 0];
  /** Stays where it is told, kerb or not: the player, whose eyes the picture is seen through, and whoever strikes. */
  exact = false;
  private stood?: number[];
  /** Whether a sole lies level there. */
  private even(x: number, z: number, yaw: number) {
    const { rear, ball, tip } = this.s, sn = Math.sin(yaw), cs = Math.cos(yaw);
    let low = Infinity, high = -Infinity;
    for (const d of [-rear, 0, ball * 0.5, ball, tip]) { const y = this.world.land(x + sn * d, z + cs * d); low = Math.min(low, y); high = Math.max(high, y); }
    return high - low < 0.035;
  }
  /** The place it stands at: its own, or the nearest one where both soles lie level. Steps and stairs (boxes) have their footholds (`fitting`). */
  private standing(i: Intent, dt: number): Intent {
    const { beside: b, world, s } = this;
    if (world.flat || world.boxes.length) return i;
    if (this.exact || this.moving || this.gone !== undefined || Math.hypot(i.vx, i.vz) > 0.16) {
      b[0] = b[1] = 0;
      this.stood = undefined;
    } else if (!this.stood || Math.hypot(i.x - this.stood[0], i.z - this.stood[1]) + 0.3 * Math.abs(wrap(i.yaw - this.stood[2])) > 0.02) {
      this.stood = [i.x, i.z, i.yaw];
      const { stance, free, toeOut, lounge } = this.c, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw);
      // Whichever leg carries and whichever only rests: every way the feet may stand there.
      const level = (x: number, z: number) => [-1, 1].every(a => [0, lounge].every(e => {
        const w = s.hipSide * stance * (1 + free[1] * e) * a, fore = free[0] * e * this.leg - s.mid;
        return this.even(i.x + x + cs * w + sn * fore, i.z + z - sn * w + cs * fore, i.yaw + a * (toeOut + free[2] * e));
      }));
      // Where it stands already it stays.
      if (!level(b[0], b[1])) {
        let best: number[] = [0, 0];
        // On short legs a shoe may be longer than half of one: as far as that it has to look.
        const far = Math.max(0.5 * this.leg, s.rear + s.tip);
        search: for (let d = level(0, 0) ? far : 0.02; d < far; d += 0.02)
          for (let k = 0; k < 12; k++) { const a = i.yaw + (k * Math.PI) / 6, x = Math.sin(a) * d, z = Math.cos(a) * d; if (level(x, z)) { best = [x, z]; break search; } }
        b[0] = best[0]; b[1] = best[1];
      }
    }
    const k = dt ? follow(5, dt) : 1;
    b[2] += (b[0] - b[2]) * k; b[3] += (b[1] - b[3]) * k;
    return Math.abs(b[2]) + Math.abs(b[3]) < 1e-4 ? i : { ...i, x: i.x + b[2], z: i.z + b[3] };
  }
  /** Both feet on the ground at once, below the figure. */
  place(i: Intent) {
    this.high = 1e9;
    this.pelvisYaw[0] = i.yaw; this.pelvisYaw[1] = 0;
    this.stood = undefined;
    i = this.standing(i, 0);
    for (const side of [0, 1]) {
      const f = this.feet[side];
      this.home(side, i, f.to);
      f.swing = false; f.pitch = 0; f.toYaw = i.yaw + this.toe(side);
      this.plant(f);
      this.pose(f);
    }
    this.high = 0.7 * this.leg;
    this.support = Math.max(this.feet[0].y, this.feet[1].y);
    this.ground[0] = (this.feet[0].y + this.feet[1].y) / 2; this.ground[1] = 0;
    this.moving = false;
    this.slowX = i.vx; this.slowZ = i.vz;
  }
  /** Share of the free leg in foot `side`: 0 carries, 1 only rests on the ground. */
  private eased(side: number) {
    return (this.shiftTo > 0) === !side ? 0 : this.calm * this.c.lounge;
  }
  /** How far a foot points out. */
  private toe(side: number) {
    return (side ? -1 : 1) * (this.c.toeOut + this.c.free[2] * this.eased(side));
  }
  /** Where a foot may turn to in one step: legs do not twist further. */
  private turnTo(side: number, yaw: number) {
    const o = this.feet[1 - side], own = o.yaw - this.toe(1 - side);
    return own + clamp(wrap(yaw - own), -1.05, 1.05) + this.toe(side);
  }
  private catchFoot?: { side: number; x: number; z: number; left: number };
  /** A blow sends the foot on that side out for one step. The walk takes
   * over immediately if the player is moving. */
  catchStep(vx: number, vz: number) {
    const speed = Math.hypot(vx, vz);
    if (speed < 0.1 || this.gone !== undefined || this.moving) return;
    const a = this.pelvisYaw[0], side = vx * Math.cos(a) - vz * Math.sin(a) < 0 ? 1 : 0;
    const scale = this.leg * clamp(0.17 + speed * 0.12, 0.2, 0.36) / speed;
    this.catchFoot = { side, x: vx * scale, z: vz * scale, left: 0.33 };
  }
  private home(side: number, i: Intent, out: number[]) {
    const e = this.eased(side), w = this.s.hipSide * this.c.stance * this.breadth * this.guard[2] * (1 + 0.35 * i.stagger + 0.25 * i.drunk) * (1 + this.c.free[1] * (e - 0.35 * (this.calm - e))) * (side ? -1 : 1), a = this.pelvisYaw[0], fore = this.c.free[0] * e + this.guard[side], mid = this.s.mid * 0.9;
    if (this.gone !== undefined) { const x = 0.35 * this.s.hipSide * (side ? -1 : 1); out[0] = i.x + Math.cos(a) * x; out[2] = i.z - Math.sin(a) * x; out[1] = this.top(out[0], out[2]); return out; }
    out[0] = i.x + Math.cos(a) * w + Math.sin(a) * (fore * this.leg - mid); out[2] = i.z - Math.sin(a) * w + Math.cos(a) * (fore * this.leg - mid);
    if (this.catchFoot?.side === side) { out[0] += this.catchFoot.x; out[2] += this.catchFoot.z; }
    out[1] = this.top(out[0], out[2]);
    return out;
  }
  private plant(f: Foot) {
    if (!f.swing) f.fit = this.fitting(f);
    else f.toYaw = f.yaw + clamp(wrap(f.toYaw - f.yaw), -0.25, 0.25);
    f.late = false;
    f.x = f.to[0] + Math.sin(f.toYaw) * f.fit; f.z = f.to[2] + Math.cos(f.toYaw) * f.fit; f.yaw = f.toYaw;
    this.level(f, f.x, f.z, f.yaw);
    f.swing = false; f.twist = wrap(this.pelvisYaw[0] - f.yaw); f.fit = 0;
  }
  /** How far the left side of the hip is ahead in the stride, -1 to 1. */
  private swings = 0;
  /** 1: the legs work forward, -1: backward. */
  private way = 1;
  /** How far the hip turned in the last step, rad. */
  private hipTurn = 0;
  /** Take over feet that something else has put on the ground. */
  adopt(at: number[][], yaw: number) {
    for (const a of [0, 1]) this.feet[a].y = at[a][1] - this.s.ankle;
    this.support = Math.max(this.feet[0].y, this.feet[1].y);
    this.pelvisYaw[0] = yaw; this.pelvisYaw[1] = 0;
    for (const a of [0, 1]) {
      const f = this.feet[a];
      f.to[0] = at[a][0]; f.to[2] = at[a][2]; f.toYaw = yaw + this.toe(a); f.pitch = 0; f.high = 0;
      this.plant(f);
      this.pose(f);
    }
    this.ground[0] = (this.feet[0].y + this.feet[1].y) / 2; this.ground[1] = 0;
    this.moving = false; this.go = 0; this.run = 0; this.slowX = this.slowZ = 0;
    for (const x of [this.lean, this.side, this.dip, this.jerk]) x[0] = x[1] = 0;
    this.catchFoot = undefined;
    this.sway.fill(0);
  }
  /** Foothold: how far the foot moves along itself so that nothing cuts into a step. Best stands the whole sole, else the ball with the heel free, else heel and middle with the toes over the edge. */
  private fitting(f: Foot): number {
    if (!this.world.boxes.length) return 0;
    const { ball } = this.s, rear = this.s.rear + 0.015, tip = this.s.tip + 0.02, sn = Math.sin(f.toYaw), cs = Math.cos(f.toYaw), flat = 0.025, at = (d: number) => this.top(f.to[0] + sn * d, f.to[2] + cs * d);
    // A riser counts even where the tread above it is out of reach.
    const wall = (d: number, y: number) => this.world.top(f.to[0] + sn * d, f.to[2] + cs * d, y + 1.5 * this.leg) > y + flat;
    const cost = (d: number) => {
      const b = at(d + ball), m = at(d + ball * 0.4), h = at(d - rear * 0.8), y = Math.max(b, m, h, at(d - rear), at(d + tip), at(d + (tip + ball) / 2), at(d));
      const on = (z: number) => y - z < flat;
      if (wall(d + tip, y) || wall(d + ball, y) || wall(d + ball * 0.4, y) || wall(d - rear, y)) return 2;
      // Not two steps down at once: the leg behind would have to let the body fall.
      let deep = f.swing ? 2.5 * Math.max(0, (this.support - y) / this.leg - 0.27) : 0;
      if (deep > 0.1 && this.moving) {
        // Off a ledge with nothing in between it goes down anyway: a foot kept back would leave it kneeling on air.
        for (let k = 0.08; k < 1; k += 0.08) {
          const z = at(d - k * this.leg);
          if (z < y + 0.04) continue;
          if (z > this.support - 0.04) deep = 0.1;
          break;
        }
      }
      return deep + (on(b) && on(h) && on(m) ? 0 : on(b) && on(m) ? 0.1 : on(h) && on(m) ? 0.16 : on(b) ? 0.3 : 1);
    };
    let best = cost(0) * this.leg, way = 0;
    if (best === 0) return 0;
    for (let d = 0.02; d < Math.max(tip + rear, 0.6 * this.leg); d += 0.02)
      for (const x of [-d, d]) {
        // Once chosen it is not given up for a hair.
        const c = cost(x) * this.leg + d * 0.55 + 0.15 * Math.abs(x - f.fit);
        if (c < best) { best = c; way = x; }
      }
    // Everything near ends in a riser too high for a normal step: these legs have to scramble up two at once.
    if (best >= 1.9 * this.leg && !this.scramble) {
      this.scramble = 0.5;
      return this.fitting(f);
    }
    return way;
  }
  /** Height and slope below a foot, and where it rolls off: across an edge it stands level on the higher side. */
  private level(f: Foot, x: number, z: number, yaw: number) {
    const { ball, heel, rear, tip } = this.s, sx = Math.sin(yaw), cz = Math.cos(yaw), at = (d: number) => this.top(x + sx * d, z + cz * d), a = at(ball), b = at(-heel), c = at(0);
    f.front = ball;
    const high = this.world.boxes.length ? Math.max(a, b, c, at(-rear), at(ball * 0.5), at((ball + tip) / 2), at(tip * 0.98)) : Math.max(a, b, c);
    if (high - Math.min(a, b, c) > 0.35 * (ball + heel) || high - Math.max(a, b, c) > 0.03) {
      f.y = high;
      f.slope[0] = f.slope[1] = f.slope[2] = 0; f.slope[3] = 1;
      if (high - a > 0.03) {
        // The ball is over the edge: the foot tips over it.
        let d = ball;
        while (d > -heel * 0.5 && high - at(d) > 0.03) d -= 0.01;
        if (d > -heel * 0.5) f.front = d;
      }
      return;
    }
    f.y = Math.max(c, (a * heel + b * ball) / (ball + heel));
    const w = this.s.hipSide * 0.6, r = this.top(x + cz * w, z - sx * w), l = this.top(x - cz * w, z + sx * w), side = Math.abs(r - l) < w ? (r - l) / (2 * w) : 0, along = (a - b) / (ball + heel);
    // Normal of the plane through these points.
    v[0] = -along * sx - side * cz; v[1] = 1; v[2] = -along * cz + side * sx;
    const n = Math.hypot(v[0], v[1], v[2]);
    v[0] /= n; v[1] /= n; v[2] /= n;
    qbetween(f.slope, up, v);
  }
  /** Ankle and turn of a standing foot: it rolls over the heel's edge and over the ball, never through the ground. */
  private pose(f: Foot) {
    const { s } = this, h = s.ankle, pitch = f.pitch, turn = f.swing ? 0 : (f.twist += wrap(this.pelvisYaw[0] - f.yaw - f.twist)), most = 1.35;
    if (Math.abs(turn) > most) {
      // The hip has turned further than a leg can: the foot pivots on its ball.
      const by = clamp(turn - Math.sign(turn) * most, -f.may, f.may);
      f.may -= Math.abs(by); f.twist -= by;
      f.x += s.ball * (Math.sin(f.yaw) - Math.sin(f.yaw + by)); f.z += s.ball * (Math.cos(f.yaw) - Math.cos(f.yaw + by));
      f.yaw += by;
    }
    qmul(f.turn, f.slope, qeuler(q, f.yaw, pitch, 0));
    // The point that stays: the toe joint, or the heel.
    const over = f.front < s.ball, zz = pitch > 0 ? f.front : -s.heel, yy = pitch > 0 && !over ? s.ballHeight : 0;
    qmul(q, f.slope, qeuler(q, f.yaw, 0, 0));
    v[0] = 0; v[1] = yy; v[2] = zz;
    qrot(v, q, v);
    const px = f.x + v[0], py = f.y + v[1], pz = f.z + v[2];
    v[0] = 0; v[1] = yy - h; v[2] = zz;
    qrot(v, f.turn, v);
    f.ankle[0] = px - v[0]; f.ankle[1] = py - v[1]; f.ankle[2] = pz - v[2];
    f.toe = over ? 0 : clamp(pitch, 0, 1.1);
  }
  private lift(f: Foot) {
    f.rest.fill(0); f.anew = false;
    for (let k = 0; k < 3; k++) f.was[k] = f.was[k + 3] = f.ankle[k];
    f.swing = true;
    f.u = 0; f.way = 0; f.fit = f.hold = 0; f.late = false;
    f.aside = 0; f.held = 0; f.from[0] = f.ankle[0]; f.from[1] = f.ankle[1]; f.from[2] = f.ankle[2];
    f.fromYaw = f.yaw; f.fromPitch = f.pitch;
    f.stray[0] = this.random() * 2 - 1; f.stray[1] = this.random() * 2 - 1;
  }
  /** The free foot on its way. `clear` height of the arc, `kick` how far the heel comes up behind. */
  private fly(f: Foot, clear: number, kick: number, landing: number) {
    const { s } = this, u = f.u, left = (1 - u) / Math.max(0.01, f.pace), e = u * u * u * (u * (6 * u - 15) + 10) * 0.55 + u * u * (3 - 2 * u) * 0.45;
    // What it cannot turn any more before it lands, it does not turn.
    f.toYaw = f.yaw + clamp(wrap(f.toYaw - f.yaw), -0.25 * left - 0.02, 0.25 * left + 0.02);
    f.way += wrap(f.toYaw - f.fromYaw - f.way);
    // It never turns faster than one can see.
    const goalYaw = f.fromYaw + f.way * ease(0.05, 0.9, u);
    f.yaw += clamp(goalYaw - f.yaw, -0.3, 0.3);
    // A stride settles in mid-air. Stopping keeps drawing the target home, so check the new toe position against the riser until it lands.
    if (!this.moving || u < 0.6 || (f.pace > 0.4 && u - f.pace < 0.6) || f.far) f.hold = this.fitting(f);
    const gap = f.hold - f.fit, quick = Math.max(0.03 * (this.leg / 0.66), Math.abs(gap) / Math.max(1, left * 0.5));
    f.fit += clamp(gap, -quick, quick);
    const fx = f.to[0] + Math.sin(f.toYaw) * f.fit, fz = f.to[2] + Math.cos(f.toYaw) * f.fit;
    this.level(f, fx, fz, f.toYaw);
    // Down a step the ball comes first. The swinging foot may have left a lower tread than the one still supporting the body.
    const fall = Math.max(this.support, f.from[1] - s.ankle) - f.y, free = f.y - this.top(fx - Math.sin(f.toYaw) * s.heel, fz - Math.cos(f.toYaw) * s.heel) > 0.03;
    if (f.front < s.ball) landing = Math.min(landing, 0) * 0.3;
    else if (free) landing = Math.max(landing, 0.08);
    else landing = mix(landing, Math.max(landing, 0.3), ease(0.06, 0.16, fall / this.leg));
    f.land = landing;
    f.pitch = mix(mix(f.fromPitch, f.fromPitch + kick, ease(0, 0.35, u)), landing, ease(0.22, 0.92, u));
    const goal = f.y;
    // The ankle at landing, with the foot already turned as it will touch.
    const keep = f.pitch, yaw = f.yaw;
    f.x = fx; f.z = fz; f.pitch = landing; f.yaw = f.toYaw;
    this.pose(f);
    const lx = f.ankle[0], ly = f.ankle[1], lz = f.ankle[2];
    f.pitch = keep; f.yaw = yaw;
    const bump = 3.62 * u * Math.pow(1 - u, 1.6) ;
    // Anything higher on the way?
    let over = 0;
    for (const k of [0.3, 0.5, 0.7, 0.85]) {
      const g = this.top(mix(f.from[0], fx, k) + Math.sin(yaw) * s.ball * 0.8, mix(f.from[2], fz, k) + Math.cos(yaw) * s.ball * 0.8);
      over = Math.max(over, g - mix(f.from[1] - s.ankle, goal, k));
    }
    f.high = Math.max(f.high, over);
    // Back down a step the toes have to be off the upper one before the foot can come down: where they fit in front of it by a hair, it is over its place earlier.
    const back = (fx - f.from[0]) * Math.sin(f.toYaw) + (fz - f.from[2]) * Math.cos(f.toYaw) < -0.05 && this.top(lx + Math.sin(f.toYaw) * (s.tip + 0.03), lz + Math.cos(f.toYaw) * (s.tip + 0.03)) > goal + 0.05;
    const goes = back ? mix(e, 1, ease(0.4, 0.75, u)) : e;
    f.ankle[0] = mix(f.from[0], lx, goes); f.ankle[2] = mix(f.from[2], lz, goes);
    f.ankle[1] = mix(f.from[1], ly, ease(over > 0.03 ? -0.1 : 0, over > 0.03 ? 0.55 : 1, u)) + (clear + f.high * 0.45) * bump;
    qeuler(f.turn, yaw, f.pitch, 0);
    f.toe = clamp(f.pitch, 0, 1.1) * (1 - ease(0, 0.4, u));
    // Plans change in mid-air (a sudden stop): the foot leaves its old way gradually.
    const rest = f.rest, was = f.was;
    if (f.anew) for (let k = 0; k < 3; k++) rest[k] = 2 * was[k] - was[k + 3] - f.ankle[k];
    if (f.anew) f.anew = false;
    for (let k = 0; k < 3; k++) { was[k + 3] = was[k]; rest[k] *= 0.88; was[k] = f.ankle[k] += rest[k] * (1 - ease(0.7, 1, u)); }
    // It passes the other foot on the outside: a wide shoe needs more room than the narrow track of a walk or a run leaves.
    const o = this.feet[f === this.feet[0] ? 1 : 0], side = f === this.feet[0] ? 1 : -1, ox = f.ankle[0] - o.ankle[0], oz = f.ankle[2] - o.ankle[2], ahead = Math.abs(ox * Math.sin(o.yaw) + oz * Math.cos(o.yaw)), len = s.tip + s.rear;
    const room = (2 * s.inner + 0.022 * this.leg - (ox * Math.cos(o.yaw) - oz * Math.sin(o.yaw)) * side) * (1 - ease(len * 0.85, len * 1.3, ahead)) * (1 - ease(0.45, 0.7, Math.abs(f.ankle[1] - o.ankle[1]) / this.leg)) * (o.swing ? 0.5 : 1), quick2 = 0.32 * s.inner;
    f.aside += clamp(clamp(room, 0, 1.2 * s.inner) - f.aside, -quick2, quick2);
    const by = f.aside * side * (1 - ease(0.85, 1, u));
    f.ankle[0] += Math.cos(o.yaw) * by; f.ankle[2] -= Math.sin(o.yaw) * by;
    // Never through the ground on the way, and over an edge in good time: the ground is widened along the way, less so where it starts and lands.
    const sn = Math.sin(f.pitch), cs = Math.cos(f.pitch), tipDown = Math.sin(f.pitch - f.toe), steps = this.world.boxes.length > 0;
    const wx = fx - f.from[0], wz = fz - f.from[2], wl = Math.hypot(wx, wz) || 1, steep = 0.9 / Math.max(0.03, Math.min(1, u * 3.5, (1 - u) * 2.2));
    const air = steps ? 0.025 * this.leg * Math.max(0, Math.min(1, u * 5, (1 - u) * 5)) : 0;
    let low = 0, least = -1e9;
    for (const [z, y] of [[-s.rear, s.rear * sn - s.ankle * cs], [0, -s.ankle * cs], [s.ball * 0.5, -s.ball * 0.5 * sn - s.ankle * cs], [s.ball, -s.ball * sn - s.ankle * cs], [s.tip, -s.ball * sn - s.ankle * cs - (s.tip - s.ball) * tipDown]]) {
      // The sole is below the ankle: with the heel up it lies further back.
      const on = z * cs - s.ankle * sn, x = f.ankle[0] + Math.sin(yaw) * on, zz = f.ankle[2] + Math.cos(yaw) * on;
      least = Math.max(least, this.top(x, zz) - y + air);
      low = Math.max(low, least - f.ankle[1]);
      if (steps && wl > 0.05) for (const d of [0.03, 0.07, 0.12, 0.18, 0.26]) for (const w of [-d, d]) low = Math.max(low, this.top(x + (wx / wl) * w, zz + (wz / wl) * w) - d * steep - f.ankle[1] - y + air);
    }
    f.ankle[1] += low; f.floor = least;
  }
  /** Writes the whole upright pose. */
  update(dt: number, i: Intent, p: Pose, performing = false) {
    i = this.standing(i, dt);
    const { s, c, feet } = this, leg = this.leg, root = Math.sqrt(9.81 * leg);
    this.t += dt; this.scramble = Math.max(0, this.scramble - dt);
    // To the micrometre: a first step reaches some of the thresholds below exactly, and a rounding error must not decide.
    const speed = (this.speed = Math.round(Math.hypot(i.vx, i.vz) * 1e6) / 1e6), n = speed / root, tired = c.wind ? Math.max(i.tired, this.winded) : i.tired, hurt = Math.max(i.hurtL, i.hurtR);
    this.run += (ease(0.66, 1.05, n) - this.run) * follow(12, dt);
    // Running costs some people more than others: it shows while they run and for a while after.
    if (c.wind) this.winded = clamp(this.winded + (this.run > 0.4 ? dt / c.wind : -dt / 9), 0, 0.9);
    // Slowly the living take fewer and longer steps and lift their feet well clear: quick ones close over the ground look like gliding. The infected shuffle.
    const strolls = (this.strolls = c.undead || performing ? 0 : 1 - ease(0.3, 0.55, n));
    const run = this.run, rate = ((1 - 0.18 * strolls) * (0.17 + 0.32 * Math.sqrt(n)) * root * c.cadence * (i.cadence ?? 1) * (1 + 0.25 * i.stagger + 0.12 * i.scared - 0.08 * tired)) / leg;
    this.stand += (clamp(mix(mix(0.7, 0.58, ease(0.1, 0.55, n)), 0.31, ease(0.6, 1.6, n)) + 0.05 * c.drag, 0.28, 0.75) - this.stand) * (this.moving ? follow(9, dt) : 1);
    // Ease back into the stance after a strike. Its contact pose owns the arms and spine.
    const b = !performing && !this.carry && this.gone === undefined && !this.hiding && i.bearing ? this.bearing : undefined;
    if (b) {
      const rate = follow(10, dt);
      for (const key of responses) b[key] += (i.bearing![key] - b[key]) * rate;
    } else if (i.bearing) for (const key of responses) this.bearing[key] = 0;
    this.breadth = b ? 1 + (c.undead ? 0.42 * b.study : 0.82 * b.advance) - 0.32 * b.shrink : 1;
    this.cycle = (1 + 0.075 * (i.slow ?? 0) * (1 - run)) / rate;
    if (b) this.cycle *= 1 - ((c.undead ? 0.12 * b.advance : 0) + 0.055 * b.shrink) * (1 - 0.55 * run);
    const lost = this.gone, sole = lost === undefined ? -1 : 1 - lost;
    if (lost !== undefined) {
      // As long in the air as on the ground, and quicker the faster it goes; the foot that is gone counts as one in the air.
      this.cycle = mix(0.42, 0.29, ease(0.05, 0.4, n)) * Math.sqrt(leg / 0.66); this.stand = mix(0.52, 0.42, ease(0.4, 1.2, n)); this.run = 0;
      const f = feet[lost], o = feet[sole];
      f.swing = true; f.u = 0.5; f.pace = 0; f.late = f.far = false; f.y = o.y; f.from[1] = o.y + s.ankle; this.shiftTo = sole ? -1 : 1; this.nextShift = 9;
    }
    const go = (this.go += ((speed > 0.1 ? ease(0.05, 0.3 * root, speed) : 0) - this.go) * follow(9, dt));
    // Which way the body goes, seen from its front.
    const dx = speed > 0.05 ? i.vx / speed : Math.sin(i.yaw), dz = speed > 0.05 ? i.vz / speed : Math.cos(i.yaw), course = Math.atan2(dx, dz);
    let off = speed > 0.3 ? wrap(course - i.yaw) : 0;
    // Backwards the legs work in reverse; sideways the hip turns into the way.
    const back = Math.abs(off) > 1.9;
    if (back) off = wrap(off + Math.PI);
    this.back = back;
    const hipTo = i.yaw + clamp(off, -0.8, 0.8) * (1 - 0.8 * i.stagger);
    // On the spot the hip waits for the feet a little, then turns with them.
    const hung = this.pelvisYaw[0];
    this.pelvisYaw[0] += wrap(hipTo - this.pelvisYaw[0]) * follow(this.moving ? 16 : 11, dt);
    // The foot that stands holds the hip back; the free one goes ahead. So nothing ever has to screw itself round on the ground.
    // Between two standing feet it stays within what both allow.
    let lo = -9, hi = 9;
    for (const a of [0, 1]) {
      const f = feet[a], most = this.moving ? 0.8 : 0.62;
      if (f.swing) continue;
      const to = wrap(f.yaw - this.toe(a) - this.pelvisYaw[0]);
      lo = Math.max(lo, to - most); hi = Math.min(hi, to + most);
    }
    this.pelvisYaw[0] += lo > hi ? (lo + hi) / 2 : clamp(0, lo, hi);
    // A foot that lifts lets go of all it held back at once: the hip picks up speed over a few steps instead of catching up in one.
    const by = this.pelvisYaw[0] - hung, most = Math.min(0.24, (by * this.hipTurn > 0 ? Math.abs(this.hipTurn) : 0) + 0.07);
    this.hipTurn = clamp(by, -most, most);
    this.pelvisYaw[0] = hung + this.hipTurn;
    this.hipYaw = hipTo;
    const yaw = this.pelvisYaw[0];
    const [l, r] = feet;
    if (!l.swing || !r.swing) this.support = l.swing ? r.y : r.swing ? l.y : Math.max(l.y, r.y);
    this.steps(dt, i, speed, dx, dz, n, back);

    // Let the last steps take the braking force. Only a small part reaches
    // the spine, which damps the movement as the feet come home.
    const braking = Math.hypot(this.sway[0], this.sway[1]) < 0.001 && speed < Math.hypot(this.slowX, this.slowZ) - 0.001;
    this.slowX += (i.vx - this.slowX) * follow(7, dt); this.slowZ += (i.vz - this.slowZ) * follow(7, dt);
    const ax = (i.vx - this.slowX) * 7, az = (i.vz - this.slowZ) * 7, sn = Math.sin(yaw), cs = Math.cos(yaw), fore = ax * sn + az * cs, right = -(ax * cs - az * sn);
    if (braking) spring(this.lean, clamp(fore * 0.0075, -0.11, 0.11), 3.5, 1, dt);
    else spring(this.lean, clamp((fore / 9.81) * 0.42, -0.34, 0.34), c.sway2[0], c.sway2[1], dt);
    spring(this.side, clamp((right / 9.81) * 0.5, -0.32, 0.32), c.sway2[0], c.sway2[1], dt);

    const ph = this.phase - this.behind, stand = this.stand, T = 2 * Math.PI, over = Math.cos(T * (ph - stand / 2)), twice = Math.cos(2 * T * (ph - stand / 2));
    // Where the beat jumps to a leg that has come to its end, the trunk swings over.
    const strideLeft = (this.swings += clamp(Math.cos(T * (ph - 0.02)) - this.swings, -0.3, 0.3));
    // Between forward and backward the swing of trunk and arms passes through none, it does not turn into its mirror image.
    const sign = (this.way += clamp((back ? -1 : 1) - this.way, -0.2, 0.2));
    const stretch = clamp((speed * this.cycle) / (2.4 * leg), 0, 1.15) ** 0.6;
    // Waiting: weight on one leg.
    this.still = this.moving || feet[0].swing || feet[1].swing ? 0 : this.still + dt;
    if (this.habit.name === 'kick') this.nextShift = Math.max(this.nextShift, 0.5);
    if (this.seated) this.nextShift = Math.max(this.nextShift, 0.8);
    if ((this.nextShift -= dt) < 0) { this.shiftTo = -this.shiftTo; this.nextShift = c.restless * (0.7 + 0.8 * this.random()) * (1 - 0.4 * i.scared); }
    // A hurt leg only rests on the ground.
    if (hurt > 0.2) this.shiftTo = i.hurtL > i.hurtR ? -1 : 1;
    const alert = Math.max(i.scared, i.stagger, i.tension ?? 0);
    this.calm = this.acts || this.guard[0] || this.guard[1] || alert > 0.35 || (this.carry && i.look) ? 0 : 1;
    spring(this.shift, !this.moving && (this.calm || this.still > 0.12) ? this.shiftTo * Math.max(c.lounge, 1.3 * hurt) * (1 + 0.4 * tired) * (1 - 0.8 * alert) : 0, 0.75, 0.8, dt);
    const lounge = this.shift[0], breath = Math.sin(this.t * (1.7 + 1.6 * i.scared + 1.3 * go + 0.8 * tired) * (0.6 + 0.4 * c.breath)) * c.breath * (0.6 + 0.6 * tired + 0.5 * i.scared);
    const limp = (i.hurtL - i.hurtR) * go, uneven = c.uneven * go;

    // Hip.
    const sway = c.sway * (mix(0.032, 0.012, run) * go * over + 0.05 * lounge * (1 - go)) * leg + 0.03 * leg * i.drunk * wander(this.t, this.seed) - limp * 0.05 * leg * Math.max(0, over * Math.sign(limp));
    const gy = (feet[0].swing ? mix(feet[0].from[1] - s.ankle, feet[0].y, ease(0.2, 1, feet[0].u)) : feet[0].y) * 0.5 + (feet[1].swing ? mix(feet[1].from[1] - s.ankle, feet[1].y, ease(0.2, 1, feet[1].u)) : feet[1].y) * 0.5;
    // On its way it rides over stairs as over a ramp, a little ahead of itself.
    let ramp = gy;
    if (go > 0.01 && this.world.boxes.length) {
      ramp = 0;
      for (let k = -3; k <= 3; k++) { const d = k * 0.15 * leg + speed * 0.07; ramp += this.top(i.x + dx * d, i.z + dz * d) / 7; }
      // Before a ledge the leg that still stands keeps it up: it does not sink into its knees beforehand.
      if (!feet[0].swing || !feet[1].swing) ramp = Math.max(ramp, this.support - 0.16 * leg);
      ramp = mix(gy, ramp, go);
    }
    spring(this.ground, ramp, 4.5, 1, dt);
    const bend = c.crouch + (b ? (c.undead ? 0.23 * b.study : 0) + 0.13 * b.shrink : 0) * (1 - 0.55 * run) + 0.004 + 0.012 * go * (1 - run) + 0.06 * run + 0.05 * i.scared + 0.03 * tired + 0.09 * i.stagger + 0.012 * Math.abs(lounge) * (1 - go);
    const bob = twice * mix(0.024, -0.055, run) * c.bounce * go * stretch + limp * 0.09 * Math.cos(T * (ph - stand / 2)) - uneven * 0.035 * Math.max(0, -over);
    if (sole >= 0) {
      // Up and down as far as the time in the air allows; on landing the knee gives and the trunk nods.
      const f = feet[sole], air = f.swing ? (this.moving ? (1 - this.stand) * this.cycle : f.time) : 0, k = clamp(((ph + sole * 0.5) % 1) / this.stand, 0, 1);
      const to = f.swing ? ((9.81 * air * air) / 8 / leg) * 4 * f.u * (1 - f.u) * 0.8 : this.moving ? -0.1 * Math.sin(Math.PI * k) : 0;
      this.hop += (to - this.hop) * follow(40, dt);
    }
    // Off balance: hip over the feet, trunk behind.
    const push = this.balance(dt);
    const hx = i.x + cs * sway + sn * this.lean[0] * -0.03 * leg + this.sway[0] * push, hz = i.z - sn * sway + cs * this.lean[0] * -0.03 * leg + this.sway[1] * push;
    const twist = -strideLeft * mix(0.23, 0.26, run) * c.hips * stretch * go * sign, roll = over * mix(0.085, 0.07, run) * go * c.hips + c.tilt * lounge * (1 - go);
    const leanRun = c.lean * (0.04 * go + 0.27 * run * clamp(n / 1.5, 0, 1.2)) * sign, side = this.side[0] * (0.4 + 0.6 * go);
    const swayF = (this.sway[0] * sn + this.sway[1] * cs) / leg, swayR = -(this.sway[0] * cs - this.sway[1] * sn) / leg;
    const m = this.more;
    p[P.yaw] = yaw + twist;
    p[P.pitch] = leanRun * 0.6 + this.lean[0] * 0.5 + 0.05 * go * (1 - run) + c.hunch * 0.15 + 0.12 * i.stagger;
    p[P.roll] = roll + side * 0.6 - swayR * 0.5;
    p[P.hip] = hx + (Math.cos(i.yaw) * m[0] + Math.sin(i.yaw) * m[2]) * leg; p[P.hip + 2] = hz + (Math.cos(i.yaw) * m[2] - Math.sin(i.yaw) * m[0]) * leg;
    let y = this.ground[0] + s.ankle + (s.thigh + s.shin) * (1 - bend) + bob * leg - s.hipDrop * Math.cos(p[P.pitch]) + m[1] * leg;
    if (sole >= 0) {
      const to = sole ? -1 : 1, x = to * 0.7 * s.hipSide;
      // The hip over the one foot, its free side lifted; it leans into its way.
      p[P.hip] = i.x + (Math.cos(i.yaw) * m[0] + Math.sin(i.yaw) * m[2]) * leg + this.sway[0] * push; p[P.hip + 2] = i.z + (Math.cos(i.yaw) * m[2] - Math.sin(i.yaw) * m[0]) * leg + this.sway[1] * push;
      p[P.yaw] = yaw + to * 0.12 + m[3]; p[P.roll] = to * (0.12 + 0.5 * this.hop) + side * 0.6 + m[5]; p[P.pitch] = 0.1 + 0.16 * go - 1.1 * Math.min(0, this.hop) + leanRun * 0.6 + this.lean[0] * 0.5;
      y = this.ground[0] + s.ankle + (s.thigh + s.shin) * (1 - bend - 0.03) + this.hop * leg - s.hipDrop * Math.cos(p[P.pitch]) + m[1] * leg;
      feet[lost!].x = p[P.hip] - Math.cos(yaw) * x; feet[lost!].z = p[P.hip + 2] + Math.sin(yaw) * x;
    }
    this.acts = Math.hypot(m[0], m[1], m[2]) + Math.abs(m[3]) * 0.1 > 0.01;
    if (sole < 0) { p[P.yaw] += m[3]; p[P.roll] += m[5]; }
    p[P.pitch] += m[4];

    // Back: answers the hip.
    const front = yaw + clamp(wrap(i.yaw - yaw), -1.5, 1.5), chestTurn = (strideLeft * mix(0.24, 0.34, run) * c.shoulders * stretch * go * sign) + clamp(wrap(front - yaw) * 0.8, -0.95, 0.95) - twist;
    const limpRoll = Math.abs(limp) * 0.2 * over;
    const hunch = c.hunch + 0.2 * this.winded + 0.14 * tired + 0.1 * i.scared + 0.06 * run;
    p[P.belly] = hunch * 0.35 + leanRun * 0.25 + this.lean[0] * 0.55 + 0.02 * twice * run + swayF * 0.9; p[P.belly + 1] = -roll * 0.95 + side * 0.3 - swayR * 0.4; p[P.belly + 2] = chestTurn * 0.45;
    p[P.chest] = hunch * 0.65 + leanRun * 0.1 + this.lean[0] * 0.5 - 0.034 * breath - 0.03 * twice * go + swayF * 0.9; p[P.chest + 1] = -roll * 0.75 + side * 0.2 - swayR * 0.4 - uneven * 0.1 * over - limpRoll; p[P.chest + 2] = chestTurn * 0.55;
    // However fast it runs and however bent it is by nature, it does not run with its trunk lying in the air.
    const bow = p[P.pitch] + p[P.belly] + p[P.chest];
    if (bow > 0.6) {
      const k = mix(1, (0.6 + 0.2 * Math.tanh((bow - 0.6) / 0.2)) / bow, run);
      for (const at of [P.pitch, P.belly, P.chest]) p[at] *= k;
    }

    // Head: looks.
    let gy2 = 0, gn = 0;
    if (i.look) {
      const lx = i.look[0] - hx, lz = i.look[2] - hz, ly = i.look[1] - (y + s.at[3][1] - s.at[0][1] + 0.1 * leg);
      gy2 = wrap(Math.atan2(lx, lz) - front); gn = -Math.atan2(ly, Math.hypot(lx, lz));
    } else if ((this.nextGlance -= dt) < 0) {
      // A look around, sometimes; more often when afraid.
      this.nextGlance = (1.2 + 3 * this.random()) * (c.restless / 4.5) * (1 - 0.6 * i.scared);
      this.glance[0] = this.random() < 0.4 ? 0 : (this.random() - 0.5) * (0.9 + 0.9 * i.scared); this.glance[1] = (this.random() - 0.4) * 0.22;
      if (c.nerves && this.random() < 0.6 * c.nerves) { this.glance[0] = (this.random() < 0.5 ? -1 : 1) * (0.55 + 0.45 * this.random()); this.nextGlance *= 0.55; }
    }
    if (!i.look) { gy2 = (this.minded ? 0 : this.glance[0]) * (1 - 0.7 * go) + clamp(off, -0.6, 0.6) * 0.5 * go; gn = this.minded ? 0 : this.glance[1] * (1 - go); }
    spring(this.gaze, clamp(gy2, -1.25, 1.25), 3.2, 0.8, dt);
    spring(this.nod, clamp(gn, -0.7, 0.7), 3.2, 0.8, dt);
    const loose = 1 - c.steady;
    p[P.front] = front;
    p[P.headFree] = 0;
    p[P.head] = this.gaze[0] * 0.85 - strideLeft * 0.05 * go * loose * 4; p[P.head + 1] = this.nod[0] * 0.8 + c.poke * 0.5 - c.chin + hunch * loose * 1.4 + 0.12 * tired + (0.02 * twice + leanRun * 0.25) * go + this.lean[0] * 0.25 * (1 + loose) + 0.05 * c.bounce * Math.cos(2 * T * (ph - stand / 2 - 0.14)) * go * mix(1, 1.4, run) * (0.4 + 2 * loose); p[P.head + 2] = -this.gaze[0] * 0.08 + over * 0.12 * go * loose * c.sway + 0.18 * i.drunk * wander(this.t * 0.8, this.seed + 3) + side * 0.25 + lounge * 0.09 * (1 - go);
    p[P.chest + 2] += this.gaze[0] * 0.22 * (1 - go); p[P.belly + 2] += this.gaze[0] * 0.08 * (1 - go);

    // Sudden jerks of the dead.
    // And the head rocks from shoulder to shoulder with the steps, now and then it looks about.
    if (c.play) { p[P.head + 2] -= c.play * 0.16 * over * go; p[P.head] += c.play * 0.3 * go * (1 - run) * wander(this.t * 0.45, this.seed + 9); p[P.chest + 1] += c.play * 0.05 * over * go; }
    if (c.jerk && (this.nextJerk -= dt) < 0) { this.nextJerk = 0.7 + 3.2 * this.random(); this.jerk[1] += (this.random() < 0.5 ? -1 : 1) * 7 * c.jerk; }
    spring(this.jerk, 0, 2.6, 0.32, dt);
    p[P.head + 2] += this.jerk[0] * 0.8; p[P.chest + 1] += this.jerk[0] * 0.3; p[P.head] += this.jerk[0] * 0.5;

    // Hands that find each other, rub, and let go again.
    if (c.nerves && (this.nextRub -= dt) < 0) { this.rubs = !this.rubs && this.still > 0.5; this.nextRub = this.rubs ? 1.8 + 2.4 * this.random() : 0.9 + 2 * this.random(); }
    this.rub += ((this.rubs && this.still > 0.2 && !this.acts ? c.nerves * (1 - alert) * (1 - ease(0.3, 0.6, tired)) : 0) - this.rub) * follow(6, dt);
    this.carried += (this.carry - this.carried) * follow(6, dt);
    // Arms swing against the legs, a little late, elbows more in a run.
    for (const a of [0, 1]) {
      const o = P.arm[a], hand = a ? 1 : -1, sg = a ? -1 : 1;
      // The swing is that of the leg on the other side.
      const sig = -sg * Math.cos(T * (ph - 0.055)) * sign, amount = mix(0.42 * this.short, 0.78, run) * c.arms * stretch * go * (1 - 0.5 * i.stagger) * (1 - 0.35 * tired);
      const late = this.armSwing[a];
      spring(late, sig, 5, 0.7, dt);
      const w = late[0], idle = 1 - go;
      // The forearm comes after the upper arm, the hand after the forearm.
      spring(this.fore2[a], w, 2.6 + 1.6 * run, 0.55, dt);
      const w2 = this.fore2[a][0], drag = clamp(w - w2, -0.8, 0.8);
      // Past belly and clothes the arm gives way by itself (aside.ts).
      const idleOut = c.armsOut + 0.02 * breath + 0.02 * wander(this.t * 0.5, this.seed + a);
      p[o + A.swing] = w * amount + mix(c.undead ? 0.04 : 0.04 + 0.08 * go, -0.12, run) - this.lean[0] * 0.9 + 0.12 * tired * (1 - go) + swayF * 1.5;
      p[o + A.out] = mix(idleOut, c.runOut, run) + 0.55 * i.stagger + 0.1 * i.drunk + this.side[0] * sg * -0.6 + (lounge * sg > 0 ? 0.02 : 0.07) * Math.abs(lounge) * idle + roll * sg * 0.62 * idle + Math.abs(this.lean[0]) * 0.35;
      p[o + A.twist] = mix(-0.15 - 0.06 * Math.max(0, w) * go - 0.14 * idle, -0.1 - 0.4 * Math.max(0, w) + 1.1 * (c.runOut - 0.2), run);
      p[o + A.elbow] = mix((c.undead ? c.elbow * (1 - 0.75 * tired) + (0.18 + 0.5 * Math.max(0, w2) - 0.35 * drag) * this.short * go : c.elbow * (1 - 0.75 * tired) * (1 - 0.6 * go) + (0.1 + 0.16 * Math.max(0, w2) - 0.12 * drag) * go) + (lounge * sg > 0 ? 0 : 0.16) * Math.abs(lounge) * idle + 0.03 * wander(this.t * 0.6, this.seed + 5 + a) * idle, c.elbowRun + 0.42 * w2 - 0.25 * drag, run) + 0.7 * i.scared * (1 - run) + 0.35 * i.stagger + 0.35 * Math.abs(this.lean[0]);
      p[o + A.roll] = mix(-0.45, -0.25, run); p[o + A.wrist] = 0.16 + 0.05 * idle; p[o + A.cock] = -0.05 - 0.45 * drag * go - 0.1 * idle;
      p[o + A.reach] = 0; p[o + A.hold] = 0;
      // Arms that play along fly out to the side at both ends of the swing, the forearm after them.
      if (c.play) { p[o + A.out] += c.play * go * (0.12 + 0.34 * w * w); p[o + A.roll] += c.play * go * 0.5 * w2; }
      p[o + A.shrug] = c.shrug * 0.6 + 0.035 * breath + 0.12 * i.scared - 0.05 * tired + 0.12 * i.stagger;
      p[P.curl + a] = mix(c.fist + 0.06 * wander(this.t * 0.45, this.seed + 9 + a) * idle + 0.1 * Math.max(0, w) * go, 0.62, run) + 0.3 * i.scared;
      if (c.grope && !(a && this.carry)) {
        // Half raised arms, not the same on both sides, that forget themselves and sink again.
        const g = c.grope * (0.55 + 0.45 * wander(this.t * 0.7, this.seed + a * 4)) * (a === (this.seed & 1) ? 1 : 0.45);
        const reach = (i.tension ?? 0) * (a === (this.seed & 1) ? 0.75 : 0.38) * (1 - 0.6 * run);
        p[o + A.swing] += reach;
        p[o + A.wrist] += 0.25 * reach;
        p[o + A.swing] += g * 0.95; p[o + A.elbow] += g * 0.9; p[o + A.wrist] += g * 0.7; p[o + A.roll] -= g * 0.9;
      }
      if (this.rub > 0.001) {
        const r = this.rub, u = Math.sin(this.t * 6.5 + a * Math.PI) * (0.6 + 0.4 * Math.sin(this.t * 1.7));
        p[o + A.swing] = mix(p[o + A.swing], 0.42 + 0.05 * u, r); p[o + A.out] = mix(p[o + A.out], 0.16, r); p[o + A.twist] = mix(p[o + A.twist], -0.8, r); p[o + A.elbow] = mix(p[o + A.elbow], 1.2 + 0.3 * ease(0.2, 0.5, i.scared) + 0.09 * u, r);
        p[o + A.roll] = mix(p[o + A.roll], 0.2 + 0.25 * u, r); p[o + A.wrist] = mix(p[o + A.wrist], 0.3, r); p[P.curl + a] = mix(p[P.curl + a], a ? 0.65 : 0.4, r); p[P.head + 1] += 0.03 * r;
      }
      if (a === 1 && this.carried > 0.001) {
        const r = this.carried * (1 - 0.5 * i.stagger), h = this.arm ?? this.c.carry, much = h[7] ?? 1;
        p[o + A.swing] = mix(p[o + A.swing], h[0] + (h[8] ?? 0) * run + (0.1 + 0.12 * run) * w * go * much + 0.02 * breath, r); p[o + A.out] = mix(p[o + A.out], h[1], r); p[o + A.twist] = mix(p[o + A.twist], h[2], r);
        p[o + A.elbow] = mix(p[o + A.elbow], h[3] + 0.03 * breath + 0.08 * w * run * much, r); p[o + A.roll] = mix(p[o + A.roll], h[4], r); p[o + A.wrist] = mix(p[o + A.wrist], h[5], r); p[o + A.cock] = mix(p[o + A.cock], h[6], r);
        p[P.curl + a] = mix(p[P.curl + a], 0.8, this.carried);
      }
      if (sole >= 0) {
        // Arms out for balance: up as it lands, down as it takes off, the one over the missing leg wider.
        const w = a === lost ? 1 : 0.6, beat = clamp(this.hop * 5, -1, 1);
        p[o + A.out] += w * (0.55 - 0.35 * beat); p[o + A.swing] = p[o + A.swing] * 0.5 + 0.25 - 0.2 * beat; p[o + A.elbow] += 0.35 * w;
      }
      if (this.jerk[0]) p[o + A.swing] += this.jerk[0] * 0.5 * hand;
    }

    if (b && !this.acts && i.stagger < 0.1) carryBody(p, b, !!c.undead, this.t, strideLeft, go, this.gaze[0], this.nod[0], s.height);

    // Something of its own to do.
    if (this.hiding && !this.moving && !this.acts && this.habit.name !== 'hide') this.habit.start('hide', this.random() < 0.5);
    const quiet = this.habit.name === 'hide' ? this.hiding && !this.moving && !this.acts : this.still > 0.35 && !this.acts && alert < 0.3 && !i.look && !this.guard[0], own = this.habits;
    if (!this.habit.name && !this.quietly && quiet && own.length && this.rub < 0.1 && !this.rubs && ((this.nextHabit -= dt) < 0 || (this.winded > 0.4 && this.lastHabit !== 'pant'))) {
      let n: HabitName = own[Math.floor(this.random() * own.length)];
      // A hand at the mouth reads as fear: seldom, as long as there is none.
      if (n === 'beard' && i.scared < 0.4 && this.random() < 0.6) n = own[(own.indexOf(n) + 1) % own.length];
      if (n === this.lastHabit) n = own[(own.indexOf(n) + 1) % own.length];
      // First of all it has to get its breath back.
      if (this.winded > 0.3) n = 'pant';
      const other = this.random() < 0.5 && !this.carry;
      // The foot that plays is never the one that carries.
      this.habit.start((this.lastHabit = n), n === 'kick' ? this.shiftTo <= 0 : other, 0.92 + 0.2 * this.random());
      this.nextHabit = c.restless * (0.35 + 0.7 * this.random());
    }
    if (this.last && this.habit.step(dt, quiet)) {
      p[P.hip + 1] = y;
      this.habit.write(p, i.yaw, leg, this.last, this.carried);
      y = p[P.hip + 1];
      this.nextRub = Math.max(this.nextRub, 0.6); this.nextGlance = Math.max(this.nextGlance, 0.4); this.nextShift = Math.max(this.nextShift, 0.5);
    }
    if (!this.moving && !this.acts) {
      // However it lounges and reels: the game knows it to be here.
      const ox = p[P.hip] - i.x, oz = p[P.hip + 2] - i.z, o = Math.hypot(ox, oz), k = o > 1e-4 ? mix(1, (0.05 * Math.tanh(o / 0.05)) / o, clamp(this.still / 0.4, 0, 1)) : 1;
      p[P.hip] = i.x + ox * k; p[P.hip + 2] = i.z + oz * k;
    }
    // Feet, and the hip low enough for both to reach.
    if (lost !== undefined) {
      // Hangs there, for all who ask where the feet are.
      const f = feet[lost];
      f.ankle[0] = f.x; f.ankle[1] = y - 0.62 * (s.thigh + s.shin); f.ankle[2] = f.z; f.yaw = f.toYaw = yaw;
    }
    this.reach(dt, p, y, speed, dx, dz);
    for (const a of [0, 1]) {
      const f = feet[a], o = P.leg[a], sg = a ? -1 : 1, out = (f.yaw + yaw) / 2 + wrap(f.yaw - yaw) * 0.15 + sg * (0.05 - 0.42 * (b?.shrink ?? 0) + 0.1 * Math.max(0, -lounge * sg) * (1 - go) + (c.track > 1 ? 0.12 : 0));
      for (let k = 0; k < 3; k++) p[o + L.ankle + k] = f.ankle[k];
      for (let k = 0; k < 4; k++) p[o + L.turn + k] = f.turn[k];
      p[o + L.toe] = f.toe; p[o + L.free] = 0; p[o + L.air] = f.swing ? ease(0, 0.25, f.u) * (1 - ease(0.75, 1, f.u)) : 0;
      p[o + L.kneeTo] = Math.sin(yaw + wrap(out - yaw)); p[o + L.kneeTo + 1] = 0.15; p[o + L.kneeTo + 2] = Math.cos(yaw + wrap(out - yaw));
    }
    if (lost !== undefined) {
      // What is left of the leg swings against the hop.
      const o = P.leg[lost];
      p[o + L.free] = 1; p[o + L.lift] = 0.3 + 1.6 * this.hop + 0.15 * go; p[o + L.out] = 0.08; p[o + L.twist] = 0; p[o + L.knee] = 0.7 + 1.5 * Math.max(0, this.hop); p[o + L.foot] = 0.5; p[o + L.air] = 0;
    }
    this.habit.feet(p, i.yaw, leg, s, this.leap);
  }
  /** A push the feet can answer without a step: the hip gives way and comes back. */
  shove(vx: number, vz: number) {
    this.sway[2] += vx; this.sway[3] += vz;
  }
  private balance(dt: number) {
    const w = 2 * Math.PI * 1.15 * Math.sqrt(0.66 / this.leg), z = 0.42, k = 1 + 2 * z * w * dt + w * w * dt * dt;
    for (const a of [0, 1]) {
      this.sway[2 + a] = (this.sway[2 + a] - w * w * dt * this.sway[a]) / k;
      this.sway[a] += this.sway[2 + a] * dt;
    }
    const l = Math.hypot(this.sway[0], this.sway[1]), most = 0.05 * this.leg;
    // Gives way ever harder towards the most the game allows, without a stop one could see.
    if (l > most * 0.5) {
      const to = most * (1 - 0.5 * Math.exp(1 - l / (most * 0.5)));
      this.sway[0] *= to / l; this.sway[1] *= to / l;
    }
    return 0.45;
  }
  private steps(dt: number, i: Intent, speed: number, dx: number, dz: number, n: number, back: boolean) {
    const { feet, c, s, leg, stand } = this, yaw = this.pelvisYaw[0], was = this.moving, run = this.run;
    this.moving = speed > (was ? 0.08 : 0.16);
    if (this.catchFoot && (this.moving || (this.catchFoot.left -= dt) <= 0)) this.catchFoot = undefined;
    // Finish bringing the feet home before shifting weight to the other side.
    if (was && !this.moving && !i.stagger) this.nextShift = Math.max(this.nextShift, 1.2);
    for (const f of feet) f.may = 0.3;
    const strike = (back ? 0.3 : mix(-0.36, -0.02, Math.max(run, 1 - ease(0.1, 0.35, n)))) * (back ? 1 : c.heel), clear = leg * c.lift * mix(0.075, 0.3, run) * mix(0.6, 1, ease(0.05, 0.4, n)) * (1 + this.strolls);
    if (this.moving) {
      if (!was) {
        // First step with the free foot, or the one that is further behind.
        // Side by side no foot is the one behind, and rounding must not choose.
        const behind = feet.map(f => (f.x - i.x) * dx + (f.z - i.z) * dz), first = this.gone !== undefined ? 1 - this.gone : feet[0].swing ? 0 : feet[1].swing ? 1 : behind[0] < behind[1] - 1e-6 ? 0 : 1, at = stand + (1 - stand) * (feet[first].swing ? feet[first].u : 0);
        this.phase = (at - first * 0.5 + 2) % 1;
      }
      this.phase = (this.phase + dt / this.cycle) % 1;
      // At most as fast again as the beat itself.
      this.behind = Math.min(0.5, Math.max(0, this.behind - Math.min(this.behind * follow(12, dt), (1.2 * dt) / this.cycle)));
      // A leg at its end does not wait for the beat: the beat comes to it.
      for (const a of [0, 1]) {
        const f = feet[a], o = feet[1 - a], at = (this.phase + a * 0.5) % 1;
        if (a === this.gone) continue;
        // Who walks has a foot on the ground: the other one is nearly down before this one goes, or he would glide.
        if (!f.swing && at < stand && at > 0.03 && (f.late || Math.abs(f.twist) > 0.95) && (!o.swing || o.u > (f.late ? (run > 0.5 ? 0 : 0.7) : 0.4))) { this.behind += stand - at; this.phase = (stand - a * 0.5 + 1) % 1; break; }
      }
      const stairs = this.world.boxes.length > 0 && Math.abs(this.world.top(i.x + dx * leg * 1.7, i.z + dz * leg * 1.7) - this.world.top(i.x - dx * leg * 0.8, i.z - dz * leg * 0.8)) > 0.03;
      // Set exactly to the moment of lifting it may come out a hair before it.
      const beat = (a: number) => { const at = (this.phase + a * 0.5) % 1; return Math.abs(at - stand) < 1e-9 ? stand : at; };
      for (const a of [0, 1]) {
        if (a === this.gone) continue;
        const f = feet[a], at = beat(a), bad = a ? i.hurtR : i.hurtL, dragged = Math.max(c.drag, 0.55 * (i.slow ?? 0) * (1 - run)) * (a === (this.seed & 1) ? 1 : 0);
        // In the air a foot finishes its way, whatever happens to the beat.
        // Behind its time it hurries, but it does not leap; only on stairs it has to be on its step in time.
        const beatU = dt / ((1 - stand) * this.cycle), fast = stairs ? 1 : Math.max(0.13, beatU), own = Math.min(1, f.u + Math.min(fast, beatU * (feet[1 - a].late ? 2 : 1)));
        if (f.swing && this.gone === undefined && (f.far || f.wait > 0.015) && own > 0.9) {
          // Still falling: it lands when the leg gets there. Who hops falls with the beat, or the one foot would stay in the air for good.
          f.u = Math.max(Math.min(f.u, 0.96), 0.9); f.pace = 0.02; f.held += dt;
        } else if (f.swing && at < stand && own >= 0.98) {
          f.u = 1;
          this.plant(f);
        } else if (!f.swing && at >= stand) { this.lift(f); f.high = 0; }
        if (f.swing) {
          const u0 = f.u;
          if (!f.far || own <= 0.9 || this.gone !== undefined) f.u = at < stand ? own : Math.min(1, clamp((at - stand) / (1 - stand), feet[1 - a].late ? own : f.u, own + 0.05), u0 + fast);
          f.pace = Math.max(0.02, f.u - u0);
          const left = Math.max(0, (1 - f.u) * (1 - stand) * this.cycle - Math.max(0, f.held - 0.05)), ahead = stand * this.cycle * speed * mix(0.5, 0.37, run) * (1 - 0.3 * bad);
          const w = Math.max(s.hipSide * mix(c.track, c.track * 0.55, run), mix(0.8, 0.65, run) * s.inner) * (1 + 0.8 * i.stagger + 0.6 * i.drunk * (0.5 + wander(this.t, a))) * (a ? -1 : 1) * (this.gone === undefined ? 1 : 0.35);
          // The landing place is settled in the last fifth, so the foot comes down quietly.
          const k = stairs ? (f.u < 0.6 ? 1 : 0) : 1 - ease(0.75, 1, f.u), mess = leg * (0.2 * i.stagger + 0.1 * i.drunk), tx = f.stray[0] * mess + i.x + i.vx * left + dx * ahead + Math.cos(yaw) * w - Math.sin(yaw) * s.mid, tz = f.stray[1] * mess + i.z + i.vz * left + dz * ahead - Math.sin(yaw) * w - Math.cos(yaw) * s.mid;
          const wasX = f.to[0], wasZ = f.to[2];
          f.to[0] = f.u < 0.05 || f.far ? tx : mix(f.to[0], tx, k); f.to[2] = f.u < 0.05 || f.far ? tz : mix(f.to[2], tz, k); f.toYaw = yaw + wrap(this.hipYaw - yaw) * 0.6 + (a ? -1 : 1) * c.toeOut * (1 - 0.6 * run) * (1 + dragged);
          // Never further from the other foot than the hips can open.
          if (!feet[1 - a].swing) { const o = feet[1 - a].yaw - this.toe(1 - a); f.toYaw = o + clamp(wrap(f.toYaw - o), -1.35, 1.35); }
          // Braked hard, the body will never get to where the foot was going: it comes down within reach.
          const px = i.x + i.vx * left, pz = i.z + i.vz * left, lx = f.to[0] - px, lz = f.to[2] - pz, far = Math.hypot(lx, lz), most = leg * 0.72;
          if (far > most) { f.to[0] = px + (lx * most) / far; f.to[2] = pz + (lz * most) / far; }
          // A foot that is nearly down goes with its place: that may wander, but not leap, whether the body stops short or runs away from it. One that stays put on its step is fine.
          if (f.u > 0.6) {
            const jx = f.to[0] - wasX - i.vx * dt, jz = f.to[2] - wasZ - i.vz * dt, j = Math.hypot(jx, jz), leap = 6 * leg * dt, most = leap + Math.hypot(i.vx, i.vz) * dt * ease(0.04, 0.08, f.held);
            if (j > most && Math.hypot(f.to[0] - wasX, f.to[2] - wasZ) > leap) { f.to[0] = wasX + i.vx * dt + (jx * most) / j; f.to[2] = wasZ + i.vz * dt + (jz * most) / j; }
          }
          this.fly(f, (this.gone === undefined ? clear : clear + 0.1 * leg) * (1 - 0.75 * dragged) * (1 - 0.35 * i.tired) * (1 - 0.4 * bad), back ? 0.1 : mix(0.1, 0.95 * clamp(n / 1.5, 0, 1), run) * c.push, mix(strike, 0.2, dragged));
        } else {
          const k = at / stand, off = mix(0.52, 0.42, run), size = clamp((speed * this.cycle) / (1.2 * leg), 0, 1);
          const to = f.land * (1 - ease(0, 0.17, k)) + (back ? -0.32 : mix(0.72, 1.0, run) * c.push * size * (1 - 0.5 * bad)) * ((clamp(k - off, 0, 1) / (1 - off)) ** 1.7);
          // Called back from pushing off, because the beat has jumped, a heel comes down no faster than one can see.
          // Backing onto a mark, ease the heel down as it takes the weight, before the knee is straight.
          const rate = back && this.settling ? 24 : k < 0.2 ? 60 : 30;
          f.pitch += Math.max(-0.15, (to - f.pitch) * follow(rate, dt));
          this.pose(f);
        }
      }
      return;
    }
    // Standing: put down what is in the air, then one step after the other until the feet are below the body.
    for (const a of [0, 1]) {
      const f = feet[a];
      if (a === this.gone) continue;
      if (f.swing) {
        if (was) f.anew = true;
        if (was) { f.time = mix(0.16, 0.24, 1 - run) + 0.06 * (1 - f.u); f.fromPitch = Math.min(f.fromPitch, 0.6); }
        f.pace = dt / f.time;
        f.u = Math.min(1, f.u + f.pace);
        // Still falling down a step: it lands when the leg gets there.
        if ((f.far || f.wait > 0.015) && f.u > 0.9 && this.gone === undefined) { f.u = Math.max(Math.min(f.u - f.pace, 0.96), 0.9); f.pace = 0.02; }
        const k = 1 - ease(0.7, 1, f.u);
        this.home(a, i, v);
        const hx = v[0], hz = v[2];
        f.to[0] = mix(f.to[0], hx, k * (was ? 0.5 : 0.6)); f.to[2] = mix(f.to[2], hz, k * (was ? 0.5 : 0.6));
        const lx = f.to[0] - i.x, lz = f.to[2] - i.z, far = Math.hypot(lx, lz), most = leg * mix(0.62, 0.4, ease(0.2, 0.45, run));
        if (far > most) { f.to[0] = i.x + (lx * most) / far; f.to[2] = i.z + (lz * most) / far; }
        f.toYaw = this.turnTo(a, i.yaw);
        this.fly(f, leg * c.lift * 0.06 * (0.6 + 0.8 * i.stagger + 0.45 * this.strolls), 0.08, 0);
        if (f.u >= 1) { this.plant(f); f.pitch = f.land; this.pose(f); }
      } else {
        f.pitch += (0 - f.pitch) * follow(16, dt);
        if (Math.abs(f.pitch) < 1e-3) f.pitch = 0;
        this.pose(f);
      }
    }
    if ([0, 1].some(a => a !== this.gone && feet[a].swing)) return;
    let worst = 0, pick = -1;
    for (const a of [0, 1]) {
      if (a === this.gone) continue;
      const f = feet[a];
      this.home(a, i, v);
      // Fresh out of a run the feet may stay apart for a moment; later they tidy up.
      const e = Math.hypot(f.x - v[0], f.z - v[2]) / (leg * 0.16) + Math.abs(wrap(i.yaw + this.toe(a) - f.yaw)) / 0.42 + ((this.beside[0] || this.beside[1]) && !this.even(f.x, f.z, f.yaw) ? 2 : 0);
      // The leg that carries is moved only if it really has to.
      if (e * (this.eased(1 - a) > 0.3 ? 0.62 : 1) > worst) { worst = e * (this.eased(1 - a) > 0.3 ? 0.62 : 1); pick = a; }
    }
    if (worst > 1 && !this.seated) {
      const f = feet[pick];
      this.lift(f);
      f.high = 0;
      f.time = clamp((0.34 - 0.05 * worst) * Math.sqrt(leg / 0.66), 0.17, 0.6) * (1 - 0.3 * i.stagger) / c.cadence;
      this.home(pick, i, f.to);
      f.toYaw = this.turnTo(pick, i.yaw);
    }
  }
  private drop = false;
  /** How far folded legs lift the hip. */
  private tall = 0;
  /** Hip height in the last two ticks. */
  private level0 = 0;
  private level1 = 0;
  /** Lowers the hip or raises a heel until both legs are long enough. */
  private reach(dt: number, p: Pose, y: number, speed: number, dx: number, dz: number) {
    const { s, feet } = this, most = (s.thigh + s.shin) * 0.992;
    qeuler(q, p[P.yaw], p[P.pitch], p[P.roll]);
    let low = 0;
    // A heel comes up no faster than one can see, and first the sole comes down.
    const cap = feet.map(f => (f.had < -0.03 ? 0 : Math.min(1.08, f.had + (this.world.boxes.length ? 0.3 : 0.2))));
    for (const a of [0, 1]) if (!feet[a].swing && feet[a].pitch > cap[a]) { feet[a].pitch = cap[a]; this.pose(feet[a]); }
    const joint = [0, 1].map(a => qrot([0, 0, 0], q, s.offset[a ? 13 : 10]));
    for (const a of [0, 1]) {
      const f = feet[a], j = joint[a], hx = p[P.hip] + j[0], hz = p[P.hip + 2] + j[2], hy = y + j[1];
      let ex = f.ankle[0] - hx, ez = f.ankle[2] - hz, ey = f.ankle[1] - hy;
      // On the way down to a lower step the hip already goes with the foot.
      if (f.swing && f.u > 0.1 && f.from[1] - s.ankle - f.y > 0.05 * this.leg) {
        const dy = f.y + s.ankle + Math.max(0, f.land) * s.ball - hy, soon = -dy - Math.sqrt(Math.max(0, most * most - ex * ex - ez * ez)) * 0.985;
        low = Math.max(low, Math.min(soon, 0.4 * this.leg) * ease(0.1, 0.9, f.u));
      }
      if (ex * ex + ey * ey + ez * ez <= most * most) continue;
      const behind = this.acts && speed < 0.4 ? ex * Math.sin(this.pelvisYaw[0]) + ez * Math.cos(this.pelvisYaw[0]) < -0.02 * this.leg : speed > 0.1 && ex * dx + ez * dz < 0;
      if (behind && !f.swing && !this.back) {
        // The heel comes up as far as it has to.
        const most1 = cap[a];
        for (let k = 0; k < 6 && f.pitch < most1 && ex * ex + ey * ey + ez * ez > most * most; k++) {
          f.pitch = Math.min(most1, f.pitch + clamp((Math.sqrt(ex * ex + ey * ey + ez * ez) - most) / s.ball, 0.02, 0.3));
          this.pose(f);
          ex = f.ankle[0] - hx; ez = f.ankle[2] - hz; ey = f.ankle[1] - hy;
        }
      }
      const flat = ex * ex + ez * ez;
      if (!f.swing && this.moving && (f.pitch > 0.9 || (ex - 2 * dt * dx * speed) ** 2 + (ez - 2 * dt * dz * speed) ** 2 > (most * 0.96) ** 2)) f.late = true;
      if (flat + ey * ey > most * most) low = Math.max(low, -ey - Math.sqrt(Math.max(0, most * most - flat)));
    }
    // Quickly down, slowly up again.
    const to = Math.min(low, 0.3 * this.leg);
    // On the level never so fast that the standing leg would fold in one step.
    this.dip[0] += Math.min((to - this.dip[0]) * follow(to > this.dip[0] ? 45 : 10, dt), this.world.boxes.length ? 9 : 0.02 * this.leg);
    y -= this.dip[0];
    // A leg folds only so far: over high steps the hip comes up in time, and until it has, the foot stays below it.
    const least = 0.42 * (s.thigh + s.shin), under = (a: number) => {
      const f = feet[a], j = joint[a], x = f.ankle[0] - p[P.hip] - j[0], z = f.ankle[2] - p[P.hip + 2] - j[2];
      return Math.max(0.16 * this.leg, Math.sqrt(Math.max(0, least * least - x * x - z * z))) - j[1];
    };
    const need = Math.max(0, feet[0].ankle[1] + under(0) - y, feet[1].ankle[1] + under(1) - y), climb = 3.2 * this.leg * dt;
    this.tall += clamp(Math.min(need, 0.6 * this.leg) - this.tall, -0.35 * climb, climb);
    y += this.tall;
    // Down a high step the body falls, and no faster than that.
    const deep = Math.max(...feet.map(f => (f.swing ? f.from[1] - s.ankle : f.y))) - Math.min(feet[0].y, feet[1].y) > 0.42 * this.leg;
    this.drop = deep || (this.drop && y < this.level0 - 0.004);
    const speedY = (this.level0 - this.level1) / dt;
    if (this.drop) y = Math.max(y, this.level0 + (Math.min(speedY, 0) - 11 * dt) * dt);
    // But never beyond a leg that stands: its heel comes up, and then it has to push off.
    for (const a of [0, 1]) {
      const f = feet[a], j = joint[a], x = p[P.hip] + j[0], z = p[P.hip + 2] + j[2], end = () => { const d = (f.ankle[0] - x) ** 2 + (f.ankle[2] - z) ** 2; return d < most * most ? f.ankle[1] + Math.sqrt(most * most - d) - j[1] : -1e9; };
      if (f.swing || this.drop) continue;
      let from = f.pitch;
      for (let k = 0; k < 4 && y > end() && f.pitch < cap[a]; k++) { from = f.pitch; f.pitch = Math.min(cap[a], f.pitch + 0.1); this.pose(f); }
      // Standing or backing onto a mark, lift only as far as needed. A whole step here snaps a nearly straight knee.
      if ((speed < 0.1 || (this.settling && this.back)) && f.pitch > from && y <= end()) {
        let to = f.pitch;
        for (let k = 0; k < 6; k++) { f.pitch = (from + to) / 2; this.pose(f); if (y > end()) from = f.pitch; else to = f.pitch; }
        f.pitch = to; this.pose(f);
      }
      const high = end();
      if (y > high) { y = Math.max(high, y - 0.05 * this.leg); f.late = this.moving; }
    }
    for (const a of [0, 1]) {
      const f = feet[a], j = joint[a];
      f.had = f.pitch;
      if (f.swing) {
        // No free foot further away than the leg is long: it would turn and twist to get there.
        const ex = f.ankle[0] - p[P.hip] - j[0], ey = f.ankle[1] - y - j[1], ez = f.ankle[2] - p[P.hip + 2] - j[2], l = Math.hypot(ex, ey, ez), k = Math.max(0, 1 - (most * 0.995) / l);
        f.far = l > most * 1.01;
        if (k > 0) { f.ankle[0] -= ex * k; f.ankle[1] -= ey * k; f.ankle[2] -= ez * k; }
      } else {
        f.far = false;
        // While the body drops, a standing leg that comes to its end lets go before it is dragged along.
        if (this.drop && this.moving) {
          const l = Math.hypot(f.ankle[0] - p[P.hip] - j[0], f.ankle[1] - y - j[1], f.ankle[2] - p[P.hip + 2] - j[2]), l2 = l + Math.max(0, l - f.long);
          if (l2 > most * 1.005) f.late = true;
          f.long = l;
        } else f.long = 9;
      }
    }
    this.level1 = this.level0; this.level0 = y;
    p[P.hip + 1] = y;
    // Up a wall the ground may be higher than the hip for a moment: never a foot above its own hip, the thigh would turn over.
    for (const a of [0, 1]) if (feet[a].swing) feet[a].ankle[1] = Math.min(Math.max(feet[a].floor, Math.min(feet[a].ankle[1], y - under(a))), y + joint[a][1] - 0.12 * this.leg);
  }
}
export type { Vec };
