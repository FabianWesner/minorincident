// The infected's blows, grabs and bites: which one the game has chosen, where on her skin it lands, and when. The moves are in core/assaults.ts.
import type { InfectedStrike } from '../../../../src/data/motionTimings';
import type { ActionName } from '../../core/actions';
import type { Figure } from '../../core/figure';
import { clamp, qrot, unit } from '../../core/math';
import { B, closed, jointOf, N, type Skeleton } from '../../core/skeleton';
import { depth, type Drawn, meet } from '../../core/surface';
import type { Touch } from '../../core/touch';

/** What the game says of an attack (assault.ts). `ended`: the tick in which it was over; `last`: up to when it may still land; `reach`: how far apart the middles may be; `pace`: metres a tick that it leaps after the windup; `held`: until when it holds on. */
export type Assault = { on: number; move?: InfectedStrike; count: number; side: number; ended: number; last: number; reach: number; pace: number; held: number; blocked?: boolean };
/** The other one: as drawn, and which way it looks. */
export type Prey = Drawn & { s: Pick<Skeleton, 'rind' | 'height'> };
const joints = new WeakMap<Skeleton, number[]>();
/** A figure's bodies as they are drawn now. */
export function preyOf(f: Figure, o?: Prey): Prey {
  const { s, skin, drawn, body } = f, at = (o?.at as Float64Array) ?? new Float64Array(3 * N), of = joints.get(s) ?? joints.set(s, jointOf.map(n => s.joints.indexOf(n))).get(s)!;
  of.forEach((j, b) => { for (let k = 0; k < 3; k++) at[b * 3 + k] = skin.place[j][k]; });
  return { s, at, turn: drawn, alive: body.alive };
}
const place = (p: Prey, b: number) => [p.at[b * 3], p.at[b * 3 + 1], p.at[b * 3 + 2]];
const solid = [0, 1, 2, 3, 4, 5, 7, 8, 10, 11, 13, 14], upper = [B.belly, B.chest, ...B.arm, ...B.fore], low = [B.hip, B.belly, ...B.leg, ...B.fore, ...B.hand], legs = [...B.shin, ...B.leg, ...B.foot];

/** One attack: its move, and where hands or mouth go. */
export type Plan = { kind: Touch['kind']; name: ActionName | 'grab' | 'snap'; /** Left, right: does this hand take part? */ hands: [boolean, boolean]; mouth: boolean; force: number };
/** What one half of them does where the other half does the one or the other: several at once do not all do the same. */
const swapped: Partial<Record<InfectedStrike, InfectedStrike>> = { rake: 'stumble', stumble: 'rake', ankle: 'snap', snap: 'ankle' };
/** The game's choice of a move as one of the film's, for the attacker `by`. */
export function planOf(by: number, a: Pick<Assault, 'move' | 'side' | 'count'>, has: [boolean, boolean], heavy: boolean): Plan {
  const right = has[1] && (a.side > 0 === by % 4 < 2 || !has[0]), one: [boolean, boolean] = [!right, right], k = heavy ? 2 : 1;
  // The Alpha's own blow has no name in the game: a rake, a blow from above, a rake with the other hand, a bite.
  const own = a.move ?? (['rake', 'cleave', 'reach', 'rake', 'bite'] as const)[a.count % 5], move = (by % 2 && swapped[own]) || own;
  if (move === 'ankle' || (move === 'snap' && has[0] !== has[1])) return { kind: 'ankle', name: 'grab', hands: one, mouth: false, force: 0.5 };
  if (move === 'snap') return { kind: 'snap', name: 'snap', hands: [false, false], mouth: true, force: 0.5 };
  if (move === 'bite' || !(has[0] || has[1])) return { kind: 'bite', name: 'gnaw', hands: has, mouth: true, force: 0.8 * k };
  if (move === 'reach') return { kind: 'seize', name: 'seize', hands: has, mouth: false, force: 0.6 * k };
  if (move === 'shove') return { kind: 'shove', name: 'thrust', hands: has, mouth: false, force: 1.6 * k };
  if (move === 'cleave') return { kind: 'hammer', name: 'hammer', hands: has, mouth: false, force: 1.3 * k };
  if (move === 'stumble') return { kind: 'swoop', name: right ? 'swoop' : 'swoopL', hands: one, mouth: false, force: 0.9 * k };
  return { kind: 'swipe', name: right ? 'claw' : 'clawL', hands: one, mouth: false, force: 0.7 * k };
}
/** A number from 0 to 1, always the same for the same two. */
const odd = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

/** Where hand `h` (or the mouth, 2, as high as `level`) meets her, coming from `from`; `gap`: how far the middle of the palm stays off the skin. */
function spot(prey: Prey, plan: Plan, from: ArrayLike<number>, h: number, seed: number, gap: number, out: number[], way: number[], level?: number) {
  const hip = place(prey, B.hip), chest = place(prey, B.chest), arms = B.arm.map(b => place(prey, b)), sh = [0, 1, 2].map(k => (arms[0][k] + arms[1][k]) / 2), tall = prey.s.height;
  let x = sh[0] - from[0], z = sh[2] - from[1];
  const l = Math.hypot(x, z) || 1;
  x /= l; z /= l;
  // His left, seen from above: his front turned by a quarter.
  const left = [z, 0, -x], s = h === 0 ? 1 : -1, mix = (p: number[], q: number[], u: number) => p.map((n, k) => n + (q[k] - n) * u), go = (p: number[], side: number, up: number) => p.map((n, k) => n + left[k] * side + (k === 1 ? up : 0));
  const lay = (dx: number, dy: number) => { way[0] = x + left[0] * dx; way[1] = dy; way[2] = z + left[2] * dx; unit(way); };
  let through: number[], on: readonly number[] = upper;
  if (h === 2) {
    if (plan.kind === 'snap') { through = mix(place(prey, nearest(prey, B.shin, from)), place(prey, nearest(prey, B.foot, from)), 0.35); if (level) through[1] = Math.max(level, 0.09); on = legs; lay(0, 0); }
    else {
      // The shoulder that is nearer, or one of both; from behind the same.
      const near = (a: number[]) => (a[0] - from[0]) * x + (a[2] - from[1]) * z, d = near(arms[0]) - near(arms[1]), i = Math.abs(d) > 0.06 ? +(d > 0) : +(odd(seed, 3) > 0.5);
      // As far down the arm as he has to bow to reach it: who stands near takes the shoulder, who has to stretch the forearm.
      const elbow = place(prey, B.fore[i]), hand = place(prey, B.hand[i]);
      let u = 0.22;
      through = mix(arms[i], elbow, u);
      while (level && u < 1.6 && through[1] > level) (u += 0.06), (through = u < 1 ? mix(arms[i], elbow, u) : mix(elbow, hand, u - 1));
      on = [B.chest, B.arm[i], B.fore[i]]; lay(0, -0.35);
    }
  } else switch (plan.kind) {
    case 'ankle': through = mix(place(prey, nearest(prey, B.shin, from)), place(prey, nearest(prey, B.foot, from)), 0.7); on = legs; lay(0, -0.1); break;
    case 'swoop': through = go(hip, s * 0.05 * tall, (0.02 - 0.05 * odd(seed, 1)) * tall); on = low; lay(-s * 0.5, 0); break;
    case 'hammer': {
      // Each hand comes down on the shoulder on its side, beside the head.
      const one = (arms[0][0] - arms[1][0]) * left[0] * s + (arms[0][2] - arms[1][2]) * left[2] * s, i = Math.abs(one) > 0.04 ? +(one < 0) : -1;
      through = i < 0 ? go(sh, s * 0.06 * tall, 0) : mix(sh, arms[i], 0.85); on = upper; lay(0, -0.6); break;
    }
    case 'shove': through = go(mix(chest, sh, 0.55), s * 0.06 * tall, -0.02 * tall); lay(0, 0); break;
    case 'seize': through = go(sh, s * 0.085 * tall, (-0.05 - 0.03 * odd(seed, 1)) * tall); lay(-s * 0.35, -0.15); break;
    // Holding on for a bite: lower on the arms, out of the way of his own face.
    case 'bite': through = go(mix(chest, sh, 0.2), s * 0.1 * tall, 0); lay(-s * 0.35, 0); break;
    default: through = go(mix(chest, sh, 0.2 + 0.7 * odd(seed, 1)), s * 0.04 * tall, 0); lay(-s * 0.55, -0.1);
  }
  // Short ones strike at the height of their own shoulders, not up at hers: their arms would not get there.
  if (h < 2 && level && on === upper && plan.kind !== 'hammer') through[1] = clamp(through[1], Math.min(through[1], place(prey, B.belly)[1] + 0.04 * tall), level + 0.06 * tall);
  const body = meet(prey, on, through, way, out, 0.7);
  // A way that passes her by is laid straight at her middle.
  if (body < 0 && Math.abs(way[1]) < 0.9) { lay(0, 0); const b = meet(prey, solid, through.map((n, k) => (k === 1 ? n : (n + sh[k]) / 2)), way, out, 0.7); for (let k = 0; k < 3; k++) out[k] -= way[k] * gap; return b < 0 ? B.chest : b; }
  for (let k = 0; k < 3; k++) out[k] -= way[k] * gap;
  return body < 0 ? B.chest : body;
}
const jointOfHead = (f: Figure) => { preyOf(f); return joints.get(f.s)![B.head]; };
const nearest = (p: Prey, of: readonly number[], from: ArrayLike<number>) => { const far = of.map(b => (p.alive && !p.alive[b] ? 9 : Math.hypot(p.at[b * 3] - from[0], p.at[b * 3 + 2] - from[1]))); return of[+(far[1] < far[0])]; };

/** The touch itself, for the body of the one that is hit: the same places as in `Attack`. */
export function touchOf(by: number, a: Assault, has: [boolean, boolean], heavy: boolean, from: ArrayLike<number>, prey: Prey, tick: number): Touch {
  const plan = planOf(by, a, has, heavy), seed = by * 13 + a.count, way = [0, 0, 0], at = [0, 0, 0], hands = plan.hands.map((yes, h) => { const o = [0, 0, 0]; return yes ? (spot(prey, plan, from, h, seed, 0, o, way), o) : undefined; });
  const first = plan.mouth ? 2 : +!plan.hands[0], body = spot(prey, plan, from, first, seed, 0, at, way), pulls = plan.kind === 'seize' ? -1 : 1;
  const stays = { seize: 14, bite: 24, ankle: 8, snap: 12 }[plan.kind as string] ?? 0;
  return { by, kind: plan.kind, body, at, way: way.map(n => n * pulls), force: plan.force, from: tick, until: Math.max(tick + stays, a.held), hands };
}
/** Follows her while he holds on. */
export function follow(t: Touch, a: Pick<Assault, 'move' | 'side' | 'count'>, has: [boolean, boolean], heavy: boolean, from: ArrayLike<number>, prey: Prey) {
  const plan = planOf(t.by, a, has, heavy), seed = t.by * 13 + a.count, way = [0, 0, 0];
  t.hands.forEach((o, h) => o && spot(prey, plan, from, h, seed, 0, o, way));
  spot(prey, plan, from, plan.mouth ? 2 : +!plan.hands[0], seed, 0, t.at, way);
}

/** Metres a figure may leave its place in the game for a blow: half a metre is what apart.js allows. */
const lunge = 0.36;
/** And where his hip may be at most. */
const apart = 0.47;
/** How far hands stay off the table of her skin, which is up to so much inside the real one (metres, below 0: outside). */
const soft = -0.01;
/** One attack of one figure, tick by tick. */
export class Attack {
  readonly plan: Plan;
  /** Off its place in the game, along the way to her. */
  readonly off = [0, 0];
  private readonly palms: (number[] | undefined)[];
  private readonly mouth = [0, 0, 0];
  private readonly ways = [[0, 0, 1], [0, 0, 1], [0, 0, 1]];
  private readonly gaps: number[];
  private readonly seed: number;
  private far = Infinity;
  private retreat = 0;
  /** What the step to her is longer or shorter than thought, once the pose is known. */
  private trim = 0;
  private lead = 0;
  private over = 0;
  private skin?: Float64Array;
  /** It has met her, or the game has ended it. */
  landed = false;
  due = 0;
  prey!: Prey;
  constructor(private readonly f: Figure, readonly id: number, by: number, public says: Assault, private readonly until: number, now: number, private readonly grips = false) {
    const { s, sheet, body: { alive } } = f, has: [boolean, boolean] = [!!alive[B.hand[0]], !!alive[B.hand[1]]];
    this.seed = by * 13 + says.count;
    this.lies = f.mode === 'crawl';
    // A picture may still stand where the game already crawls, and the other way round.
    const down = says.move === 'ankle' || says.move === 'snap', move = this.lies ? (down ? says.move : says.count % 3 ? 'ankle' : 'snap') : down ? 'stumble' : says.move;
    preyOf(f);
    this.plan = planOf(by, { ...says, move: grips && !this.lies ? 'bite' : move }, has, sheet.heavy);
    this.palms = this.plan.hands.map(yes => (yes ? [0, 0, 0] : undefined));
    this.gaps = [s.radius[B.hand[0]], s.radius[B.hand[1]], 0];
    this.due = until - now;
  }
  /** The ticks still to go to the hit. In a lunge the game lets it land as soon as it is near enough, up to `last`. */
  private wait(now: number, d: number) {
    const { says } = this, nearer = Math.max(this.far - d, 0), over = d - says.reach;
    // A walking victim can be a hand span farther away by the time the
    // mouth arrives. Start the supporting step while the knee can bend.
    this.retreat = 0.7 * this.retreat + 0.3 * clamp(d - this.far, 0, 0.025);
    this.far = d;
    if (this.grips) return Math.max(1, this.until - now);
    // Seen first in the tick in which the windup ends, `nearer` is endless and `left` 0: that would be no number, and he would vanish.
    // It walks on through the windup, then it leaps; it lands in the tick after the one that has brought it near enough.
    const left = Math.max(0, this.until - now), rest = left ? over - nearer * left : over;
    if (rest <= 0 || says.last <= this.until || !says.pace) return Math.max(1, left);
    return Math.max(1, Math.min(left + Math.ceil(rest / says.pace) + 1, says.last - now));
  }
  /**
   * Before the figure's tick. `at`: its place in the game; `me`: where it is drawn to stand; `room`: how far it may go that way. Gives the heading, or nothing when it is over.
   */
  step(now: number, at: { x: number; z: number }, prey: Prey, says: Assault | undefined, attacks: boolean, room: (x: number, z: number) => number): number | undefined {
    const { f, plan, off } = this, { actor, s, intent: i } = f;
    this.prey = prey;
    if (says) this.says = says;
    const mid = B.chest * 3, dx = prey.at[mid] - at.x, dz = prey.at[mid + 2] - at.z, d = Math.hypot(dx, dz) || 1;
    if (!this.landed) {
      if (!attacks) {
        // Over in the game: with this tick, or it was broken off.
        const over = this.grips ? now >= this.until : says?.ended === now || this.due <= 1;
        if (!over) { if (actor.name === plan.name) actor.stop(); return; }
        // Who gives up half way goes on with his move at its own pace, and meets nobody.
        this.due = this.due > 3 ? NaN : 0; this.landed = true;
      } else this.due = this.wait(now, d);
    }
    if (this.lies !== (f.mode === 'crawl')) return void f.low.stop();
    if (this.says.blocked) {
      // Cancel the extra stride, keeping the underlying game position.
      off[0] = off[1] = this.lead = 0;
      room = () => 0;
    }
    if (this.lies) this.creep(prey, now, dx / d, dz / d, d, at, room);
    else if (f.mode === 'up') {
      if (!this.began) { this.began = true; actor.outside = undefined; f.act(plan.name as ActionName, Math.max(2, this.due + 1) / 60, plan.mouth ? this.mouth : [0, 0, 0], undefined, 0.8 + 0.35 * odd(this.seed, 7)); }
      else if (actor.name !== plan.name) return;
    }
    if (this.lies) return Math.atan2(prey.at[mid] - i.x, prey.at[mid + 2] - i.z);
    // One long step or a throw of the whole body to where its arms reach; there by the hit, and back slowly.
    const arm = s.upper + s.fore + Math.abs(s.grip[1][1]), back = s.at[4][1] - s.at[0][1], own = plan.mouth ? 0.4 * s.at[3][1] : (plan.kind === 'hammer' ? 0.85 : 0.95) * arm + 0.42 * back;
    // In the pose of the hit the hip is a hand's breadth ahead.
    const free = room(dx / d, dz / d), near = this.landed ? d : Math.min(d, Math.max(this.says.reach - 0.15, d - (this.says.pace || 0) * this.due)), advance = plan.mouth && !this.landed ? this.retreat * Math.min(this.due, 10) : 0;
    const want = clamp(near + advance - 0.09 * prey.s.height - own - 0.13 * f.gait.leg + this.trim, 0, Math.min(lunge - this.over, free));
    // What the pose itself puts the hip ahead counts too.
    if (!this.landed) this.over = clamp(this.over + 0.4 * (Math.hypot(f.skin.hip[0] - at.x, f.skin.hip[2] - at.z) - apart), 0, 0.2);
    if (!this.landed) {
      // Arms strike and seize best nearly straight, with the elbow a little bent; crammed against her they find no way.
      if (!plan.mouth && actor.name === plan.name && actor.t > 0.05) this.trim = clamp(this.trim + 0.3 * (actor.short + 0.14 * arm), -0.3, 0.12);
      const k = 1 / Math.max(1, Math.min(this.due - (advance > 0.025 ? 5 : 2), 14));
      // In a leap it is there a tick before the game's: the arm has to find its hold on a body that comes to rest.
      const lead = this.says.blocked ? 0 : Math.min(d - near, this.says.pace || 0, 0.09) * clamp((5 - this.due) / 3, 0, 1);
      off[0] += ((dx / d) * (want + this.lead) - off[0]) * k + (dx / d) * (lead - this.lead); off[1] += ((dz / d) * (want + this.lead) - off[1]) * k + (dz / d) * (lead - this.lead);
      this.lead = lead;
    } else {
      off[0] -= (dx / d) * this.lead; off[1] -= (dz / d) * this.lead; this.lead = 0;
      if (!actor.name || actor.t > actor.hitAt + 0.12 || Math.hypot(f.skin.hip[0] - at.x, f.skin.hip[2] - at.z) > apart) for (const k of [0, 1]) off[k] *= 0.95;
    }
    // The leap ends where the game lets it: until then everything is aimed from there.
    const from = this.landed ? [i.x, i.z] : [prey.at[mid] - (dx / d) * (near - want), prey.at[mid + 2] - (dz / d) * (near - want)];
    this.gap();
    for (const h of [0, 1]) { const p = this.palms[h]; if (p) spot(prey, plan, from, h, this.seed, this.gaps[h], p, this.ways[h], f.skin.place[joints.get(s)![B.arm[h]]][1]); }
    if (plan.mouth) spot(prey, plan, from, 2, this.seed, this.gaps[2], this.mouth, this.ways[2], this.bows(from));
    if (actor.name === plan.name) {
      const both = this.palms.filter(p => p) as number[][];
      actor.palms = this.palms; actor.outside = this.outside; actor.fits = this.fits; actor.stands = this.landed ? undefined : [from[0], from[1], Math.atan2(dx, dz)]; actor.due = Number.isNaN(this.due) || (this.landed && actor.t >= actor.hitAt) ? undefined : this.due;
      if (this.grips) actor.early = 0.3; else if (plan.mouth) actor.early = 0.8;
      actor.hold = Math.max(0, this.says.held - now) / 60;
      actor.target = plan.mouth ? this.mouth : both[0].map((_, k) => both.reduce((n, p) => n + p[k], 0) / both.length);
    }
    return Math.atan2(prey.at[mid] - i.x, prey.at[mid + 2] - i.z);
  }
  private began = false;
  private readonly lies: boolean;
  private readonly fix = [0, 0, 0];
  /** From down there (core/low.ts): it throws itself forward over the ground, and a hand or the mouth is on her leg at the hit. */
  private creep(prey: Prey, now: number, x: number, z: number, d: number, at: { x: number; z: number }, room: (x: number, z: number) => number) {
    const { f, plan, off, ways, fix } = this, { low, s } = f, h = plan.mouth ? 2 : +plan.hands[1], to = plan.mouth ? this.mouth : this.palms[h]!, trunk = s.at[2][1] - s.at[0][1];
    if (!this.began) { this.began = true; low.start(plan.name as 'grab', Math.max(2, this.due + 1) / 60, plan.mouth ? -1 : h); }
    else if (low.name !== plan.name) { off[0] *= 0.93; off[1] *= 0.93; return; }
    low.due = Number.isNaN(this.due) || (this.landed && low.t >= low.hitAt) ? undefined : this.due;
    const p = plan.mouth ? this.lips() : this.palm(h), near = this.landed ? d : Math.min(d, Math.max(this.says.reach - 0.15, d - (this.says.pace || 0) * this.due)), own = plan.mouth ? trunk + 0.16 * s.height : trunk + 0.95 * (s.upper + s.fore);
    this.gap();
    spot(prey, plan, [at.x, at.z], h, this.seed, this.gaps[h], to, ways[h], p[1]);
    // The mouth is on the body itself: in the last ticks the body goes as far as the mouth still has to go.
    const ends = plan.mouth && this.due < 9 && !this.landed, far = ends ? off[0] * x + off[1] * z + (to[0] - p[0]) * x + (to[2] - p[2]) * z - (d - near) : near - own + (plan.mouth ? 0 : 0.13 * s.height);
    const want = clamp(far, plan.mouth ? -0.1 : 0, Math.min(lunge, room(x, z))), k = this.landed ? (low.t > low.hitAt + low.hold ? 0.05 : 0) : ends ? 0.35 : 1 / Math.max(1, Math.min(this.due - 1, 14));
    off[0] += (x * (this.landed ? 0 : want) - off[0]) * k; off[1] += (z * (this.landed ? 0 : want) - off[1]) * k;
    // The body carries its own weight down here and lags behind the plan: the hand is led by what it missed.
    if (this.due < 4 || this.landed) for (let c = 0; c < 3; c++) fix[c] = clamp(fix[c] + 0.4 * (to[c] - p[c]) * (this.due < 1 || this.landed ? 1 : 0.5), -0.1, 0.1);
    for (let c = 0; c < 3; c++) low.target[c] = to[c] + fix[c];
  }
  /** How high his mouth is when he bows from there as far as to her. */
  private bows(from: number[]) {
    const { s } = this.f, m = this.mouth, sh = B.arm[0] * 3, up = s.at[3][1] + 0.045 * s.height - s.at[0][1], long = Math.hypot(up, 0.075 * s.height), far = Math.hypot((m[1] ? m[0] : this.prey.at[sh]) - from[0], (m[1] ? m[2] : this.prey.at[sh + 2]) - from[1]);
    return 0.96 * s.at[0][1] + Math.sqrt(Math.max(0.2 * long * long, long * long - far * far));
  }
  /** The middle of a palm, and the mouth, as drawn. */
  private palm(h: number) { const { f } = this, j = f.skin.place[f.s.joints.indexOf(h ? 'handR' : 'handL')], g = qrot([0, 0, 0], f.drawn.subarray(B.hand[h] * 4, B.hand[h] * 4 + 4), f.s.grip[h]); return [0, 1, 2].map(k => j[k] + g[k]); }
  private lips() { const { f } = this, j = f.skin.place[jointOfHead(f)], g = qrot([0, 0, 0], f.drawn.subarray(12, 16), [0, 0.045 * f.s.height, 0.075 * f.s.height]); return [0, 1, 2].map(k => j[k] + g[k]); }
  /** How deep the hand is in her with its palm there, as it was turned last. */
  private into(h: number, at: ArrayLike<number>, turn?: ArrayLike<number>) {
    const p = [0, 0, 0];
    let most = -9;
    this.hand(h, (x, y, z) => { p[0] = at[0] + x; p[1] = at[1] + y; p[2] = at[2] + z; most = Math.max(most, depth(this.prey, solid, p)); }, turn);
    return most;
  }
  /** For the check (attacks.ts): how it stands. */
  why() {
    const { f, palms, plan, prey, gaps, mouth, off } = this, { actor } = f, at = (h: number) => this.palm(h);
    const n = (v: ArrayLike<number>) => Array.from(v, x => x.toFixed(2)).join(' ');
    const b = this.lies ? f.low : actor;
    return `${plan.kind} t ${b.t.toFixed(3)}/${b.hitAt.toFixed(3)} due ${this.due} off ${n(off)} trim ${this.trim.toFixed(2)} short ${actor.short.toFixed(2)} stands ${n(actor.stands ?? [])} hip ${n(f.skin.hip)} her chest ${n(place(prey, B.chest))}` + palms.map((p, h) => (p ? ` | hand ${h} shoulder ${n(f.skin.place[f.s.joints.indexOf(h ? 'armR' : 'armL')])} at ${n(at(h))} wants ${n(p)} gap ${gaps[h].toFixed(3)} table ${n([this.into(h, at(h))])}` : '')).join('') + (plan.mouth ? ` | mouth ${n(this.lips())} wants ${n(mouth)} gap ${gaps[2].toFixed(3)}` : '');
  }
  /** Over, and back in its place. */
  get done() { return this.landed && (this.lies ? this.f.low : this.f.actor).name !== this.plan.name && Math.hypot(...this.off) < 0.005; }
  /** The outer points of a hand as it was drawn last, against the middle of its palm. */
  private hand(h: number, each: (x: number, y: number, z: number) => void, turn?: ArrayLike<number>) {
    const { f } = this, b = B.hand[h], g = f.s.grip[h], p = (this.skin = closed(f.s.hands[h], f.fingers[h], this.skin && this.skin.length === f.s.hands[h].skin.length ? this.skin : undefined)), q = turn ?? f.drawn.subarray(b * 4, b * 4 + 4), v = [0, 0, 0];
    for (let k = 0; k < p.length; k += 3) { qrot(v, q as never, [p[k] - g[0], p[k + 1] - g[1], p[k + 2] - g[2]]); each(v[0], v[1], v[2]); }
  }
  /** Keeps the skins together: how far the palm's middle and the mouth stay off hers follows from the hand and the face as they are turned. */
  private gap() {
    const { f, palms, prey, gaps, ways, mouth } = this, p = [0, 0, 0];
    if (!this.landed && this.due > 14) return;
    for (const h of [0, 1]) {
      const at = palms[h];
      if (!at || !at[1]) continue;
      gaps[h] = clamp(gaps[h] + clamp(this.into(h, at) - soft, -0.02, 0.03), 0, 0.2);
    }
    if (!this.plan.mouth || !mouth[1]) return;
    const q = f.drawn.subarray(12, 16), tip = qrot([0, 0, 0], q, [0, 0.045 * f.s.height, 0.075 * f.s.height]), shell = f.s.shell[B.head], v = [0, 0, 0];
    let most = -9;
    for (let k = 0; k < shell.length; k += 3) {
      qrot(v, q, [shell[k], shell[k + 1], shell[k + 2]]);
      for (let c = 0; c < 3; c++) p[c] = mouth[c] + v[c] - tip[c];
      most = Math.max(most, depth(prey, solid, p));
    }
    gaps[2] = clamp(gaps[2] + clamp(most + 0.04, -0.015, 0.025), -0.01, 0.19);
  }
  private readonly fits = (h: number, at: number[], turn: ArrayLike<number>, to: number[]) => {
    const w = this.ways[h], deep = this.into(h, at, turn) - soft, by = clamp(deep, -0.05, 0.06);
    for (let k = 0; k < 3; k++) to[k] = at[k] - w[k] * by;
    return deep;
  };
  /** A hand on its way goes round her, not through her. */
  private readonly outside = (h: number, at: number[]) => {
    const { prey, ways } = this, mid = B.chest * 3;
    if (Math.hypot(at[0] - prey.at[mid], at[2] - prey.at[mid + 2]) > 0.5) return;
    for (let n = 0; n < 3; n++) {
      const most = this.into(h, at);
      if (most < soft) return;
      // Back towards him, level: that is the way it came.
      const w = ways[h], l = Math.hypot(w[0], w[2]);
      if (l > 0.3) (at[0] -= (w[0] / l) * most), (at[2] -= (w[2] / l) * most); else at[1] += most;
    }
  };
}
