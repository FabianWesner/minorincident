import { bareFist } from './bareFist';
// One living figure: intent in, joints out, once per tick of the game.
import type { Sheet } from './characters';
import { fit } from './nature';
import { Aside } from './aside';
import { Hem } from './hem';
import { Shaft } from './shaft';
import { Hanging, lift } from './lift';
import { limbs } from './limbs';
import { Actor, sized, toolOf, tools, type ActionName, type Tool } from './actions';
import { Body, flesh } from './body';
import { Crawl } from './crawl';
import { Low } from './low';
import { fallPose, lastPose, planRise, type Rise } from './down';
import { flinch, reel, type Flinch, type Reel } from './flinch';
import { suffer, type Wound, freeHand } from './wounds';
import { calm, finishRise, Gait, type Intent } from './gait';
import { atMost, clamp, ease, follow, mix, qaxis, qbasis, qbetween, qconj, qeuler, qlog, qmul, qrel, qrot, qslerp, wrap, type Vec } from './math';
import { A, L, mixPose, newPose, P, Solved, type Pose, rounded, shiftPose, swingTwist } from './pose';
import { B, closed, easy, limits, N, parentOf, type Skeleton } from './skeleton';
import { enter, type EntryStep } from './boxing';
import { Skinning } from './skinning';
import { World } from './world';
import { Hold } from './hold';
import { Grip, low } from './grip';
import { Carried } from './carried';
import { Loose } from './loose';
import { Repose, type Rest } from './repose';
import { held, type Weapon, type WeaponName } from './weapons';

const q = [0, 0, 0, 1], e4 = [0, 0, 0, 1], e = [0, 0, 0], v = [0, 0, 0], w3 = [0, 0, 0], keep = [0, 0, 0, 1];
/** How much of a limb is left when it is cut off, by body. */
const stays: Record<number, number> = { 4: 0.55, 5: 0.4, 7: 0.55, 8: 0.4, 10: 0.5, 11: 0.35, 13: 0.5, 14: 0.35 };
export type Mode = 'up' | 'fall' | 'rise' | 'crawl';
/** An upper arm held straight up reads as bent to the front or, a little further, as far behind the back. Both are the same arm: of the two, the bend nearer to what shoulder `b` can do. */
const overhead = (a: number[], b: number) => {
  const far = Math.hypot(a[0], a[1]), k = 1 - (2 * Math.PI) / far, m = limits[b], beyond = (x: number, z: number) => Math.hypot(x - clamp(x, m[0], m[1]), z - clamp(z, m[2], m[3]));
  if (far > 2 && beyond(a[0] * k, a[1] * k) < beyond(a[0], a[1])) { a[0] *= k; a[1] *= k; }
  return a;
};
export class Figure {
  entry?: { step: EntryStep; now: number };
  private entering = 0;
  guard = 0;
  pressure?: (p: Pose) => void;
  readonly body: Body;
  readonly gait: Gait;
  readonly plan = newPose();
  readonly solved: Solved;
  readonly skin: Skinning;
  intent: Intent;
  mode: Mode = 'up';
  dead = false;
  /** How far a dead elbow stays bent at most, left and right: every body a little different. */
  private readonly open = [1.5, 1.5];
  /** The bend a dead elbow keeps, rad: arms do not all fall straight. */
  private readonly kept = [0, 0];
  /** How far the figure masters its body: 1 stands and acts, 0 matter only. */
  control = 1;
  time = 0;
  /** Seconds in this mode. */
  since = 0;
  /** What face, hair and cloth can listen to: 0 to 1 each, fading by themselves; `blow` is the last push in m/s. */
  readonly feel = { pain: 0, effort: 0, stagger: 0, blow: [0, 0, 0] };
  /** Strength left in each muscle, 0 to 1: a shot arm hangs, a hit leg gives way. */
  readonly power = new Float64Array(N).fill(1);
  /** Strength of all muscles against the sheet's: 1 is the figure at its best. */
  strength = 1;
  /** Holds both feet of the drawn figure on the plan. */
  lock = 1;
  /** How far the body is from where the plan has it, in hip heights: above 0.4 it can only fall. */
  astray = 0;
  /** Turns of the 16 bodies as drawn. */
  get drawn() {
    return this.shown;
  }
  private readonly shown = new Float64Array(N * 4);
  readonly hip = [0, 0, 0];
  private readonly lastX = new Float64Array(N * 3);
  private readonly lastQ = new Float64Array(N * 4);
  private fresh = true;
  /** The plan starts anew where the body lies: its jump there is no speed. */
  private anew = false;
  private readonly flat = [0, 0];
  /** How far each hand is drawn closed. */
  readonly fingers = [0, 0];
  /** Hands that have work to do, 0 to 1: they do not go to a wound. */
  readonly busy: number[];
  /** Blows, shots, bites. */
  readonly actor: Actor;
  private readonly live = newPose();
  private readonly from = newPose();
  readonly aside: Aside;
  private readonly hem: Hem;
  /** Stands, sits, talks and holds things like people who have time (repose.ts); nothing for whoever never did. */
  repose?: Repose;
  /** What it does at rest; nothing: whatever it is getting on with. */
  calm(rest?: Rest) { if (rest || this.repose) (this.repose ??= new Repose(this.s, this.seed, this.sheet.carries === 'stick' ? 0 : this.sheet.carries ? 1 : undefined)).rest = rest; }
  private fallTo = [0, 0];
  private limp = 1;
  private readonly flinches: Flinch[] = [];
  rising?: Rise;
  /** How far it has got up, 0 to 1: sitting there dazed does not count. */
  private way() {
    const { seconds, dazed: [from, long] } = this.rising!, t = this.since;
    return (t < from ? t : Math.max(from, t - long)) / seconds;
  }
  readonly arms: Crawl;
  /** Its blows from down there. */
  readonly low: Low;
  /** Feet that stood when the fall began, and where. */
  private readonly stands = [0, 0];
  private readonly stood = [[0, 0, 0], [0, 0, 0]];
  private wayOver?: number[];
  private readonly snapQ = new Float64Array(N * 4);
  private readonly snapHip = [0, 0, 0];
  /** Where the hands lay. */
  private readonly snapHand = [[0, 0, 0], [0, 0, 0]];
  private readonly swung = [0, 0];
  private readonly toe = [0, 0];
  readonly sheet: Sheet;
  constructor(readonly s: Skeleton, sheet: Sheet, readonly world: World, readonly seed = 1, at: Intent = calm()) {
    this.sheet = sheet = fit(sheet, s);
    this.heavy = s.radius[B.hand[0]] > 0.25 * (s.upper + s.fore);
    this.legRate = 0.49;
    this.body = new Body(s, world);
    this.shell = s.shell.map((p, b) => flesh(s, b, p));
    this.gait = new Gait(s, sheet, world, seed);
    this.arms = new Crawl(s, world, seed); this.low = new Low(s, this.arms);
    this.solved = new Solved(s);
    this.gait.last = this.solved;
    this.skin = new Skinning(s);
    this.intent = at;
    this.actor = new Actor(s, this.solved);
    this.aside = new Aside(s);
    this.hem = new Hem(s);
    this.body.stout = this.aside.stout;
    this.actor.single = sheet.single; this.actor.bow = sheet.bow; this.actor.detour = sheet.detour;
    this.actor.leg = this.gait.leg;
    this.busy = this.actor.busy;
    this.grip = new Grip(this.s);
    this.gait.place(at);
    const w = s.total * 9.81 * s.at[0][1];
    // A muscle must at least hold what hangs on it, and strong ones more.
    for (let b = 1; b < N; b++) this.body.torque[b] = sheet.strength * (0.012 * w + s.load[b] * 25);
    for (const l of sheet.lost) this.part(limbs[l]);
    if (sheet.prone) this.prostrate();
  }
  /** Who crawls by nature lies on the front from the first moment. */
  private crawlingFromBirth = false;
  prostrate() {
    this.crawlingFromBirth = true;
    this.arms.start(this.intent);
    for (let n = 0; n < 2; n++) this.arms.update(1 / 60, this.intent, this.plan, this.body.alive);
    this.solved.solve(this.plan);
    this.solved.Q.forEach((t, b) => this.snapQ.set(t, b * 4));
    for (let k = 0; k < 3; k++) this.snapHip[k] = this.solved.at[0][k];
    this.lain = this.control = 1;
    this.enter('crawl');
  }
  /**
   * A blow at a point of the world, impulse in N s. The body takes it where it lands; the balance answers. Whether the figure
   * steps back or falls is the game's decision: move the intent, or call `fall`.
   */
  hit(body: number, at: Vec, impulse: Vec, weaken = 0) {
    if (this.sheet.unharmed) weaken = 0;
    this.embody();
    const b = this.body, r = body * 4, m = this.s.total, l = Math.hypot(impulse[0], impulse[1], impulse[2]) / m;
    this.body.hit(body, at, impulse, 0.35);
    this.body.wake();
    if (this.mode === 'up') {
      const high = clamp((at[1] - this.hip[1]) / this.s.at[0][1] + 0.7, 0.2, 1.2);
      this.gait.shove((impulse[0] / m) * high, (impulse[2] / m) * high);
      this.feel.stagger = Math.min(1, this.feel.stagger + clamp((l - 0.25) * 0.55, 0, 1));
      this.feel.effort = Math.max(this.feel.effort, clamp(0.35 + l * 0.5, 0, 1));
      if (l > 0.3 && !weaken) {
        const sn = Math.sin(this.intent.yaw), cs = Math.cos(this.intent.yaw), o = () => this.chance() * 2 - 1;
        this.reels.push({ size: clamp((l - 0.15) * 0.95, 0.15, 1) * mix(0.6, 1, this.sheet.flail), age: 0, fore: (impulse[0] * sn + impulse[2] * cs) / (l * m), right: -(impulse[0] * cs - impulse[2] * sn) / (l * m), pace: (1.55 + 0.35 * o()) * Math.sqrt(0.66 / this.gait.leg), first: o() > 0 ? 1 : 0, apart: 1.7 + 0.9 * o(), odd: o() });
        if (this.reels.length > 2) this.reels.shift();
      }
    }
    this.feel.pain = Math.min(1, this.feel.pain + 0.25 + l * 0.6);
    for (let k = 0; k < 3; k++) this.feel.blow[k] = impulse[k] / m;
    const local = qrot([0, 0, 0], [-b.Q[r], -b.Q[r + 1], -b.Q[r + 2], b.Q[r + 3]], [0, 1, 2].map(k => at[k] - b.X[body * 3 + k])) as number[], sn = Math.sin(this.intent.yaw), cs = Math.cos(this.intent.yaw);
    this.flinches.push({ body, wound: weaken > 0, shot: weaken > 0.5, size: clamp(0.2 + l * 0.75 + weaken * 0.6, 0, 1), age: 0, fore: clamp(-(impulse[0] * sn + impulse[2] * cs) / (l * m || 1), -1, 1), right: clamp((impulse[0] * cs - impulse[2] * sn) / (l * m || 1), -1, 1), at: local.map((x, k) => x + this.s.com[body][k]), odd: [0, 1, 2, 3].map(() => this.chance() * 2 - 1) });
    if (this.flinches.length > 3) this.flinches.shift();
    if (weaken > 0.5) this.wound(body, local.map((x, k) => x + this.s.com[body][k]), clamp(0.35 + weaken * 0.75, 0, 1));
    if (weaken) this.power[body] = Math.max(0.05, this.power[body] - weaken);
  }
  /** Wounds that stay until `heal`: the posture follows them, and the face through `feel.pain`. */
  readonly wounds: Wound[] = [];
  private readonly pressing = [0, 0];
  private wound(body: number, at: number[], deep: number, stump = false) {
    if (this.sheet.unharmed) return;
    const same = this.wounds.find(w => w.body === body);
    if (same) return void ((same.deep = Math.min(1, same.deep + deep * 0.5)), (same.at = at), (same.stump ||= stump), (same.age = Math.min(same.age, 0.4)));
    this.wounds.push({ body, at, deep, age: 0, stump });
    if (this.wounds.length > 4) this.wounds.shift();
  }
  /** As good as new, but for what is cut off. */
  heal() {
    this.dead = false;
    this.wounds.length = 0;
    this.power.fill(1);
    this.intent.hurtL = this.intent.hurtR = 0;
  }
  /** A pressure wave from a place: every body gets its share by its size, the lower ones more, so that it lifts and turns. */
  blast(from: Vec, speed: number) {
    this.embody();
    const b = this.body, mid = this.s.total / N;
    b.wake();
    for (let i = 0; i < N; i++) {
      const o = i * 3, x = b.X[o] - from[0], y = b.X[o + 1] - from[1] + 0.35, z = b.X[o + 2] - from[2], l = Math.hypot(x, y, z) || 1, v = (speed * Math.cbrt(mid / this.s.mass[i]) * 0.6) / Math.max(0.6, l);
      b.V[o] += (x / l) * v; b.V[o + 1] += (y / l) * v; b.V[o + 2] += (z / l) * v;
    }
    this.feel.pain = 1; this.feel.stagger = 1;
  }
  /** Strike, shove, bite: lands exactly `hit` seconds from now at `target` (a place in the world), if arms and legs allow. */
  act(name: ActionName, hit: number, target?: number[], tool: Tool = this.weapon ? toolOf(this.weapon) : tools.none, wide = 1) {
    if (this.mode !== 'up') return;
    this.embody();
    if (name === 'aim' && this.hold) return this.hold.raise(hit, target);
    this.actor.tool = sized(tool, this.sheet.tool);
    this.actor.start(name, hit, target, wide);
    this.body.wake();
  }
  /** What it holds, and two hands on a long gun. */
  weapon?: Weapon;
  hold?: Hold;
  /** The left hand on a handle that both carry. */
  private readonly shaft = new Shaft();
  private readonly grip: Grip;
  /** The weapon against the hand as drawn: its model's grip (weapons.ts), and its turn. Scale: the weapon's by `sheet.tool`. */
  readonly inHand = { at: [0, 0, 0], turn: [0, 0, 0, 1] };
  /** Takes a weapon of the game into its hands, or lays it down. A child never gets one. */
  wield(name?: WeaponName) {
    const w: Weapon | undefined = name && !this.sheet.unharmed ? held(name, this.sheet.weapons) : undefined;
    if (w === this.weapon && !this.loose) return;
    this.loose = undefined;
    // What is thrown leaves the hand in the middle of the throw.
    if (this.actor.name && this.weapon?.kind !== 'thrown') this.actor.stop();
    this.weapon = w;
    this.hanging = undefined;
    this.actor.single = this.sheet.single || w?.kind === 'one';
    this.hold = w?.kind === 'long' ? new Hold(this.s, w, w.scale * this.sheet.tool) : undefined;
    // What stands up from the fist goes round the head.
    const k = w ? w.scale * this.sheet.tool : 1;
    this.actor.room = w?.kind === 'two' ? { back: Math.min(w.back ?? 0, (w.second ?? 0) - 0.12) * k, long: (w.hit[0] + 0.1) * k, thick: w.wide ?? 0.12 } : w?.kind === 'thrown' ? { back: 0, long: 0.25 * k, thick: 0.02 } : undefined;
    this.gait.carry = w && (w.upright || toolOf(w).stick) ? 1 : 0;
    this.gait.arm = !w || this.sheet.single ? undefined : w.kind === 'two' ? (w.stands ? low.long : low.two) : w.kind === 'one' ? low.one : undefined;
    this.actor.inBoth = !!this.gait.arm && w!.kind === 'two';
    this.actor.tool = w ? sized(toolOf(w), this.sheet.tool) : tools.none;
  }
  /** On the target with it, `seconds` from now, and it stays there until `lower`. */
  aimAt(seconds: number, target?: number[]) {
    if (this.mode !== 'up' || !this.weapon) return;
    if (this.hold) { this.embody(); this.hold.raise(seconds, target); }
    else if (this.weapon.kind === 'pistol') this.act('aim', seconds, target, toolOf(this.weapon));
  }
  lower() { if (this.hold) this.hold.lower(); else if (this.actor.name === 'aim') this.actor.stop(); }
  /** A new magazine, or shells: done `seconds` from now. */
  reload(seconds: number) {
    if (this.mode !== 'up' || !this.weapon?.feed) return;
    if (this.hold) { this.embody(); this.hold.reload(seconds); }
    else this.act('load', seconds * 0.8, undefined, toolOf(this.weapon));
  }
  /** A point of its weapon in the world, as drawn: along, up, to the right of it from the grip, in metres of its model. */
  onWeapon(p: Vec) {
    const Q = this.drawn.subarray(36, 40), k = this.weapon!.scale * this.sheet.tool, turn = qmul([0, 0, 0, 1], Q, this.inHand.turn), a = qrot([0, 0, 0], Q, this.inHand.at), b = qrot([0, 0, 0], turn, Array.from(p, n => n * k));
    return this.skin.place[this.handAt].map((n, c) => n + a[c] + b[c]);
  }
  private get handAt() { return this.s.joints.indexOf('handR'); }
  /** The muzzle, or the middle of what strikes. */
  get muzzle() { return this.onWeapon([...this.weapon!.hit, 0]); }
  /** Box on the back, shield, walking stick. */
  readonly carried = new Carried(this);
  /** It has fallen out of the hand: whoever dies lets go, and whoever loses the hand or the arm. */
  loose?: Loose;
  private readonly palmWas = [0, 0, 0];
  /** Beside a body that sleeps, what it lost still rolls to its end. */
  private roll(dt: number) {
    if (this.loose && !this.loose.rests) this.drop(dt);
    this.carried.tick(dt);
  }
  private drop(dt: number) {
    const { weapon: w, inHand: h, sheet, body: b, s } = this;
    if (!w) return;
    const Q = this.drawn.subarray(36, 40), hand = Array.from(this.skin.place[this.handAt]), gone = !b.alive[B.hand[1]];
    if (!this.loose && (gone || (this.dead && this.mode === 'fall' && this.since > 0.12))) {
      const X = b.X, at = this.onWeapon([0, 0, 0]), dx = at[0] - X[6], dz = at[2] - X[8], l = Math.hypot(dx, dz) || 1, out = [(0.7 * dx) / l, 0, (0.7 * dz) / l];
      this.loose = new Loose(at, Array.from(qmul([0, 0, 0, 1], Q, h.turn)), hand.map((n, c) => (gone ? 0 : (n - this.palmWas[c]) / dt) + out[c]), w, w.scale * sheet.tool);
      this.actor.tool = tools.none; this.gait.carry = 0;
    }
    for (let c = 0; c < 3; c++) this.palmWas[c] = hand[c];
    if (!this.loose) return;
    this.loose.tick(dt, this.world, this.dead ? Array.from({ length: N }, (_, i) => [b.X[i * 3], b.X[i * 3 + 1], b.X[i * 3 + 2], b.alive[i] ? s.radius[i] : 0] as [number, number, number, number]) : []);
    // Kept as seen from the hand, like one that is held: whoever draws it need not know.
    const back = qconj([0, 0, 0, 1], Q);
    qrot(h.at, back, this.loose.at.map((n, c) => n - hand[c]));
    qmul(h.turn, back, this.loose.turn);
  }
  /** Where the weapon sits in the hand that is drawn. */
  private grasp(dt: number) {
    const { weapon: w, hold: h, inHand, s, solved } = this;
    if (!w || this.loose) return;
    const g = s.grip[1], hand = solved.Q[B.hand[1]];
    // Barrel along the fingers of the fist, a handle through it, a bottle upright in it.
    qbasis(inHand.turn, ...(w.kind === 'long' || w.kind === 'pistol' ? [[0, -1, 0], [0, 0, 1], [-1, 0, 0]] : w.kind === 'thrown' ? [[0, -1, 0], [0, 0, 1], [-1, 0, 0]] : [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]) as [number[], number[], number[]]);
    if (w.reversed) qmul(inHand.turn, inHand.turn, [0, 1, 0, 0]);
    for (let c = 0; c < 3; c++) inHand.at[c] = g[c];
    if (h && h.on > 0) {
      qrel(q, hand, h.turn);
      qslerp(inHand.turn, inHand.turn, q, h.on);
      qrot(v, qconj(e4, hand), [0, 1, 2].map(c => h.grip[c] - solved.at[B.hand[1]][c]));
      for (let c = 0; c < 3; c++) inHand.at[c] = mix(inHand.at[c], v[c], h.on);
    }
    if (w.kind === 'thrown') {
      // Swung past the head, it is tipped away from it: a bottle is held by its neck with the fingers. Carried, it stays upright.
      const Q = this.shown.subarray(36, 40), at = solved.at[B.hand[1]], head = solved.at[B.head], way = [0, 1, 2].map(c => at[c] - head[c]), l = Math.hypot(...way), arm = s.upper + s.fore, throws = this.actor.name === 'throw', near = throws ? 1 - ease(0.7, 1.3, l / arm) : w.upright ? 1 : 0;
      way[1] -= 0.4 * l;
      if (!throws) { way[0] = way[2] = 0; way[1] = l; }
      const to = qrot([0, 0, 0], qconj(e4, Q), way.map(n => n / l)), axis = [0, 0, 1], round = qbetween([0, 0, 0, 1], axis, to), angle = 2 * Math.acos(clamp(Math.abs(round[3]), 0, 1)), k = angle > 1e-3 ? Math.min(1, 1.9 / angle) * near : 0;
      qslerp(this.tip, this.tip, qslerp([0, 0, 0, 1], [0, 0, 0, 1], round, k), follow(30, dt));
      qmul(inHand.turn, this.tip, inHand.turn);
    }
    if (w.edge) {
      // The edge goes ahead, where the head of it moves; carried, it hangs below the handle.
      qmul(q, this.shown.subarray(36, 40), inHand.turn);
      const tip = qrot([0, 0, 0], q, [w.hit[0] * w.scale, 0, 0]), at = this.solved.at[B.hand[1]], now = tip.map((n, c) => n + at[c]), way = now.map((n, c) => (n - this.edgeAt[c]) / Math.max(dt, 1e-3));
      for (let c = 0; c < 3; c++) this.edgeAt[c] = now[c];
      const local = qrot([0, 0, 0], qconj(e4, q), way), fast = Math.hypot(local[1], local[2]), low = qrot([0, 0, 0], e4, [0, -1, 0]), k = this.actor.name ? ease(1.5, 4, fast) : 0;
      const y = mix(low[1], local[1] / (fast || 1), k), z = mix(low[2], local[2] / (fast || 1), k);
      if (Math.hypot(y, z) > 0.2) this.blade += clamp(wrap(Math.atan2(-z, -y) - this.blade), -14 * dt, 14 * dt);
      qmul(inHand.turn, inHand.turn, qaxis(q, 1, 0, 0, this.blade));
      const size = w.scale * this.sheet.tool;
      if (w.bent) this.actor.room!.bent = w.bent.map(p => Array.from(qrot([0, 0, 0], inHand.turn, [p[0] * size, p[1] * size, 0])));
    }
    const calling = this.actor.name === 'beckon';
    if ((w.kind === 'one' || (w.kind === 'two' && (calling || this.hanging?.active))) && w.extent && this.gait.arm && this.mode === 'up' && this.armed() && !this.wounds.length && !this.sheet.carries) {
      const carry = this.hanging ??= new Hanging(s);
      const mode = w.kind === 'two' ? (calling && this.actor.hitAt >= 0 && this.actor.t < this.actor.hitAt + 0.45 ? 'hang' : 'fade') : calling ? 'hang' : undefined;
      if (carry.step(this.actor, this.gait.run, dt, mode)) {
        this.unlifted = this.shown.slice(28, 40);
        carry.pose(this.shown, solved, this.gait.heading, this.gait.rightSwing, inHand.turn, w.blade, this.gait.tuck);
      }
    }
    if (this.mode === 'up' && (!this.actor.name || (w.kind === 'two' && this.actor.home > 0)) && (w.kind === 'two' || w.kind === 'one') && w.extent && this.armed() && !this.wounds.length && !this.sheet.carries) {
      this.unlifted ??= this.shown.slice(28, 40);
      lift(this.clearance ??= new Solved(s), solved, this.shown, this.hip, this.world, w.extent, w.scale * this.sheet.tool, w.kind === 'two' ? (this.actor.name ? this.actor.home : 1) : 0, this.actor.name ? ease(0.25, 0.75, this.actor.home) : 1);
    }
  }
  private hanging?: Hanging;
  private clearance?: Solved;
  private unlifted?: Float64Array;
  private readonly tip = [0, 0, 0, 1];
  private ready = 0;
  private blade = 0;
  private readonly edgeAt = [0, 0, 0];
  /** Fired so far. */
  shots = 0;
  /** One shot out of `aim`: arms, shoulders and trunk take the kick. */
  shoot(kick = this.weapon?.kick ?? 1) {
    this.shots++;
    if (this.hold) this.hold.shoot(); else this.actor.recoil(8.5 * kick, 1.9 * kick);
    const y = this.intent.yaw, m = this.s.total * 0.05 * kick, X = this.body.X;
    this.body.hit(2, [X[6] - Math.cos(y) * 0.06, X[7] + 0.05, X[8] + Math.sin(y) * 0.06], [-Math.sin(y) * m, 0, -Math.cos(y) * m], 0.2);
  }
  /** Lose the ground: `x z` is the way the hip will travel in metres, as the game has decided; `dead` for good. */
  private faint = 0;
  /** Two of three who die backwards from a stand give way in knees and hips: the seat lands first, then the back. The others go over their heels, all at once. */
  private folds = false;
  /** Each in its own way: which leg gives first (-1 left to 1 right), which arm still reaches for the ground (-1: none), how fast the trunk turns (rad per second) and leans to a side (m per second), and how straight down it goes (1: as most do). */
  private readonly gives = { lead: 0, arm: -1, turn: 0, lean: 0, sinks: 1 };
  /** Draws the last posture: another one in every death. */
  private fate = 0;
  fall(x: number, z: number, dead = false) {
    dead &&= !this.sheet.unharmed;
    if (dead) { this.dead = true; this.fate = this.chance(); [7.3, 13.7].forEach((k, i) => ((this.open[i] = 0.3 + 2.2 * ((this.fate * k) % 1)), (this.kept[i] = Math.min(Math.max(0, this.open[i] - 0.6), 2.0 * Math.abs(Math.sin((this.fate * k + i) * 12.9898) * 43758.5453 % 1))))); }
    if (this.mode === 'fall') return;
    this.embody();
    const b = this.body, d = Math.hypot(x, z), yaw = this.intent.yaw, run = Math.hypot(this.intent.vx, this.intent.vz);
    b.wake();
    const lying = this.mode === 'crawl';
    b.sinks = lying || this.mode === 'rise';
    // Which way it tips: the push, or for a short one the way it was going, or back into the knees.
    const dx = d > 0.04 ? x / d : run > 0.5 ? this.intent.vx / run : -Math.sin(yaw) * 0.6, dz = d > 0.04 ? z / d : run > 0.5 ? this.intent.vz / run : -Math.cos(yaw) * 0.6;
    // Without a push the knees go first: down and back, a little to one side, instead of a bow.
    this.faint = d <= 0.04 && run <= 0.5 ? 1 : 0;
    this.fallTo = [dx * Math.sin(yaw) + dz * Math.cos(yaw), -(dx * Math.cos(yaw) - dz * Math.sin(yaw))];
    this.folds = dead && !lying && this.fallTo[0] < -0.5 && run < 1.2 && !this.s.rocks && [B.head, ...B.foot].every(i => b.alive[i]) && (this.fate * 5.7) % 1 < 0.66;
    if (this.folds) {
      const of = (n: number) => { const x = Math.sin(this.fate * 12.9898 + (50 + n) * 78.233) * 43758.5453; return x - Math.floor(x); }, side = of(0) < 0.5 ? -1 : 1;
      this.gives.lead = side * (0.3 + 0.7 * of(1)); this.gives.turn = (of(2) < 0.7 ? side : -side) * (1.2 + 2.8 * of(3)); this.gives.lean = side * (of(4) < 0.75 ? 1 : -1) * (0.3 + 1.3 * of(6)); this.gives.sinks = 0.4 + 1.5 * of(7); if (this.heavy) { this.gives.turn *= 0.3; this.gives.lean *= 0.3; this.gives.sinks = 1; } this.gives.arm = of(5) < 0.25 ? 0 : of(5) < 0.5 ? 1 : -1;
    }
    // Shoulders go first, the feet stay behind: that is what makes a fall a fall and not a flight.
    const top = this.s.at[3][1], time = 0.55 * Math.sqrt(this.s.at[0][1] / 0.66), along = this.intent.vx * dx + this.intent.vz * dz, pace = Math.max(d / time, dead ? 1.25 : this.faint ? 1 : 0.75, along * 0.7);
    let mx = 0, mz = 0;
    for (let i = 0; i < N; i++) { mx += b.V[i * 3] * this.s.mass[i]; mz += b.V[i * 3 + 2] * this.s.mass[i]; }
    mx /= this.s.total; mz /= this.s.total;
    for (let i = 0; i < N; i++) {
      const h = clamp((b.X[i * 3 + 1] - Math.min(b.X[37], b.X[46])) / top, 0, 1.1), k = mix(0.1, 0.55, ease(0.8, 3, run)) + mix(1.5, 0.75, ease(0.8, 3, run)) * h;
      b.V[i * 3] += dx * pace * k - mx * 0.9; b.V[i * 3 + 2] += dz * pace * k - mz * 0.9;
      if (this.folds) {
        // Turning and leaning as it goes down, no two alike.
        if (i < 10) { b.V[i * 3] += this.gives.turn * (b.X[i * 3 + 2] - b.X[2]) + dz * this.gives.lean * k; b.V[i * 3 + 2] -= this.gives.turn * (b.X[i * 3] - b.X[0]) + dx * this.gives.lean * k; }
        // Knees ahead, seat back and down, the trunk after it and not over it.
        const q = i >= 10 ? ((i - 10) % 3 === 0 ? -0.25 : -0.45) : (i ? 0.62 - k : 0.8 - k) - 0.25 * (this.gives.sinks - 1);
        if ((i - 10) % 3 !== 2 || i < 10) { b.V[i * 3] += dx * pace * q; b.V[i * 3 + 2] += dz * pace * q; }
        if (i < 10) b.V[i * 3 + 1] -= 0.5 * this.gives.sinks * Math.sqrt(this.s.at[0][1]);
      }
      if (d > 0.9) b.V[i * 3 + 1] += (d - 0.9) * 1.1 * (i < 10 ? 1 : 0.7);
    }
    for (const a of [0, 1]) {
      const f = B.foot[a] * 3;
      this.stands[a] = !this.gait.feet[a].swing && this.mode === 'up' && run < 1.2 ? 1 : 0;
      for (let k = 0; k < 3; k++) this.stood[a][k] = b.X[f + k];
    }
    this.actor.cancel();
    this.gait.more.fill(0); this.gait.hiding = false;
    this.enter('fall');
    // Whoever crawls lies already: it sinks down, it does not rise once more.
    if (lying) this.lies = 0.36;
    this.limp = this.dead ? 0.3 : 1; this.swept = false;
    this.rising = undefined; this.bowed = 0;
  }
  private swept = false;
  /** Falls at once, on the spot: the feet are knocked away forwards and it lands on its seat, in a third of a second. */
  sweep() {
    if (this.mode === 'fall') return;
    const { body: b } = this, { yaw } = this.intent, sn = Math.sin(yaw), cs = Math.cos(yaw), k = Math.sqrt(this.s.at[0][1] / 0.66);
    // Bent far into a blow it is thrown out of it backwards, or it would only go down on its hands.
    const bent = ease(0.25, 0.8, ((b.X[6] - b.X[0]) * sn + (b.X[8] - b.X[2]) * cs) / (this.s.at[2][1] - this.s.at[0][1]));
    this.fall(-sn * 0.1, -cs * 0.1);
    this.stands.fill(0);
    this.limp = 1; this.control = 0; this.swept = true;
    for (let i = 0; i < N; i++) {
      // Turned about a point above the hip: legs ahead and up, head back, all of it down.
      const h = (b.X[i * 3 + 1] - this.hip[1]) / this.s.at[0][1], ahead = k * (i >= 10 ? Math.max(0, -2.9 * h) : i ? -0.9 * h - 3 * bent : 0);
      b.V[i * 3] = sn * ahead; b.V[i * 3 + 2] = cs * ahead; b.V[i * 3 + 1] = k * (h < 0 ? -1.5 - 2.1 * h : -1.5);
    }
  }
  die(x = 0, z = 0) {
    this.dead = !this.sheet.unharmed;
    if (this.mode === 'fall') return;
    if (Math.hypot(x, z) <= 0.04 && Math.hypot(this.intent.vx, this.intent.vz) <= 0.5) {
      // Nobody pushed: it topples, backwards and to one side. Straight down it would stay squatting on its heels.
      const a = this.intent.yaw + Math.PI + (this.chance() - 0.5) * 1.6;
      x = Math.sin(a) * 0.65 * this.s.at[3][1]; z = Math.cos(a) * 0.65 * this.s.at[3][1];
    }
    this.fall(x, z, true);
  }
  private readonly buried = [false, false];
  /** How far hand i may lie in the ground: one under the trunk cannot come up before the trunk does, and nobody sees it there. Pulled out it would tear the shoulder round. */
  private hidden(i: number) { return this.mode === 'rise' && this.buried[i] ? 0.008 * this.s.height * (1 - ease(0, 0.24, this.way())) : 0; }
  /** Does the trunk lie on arm i, stretched out far behind the back? Then that one cannot carry it. */
  private under(i: number) {
    const { X, Q } = this.body, c = B.chest, h = qrot([0, 0, 0], [-Q[c * 4], -Q[c * 4 + 1], -Q[c * 4 + 2], Q[c * 4 + 3]], this.snapHand[i].map((x, k) => x - X[c * 3 + k])), wide = Math.abs(this.s.offset[B.arm[0]][0]);
    return h[2] < -2 * wide && Math.abs(h[0]) < 1.35 * wide && h[1] < 0;
  }
  /** Get up again within `seconds`, from any pose. The figure stands where `intent` is then: read it after the call. */
  rise(seconds: number) {
    if (this.mode !== 'fall' || this.dead) return;
    if (this.sheet.prone) return this.crawl();
    const b = this.body, i = this.intent, chest = [b.X[6], b.X[7], b.X[8]], front = qrot([0, 0, 0], b.Q.subarray(8, 12), [0, 0, 1]) as number[];
    b.wake();
    this.snapQ.set(b.Q); this.wayOver = undefined;
    for (let k = 0; k < 3; k++) this.snapHip[k] = this.hip[k];
    for (const n of [0, 1]) { const h = B.hand[n], c = qrot([0, 0, 0], b.Q.subarray(h * 4, h * 4 + 4), this.s.com[h]); for (let k = 0; k < 3; k++) this.snapHand[n][k] = b.X[h * 3 + k] - c[k]; }
    this.swung.fill(0); this.went.fill(0);
    for (const n of [0, 1]) this.buried[n] = this.under(n);
    this.bowed = 0;
    const r = (this.rising = planRise(this.s, this.world, this.hip, chest, front, seconds, this.sheet.stance, this.seed, this.sheet.unharmed ? 2.6 : 0, this.sheet.heavy, this.buried[1] && !this.buried[0]));
    i.x = r.x; i.z = r.z; i.yaw = r.yaw; i.vx = i.vz = 0;
    this.gait.adopt(r.feet, r.yaw);
    this.gait.update(1 / 60, i, this.live);
    r.keys.add(seconds + r.dazed[1], this.live.slice());
    this.power.fill(1);
    this.enter('rise');
  }
  /** With one leg gone it goes on, hopping on the other, instead of falling and crawling. */
  hops = false;
  /** Is there a leg to stand on? Both are needed, or one if it `hops`. */
  get legs() {
    if (this.sheet.prone) return false;
    const a = this.body.alive, l = a[B.foot[0]] > 0, r = a[B.foot[1]] > 0;
    return (l && r) || (this.hops && (l || r));
  }
  /** Moves all of it over the ground as it is, whatever it does: pulled, dragged along, or where the game says. */
  carry(x: number, z: number) {
    const { body: b, gait, arms, went } = this;
    if (b.asleep) b.wake();
    for (const at of [b.X, this.lastX, this.joint]) for (let i = 0; i < at.length; i += 3) { at[i] += x; at[i + 2] += z; }
    for (const p of [this.plan, this.live, this.from]) shiftPose(p, x, z);
    for (const at of [this.hip, this.snapHip, ...this.snapHand, ...this.stood, ...gait.feet.flatMap(f => [f.ankle, f.from, f.to]), ...[...arms.hands, ...arms.feet].flatMap(h => [h.at, h.from, h.to])]) { at[0] += x; at[2] += z; }
    for (const f of gait.feet) { f.x += x; f.z += z; f.was[0] += x; f.was[3] += x; f.was[2] += z; f.was[5] += z; }
    went[0] += x; went[1] += z;
    if (this.mode === 'rise') { this.intent.x += x; this.intent.z += z; }
  }
  /** How far it was carried since it began to get up. */
  private readonly went = [0, 0];
  /**
   * For whoever falls, lies, gets up or crawls: the hip stays within `most` metres of this place. A body on its way out is braked,
   * as if it had been pushed less; beyond that it is carried along.
   */
  leash(x: number, z: number, most: number) {
    const b = this.body, dx = this.hip[0] - x, dz = this.hip[2] - z, l = Math.hypot(dx, dz);
    if (l < 1e-4) return;
    const ux = dx / l, uz = dz / l, over = l - most;
    if (this.mode === 'fall' && !b.asleep) {
      const out = b.V[0] * ux + b.V[2] * uz, may = Math.max(0, (0.95 * most - l) * 6);
      if (out > may) for (let i = 0; i < b.V.length; i += 3) { b.V[i] -= ux * (out - may); b.V[i + 2] -= uz * (out - may); }
    }
    if (over > 0) this.carry(-ux * over, -uz * over);
  }
  /**
   * Takes a limb off, with all that hangs on it. What remains goes on: without an arm it walks and strikes with what it has,
   * without a leg it falls and can only `crawl`, without a head it is dead. The mesh is the caller's business.
   */
  cut(body: number) {
    if (this.sheet.unharmed || !this.body.alive[body]) return;
    this.embody();
    this.part(body);
    this.body.wake();
    this.feel.pain = 1; this.feel.stagger = Math.max(this.feel.stagger, 0.8);
    if (body >= 4 && body < 10) {
      // What is left of the arm is held, or the shoulder.
      const on = parentOf[body], side = body < 7 ? 1 : -1, at = this.s.offset[body].slice();
      for (let i = this.wounds.length - 1; i >= 0; i--) if (!this.body.alive[this.wounds[i].body]) this.wounds.splice(i, 1);
      this.flinches.push({ body: on === B.chest ? B.arm[side > 0 ? 0 : 1] : on, wound: false, shot: true, size: 1, age: 0, fore: 0.4, right: -side * 0.8, at, odd: [0, 1, 2, 3].map(() => this.chance() * 2 - 1) });
      this.wound(on === B.chest ? B.arm[side > 0 ? 0 : 1] : on, on === B.chest ? [0, 0, 0] : at, 1, true);
      this.gait.shove(Math.cos(this.intent.yaw) * -side * 0.5, Math.sin(this.intent.yaw) * side * 0.5);
    }
    this.gait.gone = this.legs ? [0, 1].find(a => !this.body.alive[B.foot[a]]) : undefined;
    if (body === B.head) this.die();
    else if (!this.body.alive[B.foot[0]] && !this.body.alive[B.foot[1]]) this.topple();
    else if (!this.legs) this.fall(0, 0);
  }
  /** Off only in the check, to see what it would be without. */
  topples = true;
  /**
   * Nothing carries it any more: it pitches over onto its hands as it drops, or on along the fall that has just begun. Straight down it
   * would stand on its hips, a moment or for good, as if it stuck in the road.
   */
  private topple() {
    const falls = this.mode === 'fall', { yaw } = this.intent;
    if (falls ? this.since > 0.05 : this.mode === 'crawl') return void this.fall(0, 0);
    this.fall(Math.sin(yaw) * 0.1, Math.cos(yaw) * 0.1);
    this.pitch(4);
  }
  /**
   * Turns the trunk over about the hip, by so many radians a second more, but no faster than a trunk tips; forwards slower, so that the
   * hands come first. It goes where it is about to lean, or the way it falls while it is straight: pushed against its lean it would balance.
   */
  private pitch(more: number) {
    if (!this.topples) return;
    const { body: { X, V, W }, fallTo: [fore, right] } = this, { yaw } = this.intent, sn = Math.sin(yaw), cs = Math.cos(yaw), size = Math.sqrt(0.66 / this.s.at[0][1]);
    const c = B.chest * 3, h = [0, 1, 2].map(k => X[c + k] - X[k]), v = [0, 1, 2].map(k => V[c + k] - V[k]);
    let x = h[0] + 0.1 * v[0], z = h[2] + 0.1 * v[2], l = Math.hypot(x, z);
    if (l < 0.1 * Math.hypot(l, h[1])) { x = sn * fore - cs * right; z = cs * fore + sn * right; l = Math.hypot(x, z) || 1; }
    x /= l; z /= l;
    const on = h[0] * x + h[2] * z, goes = ((v[0] * x + v[2] * z) * h[1] - v[1] * on) / (h[1] ** 2 + on ** 2);
    const k = clamp((x * sn + z * cs > 0.7 ? 2.5 : 4.5) * size - goes, 0, more * size);
    for (let b = 0; b < 30; b += 3) {
      const up = X[b + 1] - X[1], out = (X[b] - X[0]) * x + (X[b + 2] - X[2]) * z;
      V[b] += x * k * up; V[b + 2] += z * k * up; V[b + 1] -= k * out;
      if (b <= c) { W[b] += z * k; W[b + 2] -= x * k; }
    }
  }
  /** Without this limb from now on; nobody feels anything. */
  private part(body: number) {
    this.body.remove(body);
    for (let b = 0; b < N; b++) if (!this.body.alive[b]) this.power[b] = 0;
    this.stub(body);
  }
  /** The cut runs through the limb (`stays`, as in filmlab/cut.ts): its upper end hangs on the body before it from now on, and must stay out of the ground like the rest. */
  private stub(body: number) {
    const on = parentOf[body], from = this.s.offset[body], end = -stays[body] * (body >= 10 ? (body === 10 || body === 13 ? this.s.thigh : this.s.shin) : body === 4 || body === 7 ? this.s.upper : this.s.fore), P = [...this.shell[body], ...this.s.upperHalf[body]];
    if (!stays[body] || !this.body.alive[on]) return;
    const more: number[] = [];
    // A little wider: the page builds its bodies from every third point of the skin, and the outermost may be among the others.
    for (let i = 0; i < P.length; i += 3) more.push(1.06 * P[i] + from[0], Math.max(P[i + 1], end) + from[1], 1.06 * P[i + 2] + from[2]);
    this.shell[on] = Float64Array.from([...this.shell[on], ...more]);
  }
  /** How far a stub lies straight on the limb before it, 0: as planned (it is held up), 1: it drags along. */
  private straight = 0;
  /** From lying to pulling itself along with the arms: `intent` moves it then, at up to about 0.7 m/s. */
  crawl() {
    if (this.mode !== 'fall' || this.dead) return;
    const b = this.body, i = this.intent, dx = b.X[6] - this.hip[0], dz = b.X[8] - this.hip[2];
    b.wake();
    this.snapQ.set(b.Q); this.wayOver = undefined;
    for (let k = 0; k < 3; k++) this.snapHip[k] = this.hip[k];
    i.x = this.hip[0]; i.z = this.hip[2]; i.vx = i.vz = 0;
    if (Math.hypot(dx, dz) > 0.05) i.yaw = Math.atan2(dx, dz);
    this.arms.start(i);
    this.enter('crawl');
  }
  private enter(mode: Mode) {
    this.from.set(this.plan);
    this.mode = mode;
    this.since = 0;
    if (mode === 'fall') this.crawlingFromBirth = false;
    if (mode === 'rise' || mode === 'crawl') this.anew = true;
    this.room = 0;
    // What the clothes asked for while it stood is no use later: it would come back all at once.
    if (mode !== 'up') for (const w of [...this.aside.way, ...this.aside.soft]) w[0] = w[1] = 0;
    if (mode !== 'up') this.hem.forget();
    // A crawl goes on from the arms as they were drawn lying, kept out of the ground, not from where the body has them.
    if (mode === 'crawl') for (let b = B.arm[0]; b < 10; b++) this.was.set(this.before.subarray(b * 4, b * 4 + 4), b * 8);
  }
  /**
   * Far away: it stands and walks by the plan alone, a third of the cost. Whoever is hit, pulled, strikes, falls or gets up has a body,
   * and keeps it for a moment after that. May be changed at any time.
   */
  far = false;
  /** It goes by the plan alone just now. */
  get light() { return this.ghost; }
  /** Seconds the body is still wanted. */
  private wanted = 0;
  private lain = 0;
  private ghost = false;
  /** Seconds since the legs let go after tipping over a belly; from 10 on: since they landed. */
  private tipped = 0;
  private freeArms?: Float64Array;
  private freeCurl = 0;
  tick(dt: number) {
    // The final contact adjustment belongs to the drawing. The springs and the next
    // strike start from the underlying motion, without feeding that adjustment back.
    if (this.freeArms) {
      this.shown.set(this.freeArms, 16);
      this.fingers[0] = this.freeCurl;
      this.skin.write(this.shown, this.hip, this.solved.collar, this.toe, this.fingers);
      this.freeArms = undefined;
    }
    if (this.unlifted) {
      this.shown.set(this.unlifted, 28);
      this.skin.write(this.shown, this.hip, this.solved.collar, this.toe, this.fingers);
      this.unlifted = undefined;
    }
    this.time += dt;
    this.since += dt;
    // Asleep: nothing moves, nothing costs. A hit, a pull or `rise` wakes it.
    if (this.slept && this.body.asleep && this.mode === 'fall') return this.roll(dt);
    if (this.actor.name || this.mode !== 'up') this.wanted = 1.2;
    else if (this.wanted > 0) this.wanted -= dt;
    if (this.far && this.wanted <= 0 && this.mode === 'up' && this.control === 1 && this.legs && !this.body.pulls.length && (this.ghost || this.onPlan())) return this.cheap(dt);
    if (this.ghost) this.embody();
    this.moods(dt);
    this.follow(dt);
    this.muscles(dt);
    this.lain = clamp(this.lain + (this.mode === 'up' ? -dt : this.mode === 'rise' ? 0 : dt) / 0.7, 0, 1);
    this.body.lie(this.lain, this.dead, this.sheet.neck, this.dead && this.mode === 'fall' ? ease(0.5, 2.4, this.since) : 0, this.dead && this.mode === 'fall' ? 15 * ease(2.2, 4.5, this.since) : 0);
    this.settle(dt);
    this.body.step(dt);
    this.draw(dt);
  }
  /** What it wants and feels, up to the solved plan. */
  private moods(dt: number) {
    const { feel, intent: i } = this, own = i.stagger;
    i.stagger = Math.max(own, feel.stagger);
    this.think(dt);
    i.stagger = own;
    feel.stagger = Math.max(0, feel.stagger - dt * 1.5); feel.pain = Math.max(0, feel.pain - dt * 0.7); feel.effort = Math.max(this.actor.effort, feel.effort - dt * 1.5);
    for (const f of this.flinches) f.age += dt;
    for (const r of this.reels) r.age += dt;
    let worst = 0;
    for (const w of this.wounds) { w.age += dt; worst = Math.max(worst, w.deep); }
    // It goes on hurting: the face never quite forgets.
    if (worst) feel.pain = Math.max(feel.pain, 0.4 * worst);
    while (this.reels.length && this.reels[0].age > 1.5) this.reels.shift();
    while (this.flinches.length && this.flinches[0].age > 2.8) this.flinches.shift();
  }
  /** Is the body where the plan has it? Only then may the plan take over, or the figure would jump. */
  private onPlan() {
    const { body: b, solved: s } = this, h = this.s.at[0][1], c = s.at[0];
    return this.lock > 0.95 && this.astray < 0.05 && Math.hypot(this.skin.hip[0] - c[0], this.skin.hip[1] - c[1], this.skin.hip[2] - c[2]) < 0.05 * h && b.gap() < 0.02 * h;
  }
  /** One tick of a far figure. */
  private cheap(dt: number) {
    const { solved, shown, hip, plan } = this;
    if (!this.ghost) {
      this.ghost = true; this.lock = this.parting = 1;
      // What the body had made of the plan fades out, it does not end.
      for (let b = 0; b < N; b++) this.rest.set(qmul(q, shown.subarray(b * 4, b * 4 + 4), [-solved.Q[b][0], -solved.Q[b][1], -solved.Q[b][2], solved.Q[b][3]]), b * 4);
      for (let k = 0; k < 3; k++) this.restHip[k] = hip[k] - solved.at[0][k];
    }
    this.moods(dt);
    for (let b = 0; b < N; b++) if (this.power[b] < 1) this.power[b] = Math.min(1, this.power[b] + 0.24 * dt);
    for (let k = 0; k < 4; k++) for (let b = 0; b < N; b++) shown[b * 4 + k] = solved.Q[b][k];
    for (let k = 0; k < 3; k++) hip[k] = solved.at[0][k];
    if ((this.parting -= dt / 0.2) > 0) {
      const k = this.parting * this.parting * (3 - 2 * this.parting);
      for (let b = 0; b < N; b++) shown.set(qmul(q, qslerp(q, [0, 0, 0, 1], this.rest.subarray(b * 4, b * 4 + 4), k), solved.Q[b]), b * 4);
      for (let i = 0; i < 3; i++) hip[i] += this.restHip[i] * k;
    }
    for (const a of [0, 1]) { this.toe[a] = plan[P.leg[a] + L.toe]; this.fingers[a] = Math.max(plan[P.curl + a], a && this.actor.tool !== tools.none ? 0.85 : 0); }
    this.astray = 0;
    solved.centres(this.body.X, this.body.Q);
    this.skin.write(shown, hip, solved.collar, this.toe, this.fingers);
    this.closeFists();
    this.carried.tick(dt);
  }
  /** How much is left, 1 to 0, of the way the body differed from the plan when it went. */
  private parting = 0;
  private readonly rest = new Float64Array(N * 4); private readonly restHip = [0, 0, 0];
  /** Gives a far figure its body back, where the plan has it and as fast as it goes. */
  private embody() {
    this.wanted = 1.2;
    if (!this.ghost) return;
    const b = this.body, i = this.intent;
    this.ghost = this.fresh = false;
    this.solved.centres(b.TX, b.TQ);
    for (let k = 0; k < N; k++) { b.TV[k * 3] = i.vx; b.TV[k * 3 + 1] = 0; b.TV[k * 3 + 2] = i.vz; }
    b.TW.fill(0);
    b.settle();
    this.lastX.set(b.TX); this.lastQ.set(b.TQ);
    // Whatever is bounded by the step before has to know that step.
    for (let i = 0; i < N; i++) for (const o of [0, 4]) this.was.set(this.shown.subarray(i * 4, i * 4 + 4), i * 8 + o);
    this.before.set(this.shown);
    for (const i of [0, 1]) { const a = b.bend(B.hand[i], this.shown); for (let c = 0; c < 3; c++) this.wrist[i][c] = a[c]; }
    b.wake();
  }
  private readonly reels: Reel[] = [];
  private readonly rowing = [0, 0];
  private luck = 0;
  /** 0 to 1, the same again for the same seed and the same history. */
  private chance() {
    this.luck = (this.luck + 1) | 0;
    const x = Math.sin((this.seed * 127.1 + this.luck * 311.7) % 6283) * 43758.5453;
    return x - Math.floor(x);
  }
  /** Both arms are there. */
  private armed() { return B.arm.every(a => this.body.alive[a] && this.body.alive[a + 1] && this.body.alive[a + 2]); }
  private think(dt: number) {
    if (this.mode !== 'up') this.hold?.step(dt, false, this.intent, this.gait, this.busy);
    const { plan, live, solved } = this, stick = !!this.actor.tool.stick;
    // The right hand carries it; the left one takes hold for a blow, and of what is carried low in both.
    for (const i of [0, 1]) this.body.hold(i, (solved.sticks[i] = stick && (i === 1 || !!this.actor.name || this.grip.on > 0)));
    if (this.mode === 'up') {
      this.control += (1 - this.control) * follow(12, dt);
      if (this.control > 0.995) this.control = 1;
      const { actor, gait } = this;
      actor.ground = (gait.feet[0].y + gait.feet[1].y) / 2;
      actor.step(dt, this.intent, gait, live);
      this.hold?.step(dt, !actor.name && this.armed(), this.intent, gait, this.busy);
      gait.settling = !!this.repose?.rest?.place;
      gait.update(dt, this.intent, live, !!actor.name || !!this.hold);
      // Something small in the hand is carried a little ahead of the thigh and away from it.
      const small = this.weapon && !this.hold && !gait.carry;
      if (small || this.ready > 1e-3) {
        const o = P.arm[1], k = (this.ready += ((small ? 1 : 0) - this.ready) * follow(8, dt));
        live[o + A.swing] *= 1 - 0.45 * k; live[o + A.out] += 0.22 * k; live[o + A.elbow] += 0.6 * k * (1 - 1.3 * gait.run);
      }
      // Before a swing nothing is known of the arms.
      if (!actor.striking) solved.forget();
      solved.steady = actor.striking;
      plan.set(live);
      if (this.guard && !this.weapon && !this.sheet.unharmed) actor.raise(plan, this.guard);
      actor.land(live, plan, this.intent);
      actor.approach(plan, this.intent);
      if (this.transfer) {
        const { start, x, z } = this.transfer, left = 1 - ease(0, 0.14, this.time - start);
        plan[P.hip] += x * left; plan[P.hip + 2] += z * left;
        if (!left) this.transfer = undefined;
      }
      if (gait.gone !== undefined) {
        // On one leg nobody bends as far into a blow as on two: it would lie in the air.
        const bow = plan[P.pitch] + plan[P.belly] + plan[P.chest], k = bow > 0.6 ? (0.6 + 0.35 * Math.tanh((bow - 0.6) / 0.35)) / bow : 1;
        for (const at of [P.pitch, P.belly, P.chest]) plan[at] *= k;
      }
      // Just got up, arms are still coming down on their own: on top of that a hand is led aside at half the pace.
      const early = this.since === this.time ? 1 : 0.5 + 0.5 * ease(0.1, 0.4, this.since);
      // A hanging hand keeps off the own clothes; one that is put somewhere, strikes or holds a gun with the other has its own way.
      for (const a of [0, 1]) if (this.body.alive[B.hand[a]]) {
        if (this.since > dt || (this.since === this.time && this.time > 1.5 * dt)) { this.aside.look(a, this.shown, this.skin.place, this.fingers[a], dt); this.aside.sleeve(a, this.shown, this.skin.place); }
        this.aside.write(plan, a, (1 - clamp(plan[P.arm[a] + A.reach], 0, 1)) * (actor.name ? 0 : 1), this.intent.yaw, clamp(Math.hypot(this.intent.vx, this.intent.vz) / 0.5, 0, 1), gait.run, !this.sheet.undead, dt * early);
        this.hem.write(plan, a, Math.min(this.aside.way[a][0] - 0.49, this.aside.way[a][1] - 0.44) > 0 ? this.aside.deep[a] : -1, (1 - clamp(plan[P.arm[a] + A.reach], 0, 1)) * (actor.name ? 0 : 1), !!gait.habit.name && !gait.run && this.since > 0.1 && Math.hypot(this.intent.vx, this.intent.vz) < 0.05, this.intent.yaw, this.shown, this.skin.place, this.fingers[a], dt);
      }
      this.repose?.write(plan, dt, this.intent, gait, this.busy, solved, !actor.name && !this.hold && !this.wounds.length);
      this.body.laid = this.repose?.laid;
      // The hand that goes to a shot head goes there at once: only the other arm rows for balance.
      const head = this.wounds.find(w => w.body === B.head && w.age < 2), nurse = head ? freeHand(B.head, this.busy, this.body.alive) : -1;
      for (let i = 0; i < 2; i++) this.rowing[i] = i === nurse ? 1 : this.busy[i];
      for (const r of this.reels) reel(plan, r, this.rowing, this.gait.leg);
      for (const f of this.flinches) flinch(plan, this.s, f, this.shown, solved.at, this.busy, this.gait.leg, this.body.alive);
      if (this.wounds.length) suffer(plan, this.s, this.wounds, this.shown, solved.at, this.busy, this.body.alive, gait.run, gait.leg, this.pressing);
      this.hold?.write(plan, this.intent, dt);
      this.carried.write(plan, dt);
      if (this.guard && !this.weapon && !actor.name && this.intent.look) {
        const ready = this.guard * (1 - ease(0.1, 1.2, Math.hypot(this.intent.vx, this.intent.vz)));
        const sway = this.time * 6;
        plan[P.hip + 1] -= ready * (0.046 + 0.012 * Math.sin(sway * 2));
        plan[P.belly] += 0.09 * ready;
        plan[P.chest + 1] += 0.067 * ready * Math.cos(sway);
      }
      this.pressure?.(plan);
      this.entering = this.entry ? enter(plan, this.intent, gait.leg, this.entry.step, this.entry.now) : 0;
      this.aim();
      actor.punch(solved);
      this.swing(dt);
      this.grip.step(solved, dt, actor.inBoth && this.armed() && !this.loose && !this.wounds.length && !this.sheet.carries && (!actor.name || actor.twoHanded || actor.home > 0), actor.second, actor.tool.second, !!actor.name && actor.t <= actor.hitAt);
      actor.touch(solved, this.time - this.armAt < 0.05 ? this.lastArm : undefined);
      this.quiet();
      return;
    }
    solved.steady = false;
    if (this.mode === 'fall') {
      this.control = Math.max(0, this.control - dt / 0.13);
      // The dead lose their strength within half a second, the living keep some.
      this.limp += ((this.dead ? 0.3 * (1 - ease(0.35, 0.8, this.since)) : mix(0.55, 0.02, this.swept ? ease(0.15, 0.2, this.since) : ease(0.45, 0.95, this.since))) - this.limp) * follow(this.dead ? 6 : this.swept ? 20 : 5, dt);
      const p = live;
      p.set(this.from);
      fallPose(p, this.fallTo[0], this.fallTo[1], this.since + (this.swept ? 0.2 : 0), this.dead ? 0.08 : 1, this.seed, this.sheet.flail, this.folds ? 1 : this.faint, this.sheet.tuck, this.folds ? this.gives.lead : 0, this.folds ? this.gives.arm : -1);
      if (this.swept && this.since < 0.4) {
        // The legs draw up instead of bearing it, and it goes down faster than by its weight alone, from whatever pose: there is no time to lose.
        for (const l of P.leg) { p[l + L.lift] = 1.25; p[l + L.knee] = 1.3; }
        if (this.gap(B.hip) > 0.015 * this.s.height) for (let i = 0; i < N; i++) this.body.V[i * 3 + 1] -= 14 * dt;
      }
      if (this.folds && this.since < 0.4) {
        const w = 1 - ease(0.3, 0.4, this.since);
        if (this.gap(B.hip) > 0.015 * this.s.height) for (let i = 0; i < 10; i++) this.body.V[i * 3 + 1] -= 6 * this.gives.sinks * dt * w;
      }
      for (const o of P.arm) p[o + A.out] += this.aside.rest;
      // Hips alone are no seat: whatever still stands on them goes over, also over an arm it is propped on.
      if (!this.body.alive[B.leg[0]] && !this.body.alive[B.leg[1]] && !this.body.asleep) this.pitch(45 * dt * ease(0.35, 0.6, qrot([0, 0, 0], this.body.Q.subarray(B.belly * 4, B.belly * 4 + 4), [0, 1, 0])[1]));
      if (this.dead) this.across = lastPose(p, this.fallTo[0], this.fallTo[1], this.since, this.fate, this.s.rocks);
      mixPose(plan, this.from, p, ease(0, this.swept ? 0.08 : 0.16, this.since));
      this.aim();
      if (this.dead) this.yield();
      return;
    }
    if (this.mode === 'crawl') {
      // Only a fallen body has to turn over before it can reach.
      const w = this.crawlingFromBirth ? 1 : ease(0, 0.9, this.since);
      this.control = Math.max(0.05, w);
      if (this.since > 0.1) [4, 7, 10, 13, 0].forEach((b, k) => (this.arms.roots[k] = Array.from(this.joint.subarray(b * 3, b * 3 + 3))));
      for (const a of [0, 1]) this.arms.ankles[a] = Array.from(this.joint.subarray(B.foot[a] * 3, B.foot[a] * 3 + 3));
      for (const a of [0, 1]) this.arms.high[a] = this.joint[B.hand[a] * 3 + 1];
      for (const a of [0, 1]) this.arms.tipped[a] = this.arms.hands[a].swing || this.since < 1.6 ? 0 : this.joint[B.hand[a] * 3 + 1] - this.arms.hands[a].at[1] - this.arms.palm[a];
      this.arms.chest = Math.asin(clamp(1 - 2 * (this.drawn[8] ** 2 + this.drawn[10] ** 2), -1, 1));
      this.low.before(dt);
      this.arms.update(dt, this.intent, plan, this.body.alive);
      this.low.write(plan, this.intent, this.drawn.subarray(B.hand[Math.max(0, this.low.hand)] * 4));
      this.aim();
      if (w < 1) this.outOf(w);
      return;
    }
    const r = this.rising!, t = this.since, k = this.way();
    this.control = ease(0, r.prone ? 0.2 : 0.1, k);
    r.keys.sample(t, plan);
    if (this.went[0] || this.went[1]) shiftPose(plan, this.went[0], this.went[1]);
    this.roomy(plan, dt);
    if (r.prone) this.leansOver(plan, dt);
    // Whoever gets up has no time for a habit.
    this.gait.still = 0;
    this.gait.update(dt, this.intent, live);
    if (k > 0.75) {
      // Make room for broad hands as they leave the ground, before the standing pose takes over.
      if (this.heavy) for (const a of [0, 1]) if (this.body.alive[B.hand[a]]) {
        this.aside.look(a, this.shown, this.skin.place, this.fingers[a], dt);
        this.aside.write(live, a, 1, this.intent.yaw, 0, 0, !this.sheet.undead, dt);
      }
      finishRise(plan, live, k, r.prone);
    }
    solved.props = k < 0.75;
    this.aim();
    // From the pose it really lies in.
    const w = ease(0, 0.24, k), palms = B.hand.map((_, i) => Array.from(plan.subarray(P.arm[i] + A.turn, P.arm[i] + A.turn + 4)));
    if (w < 1) this.outOf(w);
    if (!r.prone) this.props(w, palms);
    solved.props = false;
    if (k >= 1) this.enter('up');
  }
  /** How far it bows over its hands beyond the way up. */
  private bowed = 0;
  /** Getting up from the front, the chest bows until the hands that carry reach the ground with the arms this body has: folded legs and clothes hold its hip higher than the way up can know. */
  private leansOver(p: Pose, dt: number) {
    const { s, solved, body } = this, arm = s.upper + s.fore, trunk = s.at[2][1] - s.at[0][1];
    let short = -Infinity;
    for (const i of [0, 1]) {
      const o = P.arm[i], at = solved.at[B.arm[i]], sure = p[o + A.reach] * p[o + A.hold];
      if (sure < 0.9 || !body.alive[B.hand[i]] || !body.alive[B.fore[i]] || !body.alive[B.arm[i]]) continue;
      short = Math.max(short, Math.hypot(p[o + A.hand] - at[0], p[o + A.hand + 1] - at[1], p[o + A.hand + 2] - at[2]) - 0.99 * arm);
    }
    this.bowed = clamp(this.bowed + clamp(short === -Infinity ? -this.bowed * follow(11, dt) : (short / trunk) * follow(12, dt), -5 * dt, 4.5 * dt), 0, 1);
    p[P.pitch] += this.bowed; p[P.head + 1] -= 0.4 * this.bowed;
  }
  private readonly lastArm = new Float64Array(24);
  private armAt = -1;
  /** An arm asked to go straight through its own shoulder turns over in one tick: here it takes the time it needs. */
  /** Solves the plan, and keeps in mind which way the head is turned. */
  private aim() {
    const { solved } = this;
    solved.solve(this.plan);
    qrel(q, solved.Q[B.chest], solved.Q[B.head]);
    solved.facing = 2 * Math.atan2(q[1] * Math.sign(q[3] || 1), Math.abs(q[3]));
  }
  /**
   * A blow swings the arm joint by joint: in equal steps to the pose in which it will land, as the trial found it, and no joint faster than an
   * arm turns. What is asked of the hand alone lets the elbow or the shoulder flip over near the straight arm. At the hit it is the pose that lands.
   */
  /** Both arms, left first: each joint as bend, spread and roll against the one before, how far it turned in the last tick, and the swing of the elbow. */
  private readonly swings = [0, 1].map(() => ({ at: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], whirl: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], about: 0 }));
  private swinging = false;
  private swing(dt: number) {
    const { solved, lastArm: o, actor } = this, [left, right] = this.swings, steps = actor.meets ? Math.round(actor.toHit / dt) : -1, a = B.arm[1], l = B.arm[0];
    if (!actor.striking || this.time - this.armAt >= 0.05) return void (this.swinging = false);
    const last = (b: number) => Array.from(o.subarray((b - 4) * 4, (b - 3) * 4)), now = (b: number) => qrel([0, 0, 0, 1], solved.Q[parentOf[b]], solved.Q[b]) as number[];
    const numbers = (b: number, turn: (b: number, k: number) => number[]) => [0, 1, 2].map(k => solved.numbers(b + k, turn(b + k, k), [0, 0, 0]));
    if (!this.swinging) for (const i of [0, 1]) { const arm = this.swings[i]; for (const w of arm.whirl) w.fill(0); arm.about = 0; arm.at = numbers(B.arm[i], last); }
    this.swinging = true;
    const hand = B.hand[1], other = B.hand[0], was = Array.from(solved.Q[hand]), at = Array.from(solved.at[hand]), brief = clamp(actor.hitAt / 0.5, 0.6, 1), sure = steps >= 0 ? 1 - ease(10 * brief, 20 * brief, steps) : 0;
    let asked = numbers(a, now);
    let hit: number[][] | undefined;
    if (actor.meets && steps < 0) {
      // The swing goes on, joint by joint as it came, to where it ends.
      const end = actor.beyond(this.intent, this.live), back = 1 - actor.through;
      asked = asked.map((p, k) => p.map((x, c) => mix(end[k][c], x, back)));
      // Home it goes joint by joint to how the arm carries the stick. Asked of the hand alone the shoulder may stay at its limit, and the stick would whirl round when the hand lets go of its way.
      const home = actor.home, r = P.arm[1], live = this.live;
      if (home > 0) {
        const m = [0, 1, 2].map(k => solved.allows(a + k)), rest = [[-live[r + A.swing], -live[r + A.out], -live[r + A.twist]], [-live[r + A.elbow], 0, 0], [live[r + A.cock], -live[r + A.wrist], -live[r + A.roll]]];
        asked = asked.map((p, k) => p.map((x, c) => mix(x, clamp(rest[k][c], m[k][2 * c], m[k][2 * c + 1]), home)));
      }
    }
    if (actor.meets) actor.arc(this.intent, this.live, right.at);
    if (sure > 0) { const pose = actor.lands(steps === 0); hit = numbers(a, (_, k) => pose[k]); }
    const before = right.at.map(p => p.slice());
    const half = Math.floor(actor.hitAt / dt / 2 + 0.01), up = hit && steps >= half ? actor.raised(this.intent, this.live, right.at) : undefined;
    this.turnTo(1, asked, dt, sure, up ? steps - half : steps, up ?? hit);
    if (steps !== 0 && actor.duck(ease(1.2, 0, steps) * (actor.toHit > 0 ? 1 : 0))) {
      // Out of the way no faster than an arm turns, and it goes on as it really went, not into what it was led round.
      const most = 0.4 * 60 * dt, held = (w: number[]) => { const n = Math.hypot(...w); return n > most ? w.map(x => (x * most) / n) : w; };
      right.at = numbers(a, now).map((to, k) => held(to.map((x, c) => x - right.at[k][c])).map((x, c) => x + right.at[k][c]));
      right.whirl = right.at.map((p, k) => held(p.map((x, c) => x - before[k][c])));
      for (let k = 0; k < 3; k++) qmul(solved.Q[a + k], solved.Q[parentOf[a + k]], swingTwist([0, 0, 0, 1], right.at[k][0], right.at[k][1], right.at[k][2]));
      solved.stack();
    }
    const n = actor.second;
    if (n > 0) {
      // The other hand stays where it is on the handle.
      const turn = qmul([0, 0, 0, 1], solved.Q[hand], qrel([0, 0, 0, 1], was, solved.Q[other])), way = qrot([0, 0, 0], solved.Q[hand], qrot([0, 0, 0], qconj([0, 0, 0, 1], was), [0, 1, 2].map(c => solved.at[other][c] - at[c]))), e = solved.at[l + 1], h = solved.at[l];
      left.about = solved.bring(0, way.map((x, c) => x + solved.at[hand][c]), turn, [0, 1, 2].map(c => e[c] - h[c]), left.about, n, qmul([0, 0, 0, 1], solved.Q[parentOf[l]], last(l)));
    } else left.about = 0;
    this.turnTo(0, numbers(l, now), dt, 0, -1);
  }
  /**
   * Arm i towards the joints `asked`, and by `sure` in equal steps to those of the `hit`. Each joint moves within the box of what it allows, where a
   * straight way is never barred.
   */
  private turnTo(i: number, asked: number[][], dt: number, sure: number, steps: number, hit = asked) {
    const { solved } = this, { at, whirl } = this.swings[i], a = B.arm[i], most = 0.4 * 60 * dt, gain = 0.2 * 3600 * dt * dt;
    for (let k = 0; k < 3; k++) {
      // A joint speeds up, slows down and turns round within its strength, and arrives without shooting past; the hit is never missed for that.
      const w = whirl[k], p = at[k], way = asked[k].map((x, c) => x - p[c]), l = Math.hypot(...way), slow = l > 1e-9 ? Math.min(1, most / l, Math.sqrt(2 * gain * l) / l) : 1, more = w.map((x, c) => mix(way[c] * slow, (hit[k][c] - p[c]) / Math.max(1, steps + 1), sure) - x), m = Math.hypot(...more), cap = steps === 0 ? 1 : Math.min(1, mix(gain, 9, sure) / (m || 1));
      for (let c = 0; c < 3; c++) { w[c] += more[c] * cap; p[c] += w[c]; }
      rounded(p);
      qmul(solved.Q[a + k], solved.Q[parentOf[a + k]], swingTwist([0, 0, 0, 1], p[0], p[1], p[2]));
      // What the last moment put right is no swing to go on with.
      const fast = Math.hypot(...w);
      if (steps === 0 && fast > most) for (let c = 0; c < 3; c++) w[c] *= most / fast;
    }
    solved.stack();
  }
  private quiet() {
    const { solved, lastArm: o } = this, on = this.time - this.armAt < 0.05 && !this.actor.exact, most = 0.7, near = Math.cos(most / 2);
    let late = false;
    this.armAt = this.time;
    for (const a of B.arm) {
      let own = false;
      for (let b = a; b < a + 3; b++) {
        const r = (b - 4) * 4;
        qrel(q, solved.Q[parentOf[b]], solved.Q[b]);
        const dot = Math.abs(q[0] * o[r] + q[1] * o[r + 1] + q[2] * o[r + 2] + q[3] * o[r + 3]);
        if (on && dot < near) { own = true; qslerp(q, o.subarray(r, r + 4) as never, q, most / (2 * Math.acos(dot))); }
        for (let k = 0; k < 4; k++) o[r + k] = q[k];
      }
      if (!own) continue;
      late = true;
      for (let b = a; b < a + 3; b++) qmul(solved.Q[b], solved.Q[parentOf[b]], o.subarray((b - 4) * 4, (b - 4) * 4 + 4) as never);
    }
    if (late) solved.stack();
  }
  /** From the pose it really lies in towards the plan, joint by joint, so that no limb takes a way it cannot go. */
  private outOf(w: number) {
    const { solved } = this;
    for (let b = N - 1; b > 0; b--) {
      const p = parentOf[b];
      qrel(solved.Q[b], solved.Q[p], solved.Q[b]);
      qslerp(solved.Q[b], qrel(q, this.snapQ.subarray(p * 4, p * 4 + 4), this.snapQ.subarray(b * 4, b * 4 + 4)), solved.Q[b], w);
    }
    // Half a turn away both ways round are as short, and a hair decides: the way chosen at first is kept, or the body is thrown to its other side.
    const from = this.snapQ, to = solved.Q[0], way = this.wayOver, dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const sign = dot(way ?? from, to) < 0 ? -1 : 1, goal = to.map(n => n * sign), c = clamp(dot(from, goal), -1, 1);
    this.wayOver = goal;
    if (c > -0.7) {
      const all = Math.acos(c), sin = Math.sin(all), m = sin < 1e-4 ? 1 - w : Math.sin((1 - w) * all) / sin, n = sin < 1e-4 ? w : Math.sin(w * all) / sin;
      for (let k = 0; k < 4; k++) to[k] = from[k] * m + goal[k] * n;
      const l = Math.hypot(...to);
      for (let k = 0; k < 4; k++) to[k] /= l;
    } else qslerp(to, from.subarray(0, 4), to, w);
    for (let b = 1; b < N; b++) qmul(solved.Q[b], solved.Q[parentOf[b]], solved.Q[b]);
    for (let c = 0; c < 3; c++) solved.at[0][c] = mix(this.snapHip[c], solved.at[0][c], w);
    solved.stack();
  }
  /**
   * Getting up from the back, a hand that carries, or goes to where it will, slides there over the ground, and its arm comes along: joint by
   * joint it would swing through the air. `w`: how far the figure is out of the pose it lay in.
   */
  private props(w: number, palms: number[][]) {
    const { solved, plan, snapQ, s, body } = this;
    for (const i of [0, 1]) {
      const b = B.arm[i], e = B.hand[i], o = P.arm[i], hand = [0, 0, 0], elbow = [0, 0, 0], sure = ease(0.3, 1, plan[o + A.reach] * plan[o + A.hold]), lay = this.snapHand[i];
      if (sure <= 0 || !body.alive[b] || !body.alive[b + 1] || !body.alive[e]) { this.swung[i] = 0; for (const j of [0, 1]) for (let c = 0; c < 4; c++) this.leant[i][j * 4 + c] = solved.Q[b + j][c]; continue; }
      qrot(elbow, snapQ.subarray(b * 4, b * 4 + 4), [0, 0, -1]);
      for (let c = 0; c < 3; c++) { hand[c] = mix(lay[c], plan[o + A.hand + c], w); elbow[c] = mix(elbow[c], plan[o + A.elbowTo + c], w); }
      hand[1] = Math.max(hand[1], this.world.top(hand[0], hand[2], hand[1] + 0.1 * s.height) + 0.5 * s.radius[e]);
      this.swung[i] = solved.bring(i, hand, qslerp([0, 0, 0, 1], snapQ.subarray(e * 4, e * 4 + 4), palms[i], w), elbow, this.swung[i], sure, this.was.subarray(b * 8 + 4, b * 8 + 8));
      // At a limit of the shoulder the nearest turn may lie on its other side from one step to the next: the arm takes its time to get there.
      const kept = this.leant[i], far = [0, 1].map(j => { const o = solved.Q[b + j]; return 2 * Math.acos(Math.min(1, Math.abs([0, 1, 2, 3].reduce((r, c) => r + o[c] * kept[j * 4 + c], 0)))); }), late = Math.max(...far) > 0.2 ? 0.2 / Math.max(...far) : 1;
      if (late < 1) { for (const j of [0, 1]) qslerp(solved.Q[b + j], kept.subarray(j * 4, j * 4 + 4), solved.Q[b + j], late); solved.put(b + 1); solved.put(e); }
      for (const j of [0, 1]) for (let c = 0; c < 4; c++) kept[j * 4 + c] = solved.Q[b + j][c];
    }
  }
  /** The carrying arms as planned last. */
  private readonly leant = [new Float64Array(8), new Float64Array(8)];
  /** No heel into the seat: the hip rises until both knees have room to bend. */
  private roomy(p: Pose, dt: number) {
    const { s } = this, least = 0.45 * (s.thigh + s.shin);
    qeuler(q, p[P.yaw], p[P.pitch], p[P.roll]);
    let up = 0;
    for (const i of [0, 1]) {
      qrot(v, q, s.offset[B.leg[i]]);
      const o = P.leg[i] + L.ankle, x = p[P.hip] + v[0] - p[o], y = p[P.hip + 1] + v[1] - p[o + 1], z = p[P.hip + 2] + v[2] - p[o + 2], flat = x * x + z * z;
      if (flat + y * y < least * least) up = Math.max(up, Math.sqrt(least * least - flat) - y);
      // Nor a knee into the ground: feet drawn in under a low hip would press it down.
      const l = P.leg[i] + L.kneeTo, kx = p[l], ky = p[l + 1], kz = p[l + 2], from = p[P.hip + 1] + v[1], floor = this.world.top(p[o], p[o + 2], p[o + 1] + 0.3) + s.radius[B.shin[i]] * 0.8;
      let lacks = 0;
      for (let n = 0; n < 12; n++) {
        const rise = (n / 12) * s.thigh, dy = -(y + rise), d = Math.min(Math.sqrt(flat + dy * dy), (s.thigh + s.shin) * 0.999) || 1e-6, ux = -x / d, uy = dy / d, uz = -z / d;
        const along = clamp((s.thigh ** 2 - s.shin ** 2 + d * d) / (2 * d), -s.thigh, s.thigh), out = Math.sqrt(s.thigh ** 2 - along * along), dot = kx * ux + ky * uy + kz * uz, sx = kx - ux * dot, sy = ky - uy * dot, sz = kz - uz * dot;
        // Between two tries it is as high as it just has to be: in whole steps the hip would drop by one of them in a tick, and a straight arm fold.
        const room = from + rise + along * uy + (out * sy) / (Math.hypot(sx, sy, sz) || 1) - floor;
        if (room >= 0 || n === 11) { up = Math.max(up, n && room > 0 ? rise - (s.thigh / 12) * (room / (room - lacks)) : rise); break; }
        lacks = room;
      }
    }
    up *= ease(0.02, 0.2, this.way());
    // The need can appear from one tick to the next, the hip cannot.
    const most = 2.6 * (s.thigh + s.shin) * dt;
    p[P.hip + 1] += this.room += clamp(up - this.room, -most, most);
  }
  private room = 0;
  /** How far the seat of the thighs lifts a lying trunk. */
  private seat = 0;
  /** Hands the plan to the body, with its speed, and gives the body the plan's own acceleration. */
  private follow(dt: number) {
    const b = this.body, { TX, TQ, TV, TW } = b;
    this.solved.centres(TX, TQ);
    if (this.fresh || this.anew) { this.lastX.set(TX); this.lastQ.set(TQ); }
    for (let i = 0; i < N; i++) {
      const o = i * 3, r = i * 4;
      // Arms and head may lag behind: that is the overlap an animator would draw.
      const own = this.control * (i === B.head || (i >= 4 && i < 10) ? 1 - this.sheet.loose * 0.5 * (1 - (i === B.head ? this.actor.effort : i < 7 ? this.busy[0] : this.busy[1])) : 1);
      qlog(e, qmul(q, TQ.subarray(r, r + 4), [-this.lastQ[r], -this.lastQ[r + 1], -this.lastQ[r + 2], this.lastQ[r + 3]]));
      for (let k = 0; k < 3; k++) {
        const nv = (TX[o + k] - this.lastX[o + k]) / dt, nw = e[k] / dt;
        if (!this.fresh && !this.anew) { b.V[o + k] += (nv - TV[o + k]) * own; b.W[o + k] += (nw - TW[o + k]) * own; }
        TV[o + k] = nv; TW[o + k] = nw;
      }
    }
    this.lastX.set(TX); this.lastQ.set(TQ);
    if (this.fresh) b.settle();
    this.fresh = this.anew = false;
  }
  private readonly full = new Float64Array(N);
  private brace = 0;
  /** Left and right leg, left and right arm. */
  private readonly slack = [1, 1, 1, 1];
  private elbows?: number[][];
  private knees?: number[];
  private readonly crook = [0, 0];
  /** The curl of the fingers `shell` was made for. */
  private readonly fist = [-1, -1];
  /** Hands thicker than a quarter of the arm is long: Alphas and giants. */
  private readonly heavy: boolean;
  /** The side a sitting trunk goes down to: 1 its left, -1 its right, 0 undecided. */
  private tips = 0;
  /** Dead: whatever of arm `a` is higher than a hand may lie goes down by its weight, and off the trunk that holds it up: to its own side, or forward from one that lies on its side. */
  private shed(a: number, dt: number) {
    const b = this.body, tall = this.s.height, f = B.fore[a] * 3, h = B.hand[a] * 3, c = B.chest * 3, over = (o: number) => (b.X[o + 1] - this.world.top(b.X[o], b.X[o + 2], b.X[o + 1])) / tall;
    if (b.asleep || !b.alive[B.fore[a]]) return;
    const q = b.Q.subarray(8, 12), side = qrot([0, 0, 0], q, [a ? -1 : 1, 0, 0]), front = qrot([0, 0, 0], q, [0, 0, 1]), lies = ease(0.3, 0.7, Math.hypot(side[0], side[2]));
    // Behind the back or before the chest: it stays on the side where it is.
    const way = (b.X[h] - b.X[c]) * front[0] + (b.X[h + 2] - b.X[c + 2]) * front[2] < -0.8 * this.s.radius[B.chest] ? -1 : 1, x = mix(way * front[0], side[0], lies), z = mix(way * front[2], side[2], lies), l = Math.hypot(x, z) || 1;
    const most = ease(0.13, 0.19, Math.max(over(f), over(h))) * (1 - ease(0.24, 0.32, over(c))) * ease(0.2, 0.35, this.since) * Math.max(1 - ease(2.5, 3.5, this.since), ease(0.21, 0.24, over(h))) * dt
      // It slides off, no faster: pushed on while it is caught under the body, it would throw the whole body up.
      * (1 - ease(4, 6, Math.max(...[f, h].map(o => Math.hypot(b.V[o] - b.V[c], b.V[o + 1] - b.V[c + 1], b.V[o + 2] - b.V[c + 2])))));
    if (most <= 0) return;
    // Every death lays it down another way: the hand more up beside the head or down along the hip.
    const up = qrot([0, 0, 0], q, [0, 1, 0]), n = Math.sin(this.fate * 12.9898 + (30 + a) * 78.233) * 43758.5453, along = 40 * (n - Math.floor(n) - 0.5) * most;
    // A hand still pitched up over a stalled elbow needs room to slide off the body.
    let slide = 35;
    // A folded arm perched high above a rounded trunk can catch while
    // the shoulder rolls underneath it. Help only while the whole forearm
    // is still high and the hand is not already dropping freely.
    if (this.s.rocks && this.lies > 0.25 && b.alive[B.hand[a]] && over(h) > 0.3) {
      const palm = b.over(B.hand[a]), fore = b.over(B.fore[a]);
      slide += 85 * ease(0.25, 0.4, this.lies) * ease(0.26, 0.29, palm / tall)
        * ease(0.19, 0.21, fore / tall) * ease(-0.5, -0.3, b.V[h + 1] / tall)
        * ease(0.04, 0.07, (palm - fore) / tall) * ease(1.4, 1.8, -b.bend(B.fore[a])[0]);
    }
    if (this.lies > 0.6 && b.alive[B.hand[a]]) {
      const palm = b.over(B.hand[a]);
      slide += 18 * ease(-0.3, -0.1, b.V[f + 1]) * ease(0.13, 0.16, palm / tall) * ease(0.035, 0.065, (palm - b.over(B.fore[a])) / tall) * ease(0.6, 1, this.lies);
    }
    for (const o of [f, h]) { b.V[o] += (x / l) * slide * most; b.V[o + 1] -= 48 * most; b.V[o + 2] += (z / l) * slide * most; }
    // Between arm and trunk: what takes the arm aside holds the trunk back, so nothing rolls it over.
    const back = (this.s.mass[B.fore[a]] + this.s.mass[B.hand[a]]) / (this.s.mass[B.chest] + this.s.mass[B.belly] + this.s.mass[B.hip]) * slide * most * (1 - ease(1.6, 2.2, this.since));
    for (const o of [B.chest * 3, B.belly * 3, B.hip * 3]) { b.V[o] -= (x / l) * back; b.V[o + 2] -= (z / l) * back; }
    b.V[h] += up[0] * along; b.V[h + 2] += up[2] * along;
  }
  /**
   * The dead give way, they draw nothing up: every joint's aim bends no further than the joint has fallen into, whichever way. A pull past that
   * would throw a leg up from the ground, or lift the hip where the leg cannot go.
   */
  private yield() {
    const { solved, body } = this;
    // Before it lands, a body falling to its side still buckles: its joints may run ahead of the fall.
    const more = 2 * ease(0.5, 0.95, Math.abs(this.fallTo[1])) * (1 - ease(0.25, 0.4, this.since));
    for (let b = 1; b < N; b++) {
      const own = [...body.bend(b, body.Q)], aim = [...body.bend(b, this.asFlat())];
      for (let c = 0; c < 3; c++) aim[c] = clamp(aim[c], Math.min(0, own[c]) - more, Math.max(0, own[c]) + more);
      this.kin[b] = aim;
    }
    const Q = this.asFlat();
    for (let b = 1; b < N; b++) body.set(b, Q, this.kin[b][0], this.kin[b][1], this.kin[b][2]);
    for (let b = 1; b < N; b++) for (let c = 0; c < 4; c++) solved.Q[b][c] = Q[b * 4 + c];
    solved.stack();
  }
  private readonly kin: number[][] = [];
  /** Seconds the trunk of a dead body has been lying. */
  private lies = 0;
  private landedTurn = 0;
  private trunk?: number;
  /** Once it lies, what a dead body still does it does slowly. In the air again, over an edge or down a step, it falls as things fall. */
  private settle(dt: number) {
    const b = this.body, [x, y, z] = this.skin.place[this.trunk ??= this.s.joints.indexOf('chest')], falls = this.dead && this.mode === 'fall';
    const low = y - this.world.top(x, z, y) < 0.3 * this.s.height, held = b.touch.some(t => t > 0);
    if (falls && !this.lies) this.landedTurn = b.bend(B.head)[2];
    // Bouncing off the ground it does not get up again.
    this.lies = !falls ? 0 : !low ? Math.max(0, this.lies - 4 * dt) : held || b.asleep || this.lies > 0 ? this.lies + dt : 0;
    // The forearm lies and the hand stands up from it: the arm rolls on, further than a sleeve likes.
    for (const i of [0, 1]) if (!falls) b.free[i] = 0; else if (this.lies > 0.6 && b.free[i] < 1 && b.alive[B.hand[i]] && this.gap(B.fore[i]) < 0.02 && this.gap(B.hand[i]) > 0.03) b.free[i] = Math.min(1, b.free[i] + dt / 0.5);
    b.hush = this.lies > 0.02 ? 0.8 * mix(10, 1, ease(0.02, 0.36, this.lies)) : Infinity;
  }
  private heels?: number[];
  private readonly droop = [0, 0];
  /** What was drawn a tick ago. */
  private readonly before = new Float64Array(N * 4);
  private readonly was3 = new Float64Array(N * 3);
  private readonly flatQ = new Float64Array(N * 4);
  private asFlat() { for (let b = 0; b < N; b++) for (let c = 0; c < 4; c++) this.flatQ[b * 4 + c] = this.solved.Q[b][c]; return this.flatQ; }
  /** The arm the last posture lays across the body. */
  private across = 0;
  private muscles(dt: number) {
    const b = this.body, c = this.control, s = this.sheet, w = this.s.total * 9.81, loose = mix(this.limp, 1, c);
    if (!this.full[1]) this.full.set(b.torque);
    // Standing on something at all? Falling, the holds let go.
    const hold = this.mode === 'fall' ? c * c * 0.5 : c, stem = this.mode === 'fall' && !this.swept ? (1 - ease(0.06, 0.3, this.since)) * (this.dead ? 0.35 : 0.6) : 0;
    // A dead limb that is still up after a moment drops by its weight: its last tension goes first. The knee stays as bent as it is, but for falls on the face, where the foot would hang above it.
    if (this.dead && this.mode === 'fall') this.was3.set(b.V);
    if (this.dead && this.mode === 'fall') for (const a of [0, 1]) {
      // Fingers with nothing under them hang down: they open or close, whichever is lower.
      if (b.alive[B.hand[a]] && this.lies > 0.2 && !b.asleep) {
        const now = this.fingers[a], hangs = ease(0.004, 0.015, b.over(B.hand[a]) / this.s.height), low = (curl: number) => b.over(B.hand[a], closed(this.s.hands[a], curl));
        if (hangs > 0) this.droop[a] += clamp((low(Math.max(0, now - 0.1)) - low(Math.min(0.85, now + 0.1))) / 0.004, -1, 1) * 0.8 * dt * hangs;
        this.droop[a] = clamp(this.droop[a], -0.85, 0.85);
      }
      if (b.alive[B.hand[a]]) { b.finger(a, this.fingers[a]); if (this.fingers[a] !== this.fist[a]) { this.fist[a] = this.fingers[a]; this.shell[B.hand[a]] = closed(this.s.hands[a], this.fingers[a]); } }
      const at = (i: number) => (b.X[i * 3 + 1] - this.world.top(b.X[i * 3], b.X[i * 3 + 2], b.X[i * 3 + 1])) / this.s.ankle, up = Math.max(at(B.foot[a]) - 1.1, this.fallTo[0] > 0.5 ? at(B.shin[a]) - 1.4 : 0);
      this.slack[a] = Math.min(this.slack[a], 1 - ease(0, 0.5, up) * ease(0.75, 1.1, this.since));
      const hand = (b.X[B.hand[a] * 3 + 1] - this.world.top(b.X[B.hand[a] * 3], b.X[B.hand[a] * 3 + 2], b.X[B.hand[a] * 3 + 1])) / this.s.radius[B.chest];
      this.slack[2 + a] = Math.min(this.slack[2 + a], 1 - ease(1, 1.8, hand) * ease(0.55, 0.85, this.since));
      // The arm that would come across the body goes limp first, or it is pulled up while the body goes down. And once the trunk lies, an arm that is still high falls beside it.
      if (a === this.across) this.slack[2 + a] = Math.min(this.slack[2 + a], 1 - ease(0.12, 0.35, this.since));
      this.shed(a, dt);
      // Folded to the end, a forearm would lie on top of the upper arm with its palm in the air. And no arm stays balanced on its elbow: the hand pulls it over, the elbow opens on. It may stand on its finger tips as on a post: then the hand slides on outwards.
      const f = B.fore[a] * 3, h = B.hand[a] * 3, [e, w] = (this.elbows ??= ['foreArm', 'hand'].map(n => [0, 1].map(i => this.s.joints.indexOf(n + 'LR'[i])))).map(l => this.skin.place[l[a]]), steep = (w[1] - e[1]) / this.s.fore;
      if (!b.asleep) for (const o of [f, h]) b.V[o + 1] -= 12 * dt * ease(0.1, 0.45, steep) * ease(0.8, 1.4, this.since);
      const ox = w[0] - e[0], oz = w[2] - e[2], ol = Math.hypot(ox, oz) || 1, out = b.asleep ? 0 : 25 * dt * ease(0.1, 0.45, steep) * ease(1.5, 2.2, this.since);
      if (this.heavy && !b.asleep) {
        // A thick arm behind a falling back would end up under it and prop the trunk up, head in the air: it swings out to its own side while it still can.
        const c = b.Q.subarray(8, 12), side = qrot([0, 0, 0], c, [a ? -1 : 1, 0, 0]), front = qrot([0, 0, 0], c, [0, 0, 1]), C = B.chest * 3, wide = this.s.radius[B.chest] + this.s.radius[B.fore[a]], falls = ease(0.1, 0.35, front[1]) * ease(0.25, 0.4, this.since) * (1 - ease(0.1, 0.4, this.lies));
        for (const o of [f, h]) {
          const d = [0, 1, 2].map(i => b.X[o + i] - b.X[C + i]), out = d[0] * side[0] + d[1] * side[1] + d[2] * side[2], on = d[0] * front[0] + d[1] * front[1] + d[2] * front[2];
          const go = 40 * dt * falls * (1 - ease(0.8 * wide, 1.2 * wide, out)) * ease(0, 0.4 * wide, -on);
          for (let i = 0; i < 3; i++) b.V[o + i] += side[i] * go;
        }
      }
      if (this.heavy) {
        // Thick arms across a thick chest stay up there: they fall off it to their own side, or forward from one that lies on its side.
        const c = b.Q.subarray(8, 12), side = qrot([0, 0, 0], c, [a ? -1 : 1, 0, 0]), front = qrot([0, 0, 0], c, [0, 0, 1]), lies = ease(0.3, 0.7, Math.hypot(side[0], side[2]));
        const x = mix(front[0], side[0], lies), z = mix(front[2], side[2], lies), l = Math.hypot(x, z) || 1, off = b.asleep ? 0 : 25 * dt * ease(1.2, 1.5, Math.max(hand, (b.X[f + 1] - this.world.top(b.X[f], b.X[f + 2], b.X[f + 1])) / this.s.radius[B.chest])) * ease(1.2, 1.6, this.since);
        for (const o of [f, h]) { b.V[o] += (x / l) * off; b.V[o + 2] += (z / l) * off; }
      }
      b.V[h] += (ox / ol) * out; b.V[h + 2] += (oz / ol) * out;
      if (!b.asleep && this.since > 2) this.open[a] = Math.max(0.15, this.open[a] - 0.9 * dt * ease(0.3, 0.45, steep));
      if (!b.asleep) this.kept[a] = Math.max(0, this.kept[a] - 2 * dt * Math.max(ease(0.25, 0.4, steep), ease(0.19, 0.22, w[1] / this.s.height)) * ease(1.2, 2, this.since));
      // A forearm that lies props its hand up at the stop of the elbow: it opens until the hand is down.
      if (!b.asleep && b.free[a] > 0) { const gives = 1.5 * dt * b.free[a] * ease(0.006, 0.02, b.over(B.hand[a]) / this.s.height); this.kept[a] = Math.max(0, this.kept[a] - gives); }
      // And no hand hangs in the air: while there is nothing under its skin, the arm holds nothing and its weight takes it down.
      if (!b.asleep && b.alive[B.hand[a]]) this.slack[2 + a] = Math.min(this.slack[2 + a], 1 - ease(0.006, 0.02, b.over(B.hand[a]) / this.s.height) * ease(0.8, 1.2, this.since));
      b.stiffen(B.fore[a], -mix(2.6, this.open[a], ease(0.5, 2.4, this.since)), this.kept[a] > 0 ? -this.kept[a] * ease(0.2, 0.7, this.since) : 9);
      const knee = this.skin.place[(this.knees ??= ['shinL', 'shinR'].map(n => this.s.joints.indexOf(n)))[a]], high = (knee[1] - this.world.top(knee[0], knee[2], knee[1]) - this.s.radius[B.shin[a]]) / this.s.shin;
      b.slips[a] = ease(0.3, 0.45, high) * ease(0.9, 1.4, this.since);
      b.spread[a] = b.slips[a] * ease(0.7, 1.1, Math.abs(b.bend(B.leg[a], b.Q)[1]));
      // Nor does a shin stand on its knee: the foot goes down, and on to the side it leans to already.
      const heel = this.skin.place[(this.heels ??= ['footL', 'footR'].map(n => this.s.joints.indexOf(n)))[a]];
      const foot = B.foot[a] * 3, shin = B.shin[a] * 3, fx = b.X[foot] - b.X[shin], fz = b.X[foot + 2] - b.X[shin + 2], fl = Math.hypot(fx, fz) || 1, stands = b.asleep || !b.alive[B.foot[a]] ? 0 : dt * ease(0.2, 0.5, (b.X[foot + 1] - b.X[shin + 1]) / Math.hypot(fl, b.X[foot + 1] - b.X[shin + 1])) * ease(1, 1.5, this.since);
      b.V[foot + 1] -= 12 * stands; b.V[foot] += (fx / fl) * 12 * stands; b.V[foot + 2] += (fz / fl) * 12 * stands;
      // Rolled on to its face the thigh turns no further to that side: then only the knee can open and lay the shin down.
      const tx = b.X[shin] - b.X[B.leg[a] * 3], tz = b.X[shin + 2] - b.X[B.leg[a] * 3 + 2], tl = Math.hypot(tx, tz) || 1, hangs = (heel[1] - this.world.top(heel[0], heel[2], heel[1])) / (this.s.ball + this.s.ankle), opens = b.asleep || !b.alive[B.foot[a]] ? 0 : 24 * dt * ease(0.15, 0.35, (heel[1] - knee[1]) / this.s.shin) * ease(1, 1.5, this.since) * ease(0.85, 1.05, hangs) * (1 - ease(1.9, 2.2, b.bend(B.shin[a], b.Q)[0]));
      b.V[foot] += (tx / tl) * opens; b.V[foot + 2] += (tz / tl) * opens;
      // Bent up under it a foot would stand on its toes and carry the shin: it tips over backwards until it lies on its instep. Not while the thigh is rolled far outwards already: the foot would roll it on, and tear the clothes in the crotch.
      b.props[a] = !b.alive[B.foot[a]] ? 0 : ease(0.15, 0.4, (heel[1] - knee[1]) / this.s.shin) * (1 - ease(0.5, 0.9, b.bend(B.foot[a], b.Q)[0])) * ease(0.8, 1.3, this.since) * (1 - ease(0.55, 0.9, (a ? -1 : 1) * b.bend(B.leg[a], b.Q)[2]));
      const tips = b.asleep ? 0 : 60 * dt * b.props[a], roll = qrot([0, 0, 0], b.Q.subarray(B.foot[a] * 4, B.foot[a] * 4 + 4), [1, 0, 0]);
      for (let c = 0; c < 3; c++) b.W[foot + c] += roll[c] * tips;
      // And a knee over a planted foot comes down: the foot slides away from the hip, no faster than it slips, and not once the knee is open: it would fly up.
      const hip = B.hip * 3, gx = b.X[foot] - b.X[hip], gz = b.X[foot + 2] - b.X[hip + 2], gl = Math.hypot(gx, gz) || 1, slides = b.asleep || !b.alive[B.foot[a]] ? 0 : 40 * dt * b.slips[a];
      const pace = slides * (1 - ease(1.2, 2, ((b.V[foot] - b.V[hip]) * gx + (b.V[foot + 2] - b.V[hip + 2]) * gz) / gl)) * ease(0.1, 0.4, b.bend(B.shin[a], b.Q)[0]);
      b.V[shin + 1] -= slides; b.V[foot] += (gx / gl) * pace; b.V[foot + 2] += (gz / gl) * pace;
      // Joints do not swing free: a dead knee keeps most of its bend, or a leg without support straightens like a board. One that points up lets go, and one that holds its foot in the air.
      const over = a === (this.fallTo[1] > 0 ? 0 : 1) ? ease(0.5, 0.95, Math.abs(this.fallTo[1])) : 0, bent = 0.7 * Math.max(0, b.bend(B.shin[a], b.Q)[0]);
      if (this.since < 0.05) this.crook[a] = 0;
      const keeps = 0.1 + 1.3 * ((this.fate * (23.1 + 8 * a)) % 1);
      // Falling to the side a knee gives way before the body lands, and keeps that.
      if (this.since < (over ? 0.6 : 1.5)) this.crook[a] = Math.max(bent, this.crook[a] * over);
      // Not with the foot up in the air over its knee.
      else if (over) {
        const j = this.s.joints, foot = this.skin.place[j.indexOf(a ? 'footR' : 'footL')], shin = this.skin.place[j.indexOf(a ? 'shinR' : 'shinL')];
        const steep = (foot[1] - shin[1]) / this.s.shin, up = ease(0.15, 0.35, steep);
        // On its side it lies with that knee bent; on its face the bend itself holds the foot up, and most of it goes.
        this.crook[a] = Math.max(Math.min(this.crook[a], mix(keeps, Math.min(keeps, 0.65), up * ease(0.95, 1.1, hangs) * ease(1, 1.4, this.since))), this.crook[a] - 4 * dt * up);
      }
      else this.crook[a] = Math.max(0, this.crook[a] - 2 * stands);
      // What a slipping knee has given up stays open, down to a last bend: held at the old one again, the leg would be pumped up from the ground.
      const rest = Math.min(this.crook[a], keeps);
      if (b.slips[a] > 0.05) this.crook[a] = Math.max(rest, Math.min(this.crook[a], Math.max(0, b.bend(B.shin[a], b.Q)[0])));
      b.stiffen(B.shin[a], mix(this.crook[a], rest, b.slips[a]) * Math.max(ease(1.2, 1.5, this.since), over * ease(0.2, 0.3, this.since)) * (1 - ease(0.65, 0.95, (at(B.foot[a]) * this.s.ankle) / this.s.shin)));
      // These pushes help a body to lie down and then end: pushed on against what does not give way, it would twitch for ever.
      const ends = ease(1.5, 2.5, this.lies);
      if (a && ends > 0) for (let i = 0; i < b.V.length; i++) b.V[i] += (this.was3[i] - b.V[i]) * ends;
    } else {
      this.slack.fill(1); b.slips.fill(0); b.spread.fill(0); b.props.fill(0);
      for (const l of B.shin) b.stiffen(l, 0);
      for (const l of B.fore) b.stiffen(l, -9, 9);
    }
    for (let i = 0; i < N; i++) {
      const limb = i === B.head || (i >= 4 && i < 10), own = this.power[i] * (i >= 10 ? loose * ((i === B.shin[0] || i === B.shin[1]) && this.fallTo[0] < 0.5 ? 1 : this.slack[i < 13 ? 0 : 1]) : i < 4 ? loose : loose * this.slack[i < 7 ? 2 : 3]) * this.strength;
      b.muscle[i] = s.pace * (limb ? 1 : 1.2) * mix(0.5 * Math.sqrt(own), 1, c) * Math.sqrt(this.power[i] * this.strength); b.damp[i] = mix(this.dead ? 0.8 : 1.1, limb ? 0.65 : 0.8, c);
      // An arm that hangs with nothing under its hand falls freely.
      if (this.dead && i >= 4 && i < 10) b.damp[i] *= mix(0.5, 1, this.slack[i < 7 ? 2 : 3]);
      // Tense towards a blow: the arm goes where it is meant to go.
      const tense = i === B.head || i < 3 ? this.actor.effort : (i < 7 ? this.busy[0] : this.busy[1]) * this.actor.effort;
      if (i < 10 && tense > 0) b.muscle[i] *= 1 + 5 * tense * this.power[i];
      b.torque[i] = this.full[i] * own * mix(0.55, 1, c) * (i < 10 ? 1 + 5 * tense : 1);
      b.light[i] = Math.max(hold, stem);
      b.holdPlace[i] = 0; b.holdTurn[i] = 0;
      // Legs that walk are led past every edge by the plan; caught on one, they would trip the whole body.
      b.solid[i] = i >= 10 && this.mode === 'up' && c > 0.7 ? 0 : i === B.foot[0] || i === B.foot[1] ? (this.mode === 'up' ? c > 0.7 : this.mode === 'rise' && this.way() > 0.24) ? 0 : 1 : 1;
      if (this.power[i] < 1 && !this.dead) this.power[i] = Math.min(1, this.power[i] + 0.24 * dt);
    }
    // Up something steep in one go the trunk would swing on over the hip: it braces for a moment.
    this.brace = Math.max(this.brace - dt, this.mode === 'up' ? 1.2 * ease(1.6, 2.6, this.gait.ground[1] / this.gait.leg) : 0);
    // Under a steep landing, resist the chest continuing forward over the feet.
    const tip = b.Q[8] ** 2 + b.Q[10] ** 2;
    const brace = 1 + (2 + 8 * ease(0.23, 0.29, tip)) * ease(0, 0.6, this.brace);
    b.holdPlace[0] = 6 * hold * (1 + this.actor.effort); b.holdTurn[0] = 4 * hold * brace * (1 + 2 * this.actor.effort); b.holdForce[0] = 6 * w * hold * this.strength;
    const firm = this.mode === 'rise' ? 2.5 : brace + 6 * this.actor.effort;
    b.holdTurn[1] = 1.2 * hold * firm; b.holdTurn[2] = 1.6 * hold * firm; b.holdTurn[3] = 1 * hold;
    b.climb = 0;
    if (this.mode === 'crawl') {
      // Legs drag behind, hands stay where they were put.
      for (let i = 10; i < N; i++) {
        const whole = b.alive[i < 13 ? 12 : 15] > 0;
        b.light[i] = 0; b.torque[i] *= whole ? 0.4 : 0.035; b.muscle[i] *= whole ? 0.8 : 0.4; b.solid[i] = !whole && (i === B.foot[0] || i === B.foot[1]) ? 1 : 0;
      }
      // Skirts and trousers flatten: the hull of the cloth would hold the legs up.
      b.solid[0] = c > 0.7 ? 0 : 1;
      for (const h of B.hand) { b.holdPlace[h] = 9 * hold; b.holdForce[h] = 1.5 * w * hold; }
      // Belly down, not over on its side: on a round belly it would roll like a barrel.
      b.holdTurn[0] *= 2; b.holdTurn[1] *= 2.5; b.holdTurn[2] *= 2.5;
      b.friction = 0.35; b.climb = 0.12 * this.s.height;
      return;
    }
    for (const f of B.foot) { b.holdPlace[f] = 12 * hold; b.holdTurn[f] = 12 * hold; b.holdForce[f] = 5 * w * hold; }
    // Tipping over: the soles hold on to the ground a little longer than the rest.
    if (stem > 0)
      for (const a of [0, 1]) {
        const f = B.foot[a];
        b.holdPlace[f] = 8 * this.stands[a]; b.holdForce[f] = 0.5 * w * stem; b.holdTurn[f] = 0;
        for (let k = 0; k < 3; k++) { b.TX[f * 3 + k] = this.stood[a][k]; b.TV[f * 3 + k] = 0; }
      }
    // Slid down a wall one sits, and the trunk would sink forward until the face is between the legs: it goes to the side instead, the one it leans to already.
    if (this.mode === 'fall' && !b.asleep && this.since > 0.4) {
      const at = B.chest * 4, chest = b.Q.subarray(at, at + 4), up = qrot([0, 0, 0], chest, [0, 1, 0]), left = qrot([0, 0, 0], chest, [1, 0, 0]);
      const over = Math.max(...B.leg.map(l => { const t = qrot([0, 0, 0], b.Q.subarray(l * 4, l * 4 + 4), [0, -1, 0]); return (t[0] * up[0] + t[2] * up[2]) * ease(0.3, 0.7, Math.hypot(t[0], t[2])); }));
      const sits = (1 - ease(0.05, 0.12, this.gap(0) / this.s.height)) * (1 - ease(1, 2, Math.abs(b.V[1]))) * ease(0.1, 0.35, up[1]) * ease(-0.1, 0.2, over) * (1 - ease(0.75, 0.95, Math.abs(left[1])));
      if (sits > 0) {
        if (!this.tips) this.tips = Math.abs(left[1]) > 0.05 ? -Math.sign(left[1]) : this.fallTo[1] < -1e-6 ? -1 : 1;
        // Heavy arms brace against the floor. A living figure needs more sideways drive to roll past that support.
        const l = Math.hypot(left[0], left[2]) || 1, by = ((this.heavy && !this.dead ? 14 : 7) * dt * sits * this.tips) / l;
        for (const i of [B.chest, B.head]) { b.V[i * 3] += left[0] * by; b.V[i * 3 + 2] += left[2] * by; }
      }
      // Leaning back on thick arms a dead trunk would stay up on them: it goes down the way it leans.
      if (this.dead && this.heavy) {
        const l = Math.hypot(up[0], up[2]) || 1, by = (20 * dt * ease(0.03, 0.09, this.gap(B.chest) / this.s.height) * (1 - ease(0.05, 0.12, this.gap(0) / this.s.height)) * ease(0.15, 0.4, up[1]) * ease(0.7, 1, this.since) * (1 - ease(1, 2, Math.hypot(b.V[B.chest * 3], b.V[B.chest * 3 + 2])))) / l;
        for (const i of [B.chest, B.head]) { b.V[i * 3] += up[0] * by; b.V[i * 3 + 2] += up[2] * by; }
        // On its side the arm below holds the chest up: it rolls off that arm, to its back or its front, whichever it leans to.
        const front = qrot([0, 0, 0], chest, [0, 0, 1]), r = ((front[1] < 0 ? 1 : -1) * by * l * ease(0.3, 0.6, Math.abs(left[1]))) / (Math.hypot(front[0], front[2]) || 1);
        for (const i of [B.chest, B.head, B.arm[left[1] > 0 ? 0 : 1]]) { b.V[i * 3] += front[0] * r; b.V[i * 3 + 2] += front[2] * r; }
      }
    } else this.tips = 0;
    if (this.mode === 'fall' && !this.dead && !b.asleep && this.fallTo[0] < -0.5) this.staysOnBack(dt);
    if (this.mode === 'fall' && !b.asleep && (this.dead || this.fallTo[0] < -0.5)) this.sinks(dt);
    // On its back it does not: the push would only sit it up again.
    // Tipped over a big belly, the legs swing up with the body once; then their own weight takes them down, faster than the body would rock back.
    if (this.s.rocks && this.mode === 'fall' && !this.dead && this.fallTo[0] > -0.5) {
      const { X, V } = b, tall = this.s.at[3][1], y = (i: number) => X[i * 3 + 1] / tall, [l, r] = B.foot, feet = Math.max(y(l), y(r)), was = this.tipped, quick = Math.sqrt(9.81 * tall);
      if (!was && Math.min(y(l), y(r)) > 0.2 && y(B.head) < 0.4 && V[l * 3 + 1] + V[r * 3 + 1] < 1.5) this.tipped = 1e-3;
      if (was > 0) this.tipped += dt;
      // The feet land and the chest rocks up, it settles and the feet lift once more, less.
      if (was > 0 && was < 9 && feet < 0.14) { this.tipped = 10; V[B.chest * 3 + 1] += 0.55 * quick; V[B.head * 3 + 1] += 0.68 * quick; }
      if (was >= 10 && was < 10.25 && this.tipped >= 10.25) for (const n of [...B.shin, ...B.foot]) V[n * 3 + 1] += 0.65 * quick;
      const slack = this.tipped > 0 && this.tipped < 9 ? 1 : 0;
      // The bigger the belly the further it goes over: legs that high pull it back all the harder.
      if (slack) for (const n of [0, ...B.leg, ...B.shin, ...B.foot]) V[n * 3 + 1] -= 26 * dt * ease(0.36, 0.5, feet) * Math.sqrt(tall);
      if (slack) for (let i = 10; i < N; i++) { b.torque[i] *= 0.05; b.muscle[i] *= 0.4; b.damp[i] *= 0.2; }
    } else this.tipped = 0;
    // Landed on its back, hand, elbow and head slip on the ground: over an arm that holds on, or between head and feet, the chest would come up again. Without a leg it needs the arms to turn over.
    b.eases = this.mode === 'fall' && !this.dead && this.fallTo[0] < -0.5 && [...B.shin, ...B.leg].every(l => b.alive[l]) ? ease(0.6, 0.9, this.since) : 0;
    b.friction = this.mode === 'rise' ? 0.4 : 0.75;
  }
  /** Once the trunk lies flat, what has swung up behind it comes down by its own weight: stiff as a board hip and legs would hang there, and a dead shin would stand on its knee. */
  private sinks(dt: number) {
    const b = this.body, tall = this.s.height, flat = Math.abs(qrot([0, 0, 0], b.Q.subarray(B.chest * 4, B.chest * 4 + 4), [0, 1, 0])[1]);
    const lies = 14 * dt * Math.sqrt(tall) * (1 - ease(0.02, 0.05, this.gap(B.chest) / tall)) * (this.dead ? 1 - ease(0.5, 0.8, flat) : ease(0.8, 0.95, qrot([0, 0, 0], b.Q.subarray(B.chest * 4, B.chest * 4 + 4), [0, 0, 1])[1]));
    if (lies <= 0) return;
    const hip = lies * ease(0.01, 0.06, this.gap(0) / tall);
    b.V[1] -= hip;
    for (const a of [0, 1]) {
      const by = this.dead ? Math.max(hip, lies * Math.max(ease(0.06, 0.16, this.gap(B.foot[a]) / tall), ease(0.03, 0.09, this.gap(B.shin[a]) / tall))) : hip;
      for (const n of [B.leg[a], B.shin[a], B.foot[a]]) if (b.alive[n]) b.V[n * 3 + 1] -= by;
    }
  }
  /** Thrown on its back the living stops itself with arms and legs before it rolls on over its shoulder: a slim one would come to lie on its face every time. */
  private staysOnBack(dt: number) {
    const b = this.body;
    for (const i of [B.hip, B.belly, B.chest]) {
      const turn = b.Q.subarray(i * 4, i * 4 + 4), up = qrot([0, 0, 0], turn, [0, 0, 1])[1], axis = qrot([0, 0, 0], turn, [0, 1, 0]), o = i * 3, spin = b.W[o] * axis[0] + b.W[o + 1] * axis[1] + b.W[o + 2] * axis[2];
      // Tilted already it goes back, slowly: an arm on the ground pushes.
      const tilt = qrot([0, 0, 0], turn, [1, 0, 0])[1], by = (spin - 2 * tilt) * (1 - Math.exp(-45 * dt * ease(0.2, 0.5, up) * ease(0.25, 0.55, Math.abs(tilt))));
      for (let k = 0; k < 3; k++) b.W[o + k] -= axis[k] * by;
    }
  }
  /** The drawn skeleton: the body's turns, with standing feet put exactly on the ground. */
  private draw(dt = 1 / 60) {
    const b = this.body, { s, shown, hip } = this, p = this.plan;
    this.beat = dt * 60;
    // Asleep: it looks as it did.
    if (b.asleep && this.slept) return this.roll(dt);
    // The body lies still before the arms as drawn have come to rest: they finish their way first.
    this.dozes = b.asleep ? this.dozes + dt : 0;
    this.slept = b.asleep && (!this.ebbs || this.dozes > 0.6 || !B.arm.some(a => Math.max(this.pace[a], this.pace[a + 1], this.pace[a + 2]) > 0.3 * dt));
    shown.set(b.Q);
    // What is gone hangs on as planned, so that the stump keeps its shape.
    for (let i = 1; i < N; i++) if (!b.alive[i]) for (let k = 0; k < 4; k++) shown[i * 4 + k] = this.solved.Q[i][k];
    qrot(v, b.Q.subarray(0, 4), s.com[0]);
    for (let k = 0; k < 3; k++) hip[k] = b.X[k] - v[k];
    // At the moment of contact the drawn body is where the plan is, whatever it has been through.
    // A rapid full turn throws the passive pelvis past its supporting
    // feet. Carry the weight on the planned step through the unwind.
    if (this.actor.orbit) this.pivotUntil = this.time + 0.36;
    const pivot = this.mode === 'up' ? ease(0, 0.16, this.pivotUntil - this.time) : 0;
    // A crawler pulls itself over the supporting hand. Without this
    // transfer the wrist is led but the shoulder trails the game.
    const low = this.mode === 'crawl' && this.low.name
      ? ease(0.35, 1, this.low.t / this.low.hitAt) * (1 - ease(0.06, 0.28, this.low.t - this.low.hitAt)) : 0;
    const sure = Math.max(low, pivot, this.actor.effort ** 2, this.mode === 'up' ? this.entering : 0);
    // The arms that swing stay on it from start to end: a body in full swing throws them about.
    const swing = this.actor.striking && this.mode === 'up' ? this.actor.through : 0;
    if (Math.max(sure, swing) > 0.001) for (let i = 0; i < 10; i++) {
      const o = i * 4, on = i < 4 ? sure : low || swing || sure * Math.max(this.busy[0], this.busy[1]);
      // Against the chest as it is drawn, not as it is planned.
      if (i > 3 && swing > 0) qmul(keep, shown.subarray(parentOf[i] * 4, parentOf[i] * 4 + 4), qrel(q, this.solved.Q[parentOf[i]], this.solved.Q[i]));
      qslerp(q, shown.subarray(o, o + 4), i > 3 && swing > 0 ? keep : this.solved.Q[i], on);
      for (let k = 0; k < 4; k++) shown[o + k] = q[k];
    }
    if (sure > 0.001) for (let k = 0; k < 3; k++) hip[k] += (this.solved.at[0][k] - hip[k]) * sure;
    // Two hands on a gun are one piece with it: they go with the chest as planned, whatever shakes that, or the gun would slip out of one of them.
    const both = this.mode === 'up' && this.hold ? this.hold.on : 0;
    if (both > 0) for (const i of [...B.arm, ...B.fore, ...B.hand]) {
      const o = shown.subarray(i * 4, i * 4 + 4);
      qmul(q, shown.subarray(8, 12), qrel(q, this.solved.Q[B.chest], this.solved.Q[i]));
      qslerp(o, o, q, both);
    }
    // Muscles that whip an arm round may turn a joint too far for a moment: nobody shall see it.
    for (let i = B.head; i < 10; i++) if (b.alive[i]) b.human(i, shown);
    // In a fall the feet come off the plan at once, getting up they are on it for the last part.
    let to = this.mode === 'up' ? 1 : this.mode === 'rise' ? ease(0.2, 0.42, this.way()) : 0;
    let off = 0;
    for (let k = 0; k < 3; k++) off += (hip[k] - this.solved.at[0][k]) ** 2;
    this.astray = Math.sqrt(off) / s.at[0][1];
    // Torn away from where it should stand: the feet go with the body, not the body with the feet.
    if (this.mode === 'up' && this.astray > 0.2) to *= 1 - ease(0.2, 0.4, this.astray);
    this.lock = to >= this.lock ? to : Math.max(to, this.lock - dt / 0.12);
    if (this.lock > 0) {
      this.near();
      for (const i of [0, 1]) if (this.gait.gone !== i) this.stand(i);
      for (const i of [0, 1]) if (this.gait.gone !== i) this.calmLeg(i);
    }
    if (this.mode !== 'up') this.afloat(); else this.lift = 0;
    if (this.mode === 'crawl') this.bear();
    if (this.mode === 'rise' && !this.rising!.prone) this.lean();
    this.steady();
    if (this.mode === 'rise' && !this.rising!.prone) this.clear();
    if (this.mode === 'rise' || (this.mode === 'up' && this.wide > 0)) this.around();
    if (this.mode === 'fall' && this.lies < 0.02) for (const b of B.arm) this.within(b);
    if (this.mode !== 'crawl' && this.mode !== 'up') for (const b of B.arm) if (this.body.alive[b] && this.body.alive[b + 1] && this.unroll(b)) for (const j of [b, b + 1]) this.was.set(shown.subarray(j * 4, j * 4 + 4), j * 8);
    this.wrists();
    if (this.mode === 'crawl' || this.mode === 'rise' || this.lies > 0.2) this.lay();
    if (this.mode === 'crawl' || this.mode === 'rise') {
      this.last();
      // On the way from one place to another a shoulder draws the arm no further back than it goes.
      if (this.mode === 'rise') for (const a of B.arm) if (b.alive[a] && b.alive[a + 1]) {
        // The bound just above takes back some of its roll. The hand goes with its forearm.
        const palm = b.bend(a + 2, shown).slice();
        if (this.unroll(a)) { b.set(a + 2, shown, palm[0], palm[1], palm[2]); for (const j of [a, a + 1, a + 2]) this.was.set(shown.subarray(j * 4, j * 4 + 4), j * 8); }
        const c = overhead(b.bend(a, shown).slice(), a), f = b.bend(a + 1, shown).slice(), h = b.bend(a + 2, shown).slice();
        // Out to the side it goes further back than hanging.
        // Whoever lies on it has it further back, and it stays so until the trunk lifts: pushed forward it would go into the ground.
        const end = limits[a][1] + ease(1.4, 1.9, Math.abs(c[1])) + (this.buried[a === B.arm[0] ? 0 : 1] ? 0.4 * (1 - ease(0.03, 0.11, this.way())) : 0);
        // It slows down before the end instead of stopping there, or the arm would jerk.
        // Braking too early pulls a supporting palm off the floor. Keep the same endpoint.
        const carrying = !this.rising!.prone && this.plan[P.arm[a === B.arm[0] ? 0 : 1] + A.hold] > 0.95;
        const soft = carrying ? 0.24 : 0.3, past = c[0] - end + soft;
        if (past <= 0) continue;
        // As fast as that needs, but the arm as a whole turns no more than 28 degrees in the step, 36 while it comes free.
        const to = end - soft * Math.exp(-past / soft), most = this.since < 0.2 ? 0.315 : 0.245, o = this.before.subarray(a * 4, a * 4 + 4), n = shown.subarray(a * 4, a * 4 + 4);
        for (const pace of [0.22, 0.17, 0.12, 0.07]) { b.set(a, shown, Math.max(to, c[0] - pace), c[1], c[2]); if (Math.abs(o[0] * n[0] + o[1] * n[1] + o[2] * n[2] + o[3] * n[3]) > Math.cos(most)) break; }
        const turn = Math.acos(Math.min(1, Math.abs(o[0] * n[0] + o[1] * n[1] + o[2] * n[2] + o[3] * n[3])));
        if (turn > most && this.since > 0.05) qslerp(n, o, n, most / turn);
        b.set(a + 1, shown, f[0], f[1], f[2]); b.set(a + 2, shown, h[0], h[1], h[2]);
      }
      // An elbow folds and opens no further than it can, whatever drew the hand.
      let folds = false;
      const drew = shown.slice();
      for (const e of B.fore) if (b.alive[e]) {
        const c = b.bend(e, shown).slice(), h = b.bend(e + 1, shown).slice(), at = (o: Float64Array, j: number) => o.subarray(j * 4, j * 4 + 4);
        if (c[0] >= limits[e][0] && c[0] <= limits[e][1] + 0.08) continue;
        b.set(e, shown, clamp(c[0], limits[e][0], limits[e][1]), c[1], c[2]);
        // Nor does it snap there.
        const was = qrel([0, 0, 0, 1], at(this.before, e - 1), at(this.before, e)), to = qrel([0, 0, 0, 1], at(shown, e - 1), at(shown, e)), far = 2 * Math.acos(Math.min(1, Math.abs(was[0] * to[0] + was[1] * to[1] + was[2] * to[2] + was[3] * to[3])));
        if (far > 0.35) qmul(at(shown, e), at(shown, e - 1), qslerp(to, was, to, 0.35 / far));
        const own = at(shown, e), then = at(this.before, e), all = 2 * Math.acos(Math.min(1, Math.abs(own[0] * then[0] + own[1] * then[1] + own[2] * then[2] + own[3] * then[3])));
        if (all > 0.48) qslerp(own, then, own, 0.48 / all);
        b.set(e + 1, shown, h[0], h[1], h[2]);
        for (const j of [e, e + 1]) this.was.set(at(shown, j), j * 8);
        folds = true;
      }
      // Opened, it would push a hand it crawls on into the ground: the shoulder gives instead. Where that would jerk the arm round, the elbow stays as it was for the moment.
      if (folds && this.mode === 'crawl') {
        this.lay();
        for (const a of B.arm) for (const j of [a, a + 1, a + 2]) {
          if (Math.abs([0, 1, 2, 3].reduce((n, c) => n + shown[j * 4 + c] * this.before[j * 4 + c], 0)) > Math.cos(0.34)) continue;
          for (const k of [a, a + 1, a + 2]) { shown.set(drew.subarray(k * 4, k * 4 + 4), k * 4); this.was.set(drew.subarray(k * 4, k * 4 + 4), k * 8); }
          break;
        }
      }
    }
    // The bounds just above may have taken back what lifted a hand out of the ground.
    if (this.mode === 'rise') {
      // Stopped halfway round a boot the hand would be in it, or lifted out of the ground beside it.
      const halfway = this.unhurried() || this.rising!.prone, put = B.arm.map(a => shown.slice(a * 4, a * 4 + 4));
      if (halfway) this.around();
      const lifts = this.way() > 0.07;
      if (lifts) this.rid();
      if (!this.rising!.prone) this.touch();
      // Neither takes a shoulder further than it goes, and the hand goes with its forearm.
      for (const [i, a] of B.arm.entries()) if (b.alive[a] && b.alive[a + 1] && put[i].some((x, k) => Math.abs(x - shown[a * 4 + k]) > 1e-6)) {
        const palm = b.bend(a + 2, shown).slice();
        if (this.unroll(a)) { b.set(a + 2, shown, palm[0], palm[1], palm[2]); for (const j of [a, a + 1, a + 2]) this.was.set(shown.subarray(j * 4, j * 4 + 4), j * 8); }
      }
      this.unhurried(true);
    }
    if (this.mode === 'up' && this.wide > 0) this.handOver();
    this.catchUp(dt);
    if (this.mode === 'fall' && !this.dead && this.since > 0.5 && this.fallTo[0] < -0.5) this.rid(ease(0.5, 0.85, this.since));
    // The first moments of getting up go on from there, or the hand would dip into the ground once more before it is taken along.
    else if (this.mode === 'rise' && this.fallTo[0] < -0.5 && this.since < 0.4) { this.rid(1 - ease(0.15, 0.4, this.since)); this.unhurried(true); }
    this.before.set(shown);
    if (this.body.hush < Infinity) this.ebb(dt); else this.ebbs = false;
    this.look(dt);
    this.straight += ((this.mode === 'up' ? 0 : 1) - this.straight) * follow(10, dt);
    if (this.straight > 1e-3) for (let i = 4; i < N; i++) if (!b.alive[i] && b.alive[parentOf[i]]) {
      const o = shown.subarray(i * 4, i * 4 + 4), on = parentOf[i] * 4;
      qslerp(q, o, shown.subarray(on, on + 4), this.straight);
      for (let k = 0; k < 4; k++) o[k] = q[k];
    }
    for (const i of [0, 1]) {
      // Off the plan a toe bends only where the ground bends it.
      const f = B.foot[i];
      qrot(v, shown.subarray(f * 4, f * 4 + 4), [0, 0, 1]);
      const low = this.world.top(b.X[f * 3], b.X[f * 3 + 2], b.X[f * 3 + 1] + s.ankle), free = v[1] < 0 ? Math.min(1.1, Math.asin(clamp(-v[1], 0, 1))) * ease(s.ankle * 1.6, s.ankle * 1.1, b.X[f * 3 + 1] - low) * (Math.abs(shown[f * 4 + 3]) > 0.5 ? 1 : 0) : 0;
      const plan = p[P.leg[i] + L.toe] + (this.mode === 'up' && this.gait.feet[i].swing ? this.give[i] * (1 - ease(0.7, 1, this.gait.feet[i].u)) : 0), want = this.mode === 'up' ? plan : this.mode === 'rise' ? Math.min(plan, mix(free, 1.1, this.lock)) : 0;
      this.toe[i] += (want - this.toe[i]) * (this.mode === 'up' && this.since > 0.3 ? 1 : follow(this.mode === 'up' ? 90 : 25, dt));
    }
    for (const i of [0, 1]) {
      // Fingers under a palm lie flat on the ground instead of closing into it.
      const h = B.hand[i], o = h * 3, high = (b.X[o + 1] - this.world.top(b.X[o], b.X[o + 2], b.X[o + 1])) / (s.fore * 0.6);
      qrot(v, shown.subarray(h * 4, h * 4 + 4), [i ? -1 : 1, 0, 0]);
      const want = high < 1 && this.mode !== 'up' ? ease(0.15, 0.6, v[1]) * (1 - ease(0.6, 1, high)) : 0;
      this.flat[i] += (want - this.flat[i]) * follow(30, dt);
      // What is in the hand stays there: the fingers never open around a tool.
      this.fingers[i] = clamp(Math.max(p[P.curl + i] * (1 - this.flat[i]), i && this.actor.tool !== tools.none ? 0.85 : 0) + this.droop[i], 0, 0.85);
    }
    if (this.actor.name === 'beckon' && this.weapon) {
      this.fingers[0] = Math.min(this.fingers[0], 0.28);
      this.fingers[1] = 0.85;
    }
    this.grasp(dt);
    let collar = this.solved.collar;
    const action = this.actor, home = action.name ? action.home : 1;
    const release = action.name && action.twoHanded ? ease(0, 0.1, action.t - action.hitAt) * (1 - home) : 0;
    if (this.mode === 'up' && this.weapon?.kind === 'two' && (action.name ? action.t > action.hitAt + 1e-8 : action.inBoth) && !this.loose && this.armed() && !this.wounds.length && !this.sheet.carries) {
      this.freeArms = shown.slice(16, 40);
      this.freeCurl = this.fingers[0];
      // After impact the long swing can outrun the other hand. Open it and let the
      // elbow fall away, then close only as the handle comes back to the palm.
      if (release) {
        const [bend, spread, twist] = b.bend(4, shown).slice();
        const fore = b.bend(5, shown).slice(), hand = b.bend(6, shown).slice();
        b.set(4, shown, bend, Math.min(limits[4][3], spread + 0.32 * release), twist);
        b.set(5, shown, fore[0], fore[1], fore[2]);
        b.set(6, shown, hand[0], hand[1], hand[2]);
        this.fingers[0] *= 1 - release;
      }
      // A runner brings the open hand forward before the handle returns.
      // Keep the elbow outside the ribs and the forearm in front of the belly.
      if (action.inBoth && action.name && this.gait.run && home < 1) {
        const ready = this.gait.run * ease(0.06, 0.28, action.t - action.hitAt);
        const upper = b.bend(4, shown).slice(), fore = b.bend(5, shown).slice(), hand = b.bend(6, shown).slice();
        const spread = clamp((s.belly[0] - s.offset[4][0]) / s.upper, 0.12, 0.48);
        b.set(4, shown, mix(upper[0], -0.86, ready), mix(upper[1], spread, ready), mix(upper[2], -0.55, ready));
        b.set(5, shown, mix(fore[0], -0.87, ready), fore[1] * (1 - ready), fore[2] * (1 - ready));
        b.set(6, shown, hand[0] * (1 - ready), hand[1] * (1 - ready), hand[2] * (1 - ready));
      }
      if (home && action.inBoth) {
        // Start reaching as the tool comes home. Waiting for the grip and
        // the action to fade in together leaves too little time for the arm.
        const weight = action.name ? ease(0, 0.55, home) : ease(0, 1, this.grip.on);
        const hand = this.grip.join(shown, this.solved, action.tool.second, weight, !action.name);
        collar = hand.collar;
        this.fingers[0] = mix(this.fingers[0], 0.85 * (1 - ease(0.02, 0.06, hand.gap)), ease(0.45, 1, weight));
      }
    }
    this.skin.write(shown, hip, collar, this.toe, this.fingers);
    if (this.weapon?.kind === 'two' && this.mode === 'up' && !this.loose) {
      this.grip.follow(shown, this.skin.place, dt, !!this.freeArms, action.inBoth, home > 0, !!action.name && home < 1, !!action.name && action.twoHanded && action.t > action.hitAt + 0.12, this.gait.run > 0, action.tool.second, this.fingers);
      if (!this.freeArms && action.inBoth && action.name && action.tool.stick && action.toHit > dt) {
        this.freeArms = shown.slice(16, 40);
        this.freeCurl = this.fingers[0];
      }
      if (this.freeArms && this.armed() && !this.wounds.length && !this.sheet.carries) this.shaft.step(this, dt);
      if (this.freeArms) this.skin.write(shown, hip, collar, this.toe, this.fingers);
    }
    this.closeFists();
    this.drop(dt);
    this.carried.tick(dt);
  }
  private readonly was = new Float64Array(N * 8);
  private readonly palms = [[0, 0, 0], [0, 0, 0]];
  private palmsWas = -1;
  private readonly palmsThen = [[0, 0, 0], [0, 0, 0]];
  private palmsAt = -1;
  /** Arms drawn slower than the body while it got up. */
  private readonly behind = [false, false];
  /** On its feet such an arm goes on at the pace of an arm until it is where the body has it, and does not leap there. */
  private catchUp(dt: number) {
    const { shown, before, behind, body } = this, most = 0.4 * 60 * dt;
    for (const i of [0, 1]) {
      if (this.mode !== 'up' || this.actor.exact) { behind[i] = this.mode === 'rise'; continue; }
      if (!behind[i]) continue;
      const a = B.arm[i], at = (o: Float64Array, b: number) => o.subarray(b * 4, b * 4 + 4), turn = [0, 1, 2].map(k => qrel([0, 0, 0, 1], at(shown, parentOf[a + k]), at(shown, a + k)));
      behind[i] = false;
      for (let k = 0; k < 3 && body.alive[a + k]; k++) {
        const last = qrel([0, 0, 0, 1], at(before, parentOf[a + k]), at(before, a + k)), t = turn[k], far = 2 * Math.acos(Math.min(1, Math.abs(last[0] * t[0] + last[1] * t[1] + last[2] * t[2] + last[3] * t[3])));
        if (far > most) { behind[i] = true; qslerp(t, last, t, most / far); }
        qmul(at(shown, a + k), at(shown, parentOf[a + k]), t);
      }
    }
  }
  /** Getting up, a hand on a long arm swings round no faster than on a short one, and no arm turns faster than an arm can. */
  private unhurried(again = false) {
    const { shown, before, body, joint } = this, on = this.time - (again ? this.palmsWas : this.palmsAt) < 0.05, most = (again ? 0.078 : 0.077) * this.s.height * this.beat;
    let halfway = false;
    if (!again) { this.palmsWas = this.palmsAt; this.palmsAt = this.time; }
    for (const i of [0, 1]) {
      const a = B.arm[i], h = B.hand[i], last = this.palms[i], then = this.palmsThen[i];
      // The second time in a tick it is the same tick still.
      for (let c = 0; c < 3; c++) if (again) last[c] = then[c]; else then[c] = last[c];
      if (!body.alive[h]) continue;
      const put = () => { for (let j = a; j <= h; j++) this.place(j); return Math.hypot(...last.map((x, c) => joint[h * 3 + c] - x)); }, far = put();
      const turn = 2 * Math.acos(Math.min(1, ...[a, a + 1].map(j => Math.abs([0, 1, 2, 3].reduce((n, c) => n + shown[j * 4 + c] * before[j * 4 + c], 0))))), share = Math.min(most / far, ((again ? 0.5 : 0.48) * this.beat) / turn);
      if (on && share < 1) {
        halfway = true;
        // A short rotation across the crown can take an overhead arm through the back of the shoulder.
        // Start down on its own side instead, carrying the forearm and hand with it.
        const from = body.bend(a, before).slice(), to = body.bend(a, shown).slice();
        if (Math.hypot(from[0], from[1]) > 2.6 && Math.abs(from[1] - to[1]) > 2) {
          const k = Math.min(share, 0.25 / Math.hypot(...from.map((x, c) => to[c] - x)));
          body.set(a, shown, mix(from[0], to[0], k), mix(from[1], to[1], k), mix(from[2], to[2], k));
          for (const j of [a + 1, h]) {
            const [x, z, t] = body.bend(j, before);
            body.set(j, shown, x, z, t);
          }
        } else for (let j = a; j <= h; j++) {
          const o = shown.subarray(j * 4, j * 4 + 4);
          qslerp(o, before.subarray(j * 4, j * 4 + 4), o, share);
        }
        for (let j = a; j <= h; j++) this.was.set(shown.subarray(j * 4, j * 4 + 4), j * 8);
        put();
      }
      for (let c = 0; c < 3; c++) last[c] = joint[h * 3 + c];
    }
    return halfway;
  }
  /** A free leg swings and twists no faster than it does in a run. A foot this leaves behind may not land yet: the gait waits for it. */
  private calmLeg(i: number) {
    const { shown, was, solved, gait } = this, f = gait.feet[i], b = B.leg[i];
    f.wait = 0;
    // The moment in which it lands belongs to the swing.
    this.flown[i] = f.swing ? 0.05 : this.flown[i] - this.beat / 60;
    const swings = this.flown[i] > 0;
    if (this.mode !== 'up' || this.since < 0.3 || !swings || this.lock < 1) return;
    let late = false;
    for (let j = b; j < b + 3; j++) {
      const o = shown.subarray(j * 4, j * 4 + 4), last = was.subarray(j * 8, j * 8 + 4), far = 2 * Math.acos(Math.min(1, Math.abs(o[0] * last[0] + o[1] * last[1] + o[2] * last[2] + o[3] * last[3])));
      if (far > this.legRate * this.beat) { qslerp(o, last, o, (this.legRate * this.beat) / far); late = true; }
    }
    if (!late || !f.swing) return;
    const s = this.s, a = qrot([0, 0, 0], shown.subarray(b * 4, b * 4 + 4), s.offset[b + 1]), c = qrot([0, 0, 0], shown.subarray(b * 4 + 4, b * 4 + 8), s.offset[b + 2]), h = qrot([0, 0, 0], shown.subarray(0, 4), s.offset[b]), to = solved.at[b + 2];
    f.wait = Math.hypot(this.hip[0] + h[0] + a[0] + c[0] - to[0], this.hip[1] + h[1] + a[1] + c[1] - to[1], this.hip[2] + h[2] + a[2] + c[2] - to[2]) / s.at[0][1];
  }
  private readonly flown = [0, 0];
  /** Rad per step. Short legs run at a higher beat. */
  private readonly legRate: number;
  /** Sixtieths of a second since the last time it was drawn: small figures take several at once. */
  private beat = 1;
  /**
   * What lifts skin out of the ground or lays a hand or foot on it may find another side for knee or elbow from one step to the next.
   * No limb is drawn turning much faster than its body does in that step; the rest follows in the next ones.
   */
  private steady() {
    const { was, shown } = this, Q = this.body.Q, turn = (a: Vec, b: Vec) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
    for (let b = 4; b < 10; b++) this.prior.set(was.subarray(b * 8, b * 8 + 4), b * 4 - 16);
    // Once it hauls itself along, a hand that stands on the ground needs its arm to turn as fast as it must, up to a bound.
    const sits = this.mode === 'rise' && !this.rising!.prone, hauls = this.mode === 'crawl' ? 0.57 * ease(0.4, 1, this.since) : sits ? 0.38 * ease(0.03, 0.08, this.way()) : 0;
    const asked = this.asked;
    asked.set(shown.subarray(16, 40));
    for (let b = 4; b < N; b++) {
      const o = shown.subarray(b * 4, b * 4 + 4), own = Q.subarray(b * 4, b * 4 + 4), drawn = was.subarray(b * 8, b * 8 + 4), body = was.subarray(b * 8 + 4, b * 8 + 8);
      // An arm that comes free from under the body or off the hip swings round in an arc, however fast the body's own does.
      const far = turn(drawn, o), swings = this.mode === 'rise' && b < 10 ? ease(0.2, 0.3, this.way()) : 0, most = mix(Math.max(0.15 + Math.min(sits && b < 10 ? 0.3 : 0.45, turn(body, own)), hauls), 0.15, swings);
      // A straight shooting arm can fold abruptly as recoil brings the grip within reach. Let the elbow catch up over the next ticks.
      if (this.mode === 'up' && this.actor.recoiling && b === B.fore[1] && far > 0.19 * this.beat) this.hinge(b, asked, 0.19 * this.beat);
      else if (this.mode === 'rise' && b < 10 && (b - 4) % 3 < 2 && this.lies < 0.2) {
        if ((b - 4) % 3) this.hinge(b, asked, most); else if (far > most) this.arc(o, drawn, most);
      } else if (this.mode !== 'up' && this.lies < 0.2 && far > most) qslerp(o, drawn, o, most / far);
      if (b === B.arm[0] || b === B.arm[1]) this.round[b === B.arm[0] ? 0 : 1] = far > most;
      drawn.set(o); body.set(own);
    }
  }
  /** Both arms as asked for, before any bound. */
  private readonly asked = new Float64Array(24);
  /** An upper arm on its way from `from` to `to`, `most` rad of it: it swings there and rolls about itself. In one turn of both, the short way may lead over the head and behind the back, where no shoulder goes. */
  private arc(to: Float64Array, from: Float64Array, most: number) {
    const a = qrot([0, 0, 0], from, [0, -1, 0]), b = qrot([0, 0, 0], to, [0, -1, 0]), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-6) return void qslerp(to, from, to, Math.min(1, most / Math.PI));
    const wide = Math.atan2(l, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]), swung = qmul([0, 0, 0, 1], qaxis([0, 0, 0, 1], n[0] / l, n[1] / l, n[2] / l, wide), from), rest = qrel([0, 0, 0, 1], swung, to);
    const roll = 2 * Math.atan2(rest[1] * Math.sign(rest[3] || 1), Math.abs(rest[3])), k = Math.min(1, most / Math.hypot(wide, roll));
    qmul(to, qmul([0, 0, 0, 1], qaxis([0, 0, 0, 1], n[0] / l, n[1] / l, n[2] / l, wide * k), from), qaxis([0, 0, 0, 1], 0, 1, 0, roll * k));
  }
  /** Its forearm follows in the elbow, from the bend it had to the one asked for: held back for itself alone it would bend the elbow the wrong way. */
  private hinge(b: number, asked: Float64Array, most: number) {
    const { shown, was } = this, up = shown.subarray(b * 4 - 4, b * 4), o = shown.subarray(b * 4, b * 4 + 4), then = was.subarray(b * 8, b * 8 + 4), u = b * 4 - 16;
    const before = qrel([0, 0, 0, 1], this.prior.subarray(u - 4, u), this.prior.subarray(u, u + 4)), to = qrel([0, 0, 0, 1], asked.subarray(u - 4, u), asked.subarray(u, u + 4));
    for (let k = 1; k >= 0; k -= 0.125) {
      qmul(o, up, qslerp([0, 0, 0, 1], before, to, k));
      if (2 * Math.acos(Math.min(1, Math.abs(o[0] * then[0] + o[1] * then[1] + o[2] * then[2] + o[3] * then[3]))) <= most) return;
    }
  }
  /** Bend and roll of each wrist as drawn last. */
  private readonly wrist = [[0, 0, 0], [0, 0, 0]];
  /**
   * Forearm and hand are bounded each for itself above, and one may lag behind the other: a wrist keeps to its limits all the same, rolls no
   * faster than a hand can, and goes from one end of its roll to the other over the middle, never on through half a turn.
   */
  private wrists() {
    const { body, shown } = this;
    for (const i of [0, 1]) {
      const e = B.hand[i], last = this.wrist[i];
      if (!body.alive[e]) continue;
      // The right hand carries the stick and goes with it; the left one follows round the handle as a wrist can.
      if (i && this.mode === 'up' && this.solved.sticks[i]) { const a = body.bend(e, shown); for (let c = 0; c < 3; c++) last[c] = a[c]; continue; }
      body.wrist(e, shown, last, this.mode === 'up' ? 0.5 : 0.3);
    }
  }
  /** Crawling and getting up: a palm that its wrist keeps from lying flat comes straight up out of the ground, the elbow gives and the wrist stays as it is. Where it stands it stays. */
  private lay() {
    const { body, shown, joint, was } = this, goal = [0, 0, 0], k = this.mode === 'rise' ? ease(0.03, 0.08, this.way()) : this.mode === 'crawl' ? ease(0, 0.2, this.since) : 1;
    for (const i of [0, 1]) {
      const b = B.arm[i], e = b + 2;
      if (!body.alive[b] || !body.alive[b + 1] || !body.alive[e]) continue;
      for (const j of [b, b + 1, e]) this.place(j);
      let moved = false;
      const dead = this.dead && this.lies > 0.2 && body.over(e) < 0.01;
      const planted = this.mode === 'crawl' && this.since > 1 && this.world.boxes.length > 0 && !this.arms.hands[i].swing && this.plan[P.arm[i] + A.reach] > 0.95;
      for (let c = 0; c < 3; c++) goal[c] = joint[e * 3 + c];
      for (let n = 0; n < 6; n++) {
        // A planted palm can turn clear of the platform as the other lifts. Close small gaps without reaching down past a ledge.
        const gap = this.gap(e) + this.hidden(i), down = (dead || (planted && gap < 0.025)) && gap > 0.008 && n < 5;
        if ((gap > -0.004 && !down) || k <= 0) break;
        goal[1] -= (dead ? clamp(gap * (n ? 0.7 : 1), -0.04 * this.s.height, 0.04 * this.s.height) : down ? gap - 0.006 : gap) * k;
        if (this.hidden(i) > 0 || (this.mode === 'rise' && this.rising!.prone)) {
          // Under the trunk, and getting up from the front, a new bend of the elbow would throw the arm round: the whole arm lifts out of the ground in its shoulder.
          const x = joint[e * 3] - joint[b * 3], z = joint[e * 3 + 2] - joint[b * 3 + 2], l = Math.hypot(x, z);
          if (l < 1e-3) break;
          for (const j of [b, b + 1]) { const o = shown.subarray(j * 4, j * 4 + 4); qmul(o, qaxis(q, -z / l, 0, x / l, Math.min(0.1, (-gap * k) / l)), o); }
          this.place(b + 1); this.unroll(b);
        } else this.stretch(b, goal);
        const [x, z, t] = this.wrist[i];
        body.set(e, shown, x, z, t);
        this.place(e);
        moved = true;
      }
      if (!moved) continue;
      for (const j of [b, b + 1, e]) was.set(shown.subarray(j * 4, j * 4 + 4), j * 8);
    }
  }
  /** Arms as drawn one step ago. */
  private readonly prior = new Float64Array(24);
  /** Whatever the steps above add up to: from one step to the next no arm is drawn turning faster than an arm can, nor rolling about its own bone in a jerk. */
  private last() {
    // Crawling begins from lying still: what is drawn beside the body there, out of the ground, goes over into the crawl in no jerk.
    const from = this.mode === 'crawl' ? mix(0.2, 0.6, ease(0.05, 0.3, this.since)) : 0.6;
    const { body, shown, was, prior } = this, turn = [0, 0, 0, 1];
    for (const i of [0, 1]) {
      const b = B.arm[i], e = b + 2;
      let held = false;
      for (const j of [b, b + 1, e]) {
        if (!body.alive[j]) continue;
        const o = shown.subarray(j * 4, j * 4 + 4), p = prior.subarray(j * 4 - 16, j * 4 - 12);
        if (j === e && held) body.set(e, shown, this.wrist[i][0], this.wrist[i][1], this.wrist[i][2]);
        qrel(turn, p, o);
        const far = 2 * Math.acos(Math.min(1, Math.abs(turn[3]))), most = Math.min(from, j === e ? 0.58 : this.mode === 'rise' ? 0.38 : 0.6);
        if (far > most) { held = true; qslerp(o, p, o, most / far); qrel(turn, p, o); }
        if (j === e) { if (far > most) { body.human(e, shown); const a = body.bend(e, shown); for (let c = 0; c < 3; c++) this.wrist[i][c] = a[c]; } continue; }
        const roll = 2 * Math.atan2(turn[1] * (turn[3] < 0 ? -1 : 1), Math.abs(turn[3])), over = roll - clamp(roll, -0.48, 0.48);
        if (over) { held = true; qmul(o, o, qaxis(q, 0, 1, 0, -over)); }
        // Each of the two within its bound, the elbow between them may still snap: a crawling arm that comes to its end stretches no faster than an elbow can.
        if (j === b || this.mode !== 'crawl') continue;
        const had = qrel([0, 0, 0, 1], prior.subarray(b * 4 - 16, b * 4 - 12), p), has = qrel([0, 0, 0, 1], shown.subarray(b * 4, b * 4 + 4), o), folds = 2 * Math.acos(Math.min(1, Math.abs([0, 1, 2, 3].reduce((n, c) => n + had[c] * has[c], 0))));
        if (folds > 0.6) { held = true; qmul(o, shown.subarray(b * 4, b * 4 + 4), qslerp([0, 0, 0, 1], had, has, 0.6 / folds)); }
      }
      // The next step is measured against what is drawn, not against what came before the wrist.
      if (held || this.mode === 'crawl') for (const j of [b, b + 1, e]) was.set(shown.subarray(j * 4, j * 4 + 4), j * 8);
    }
  }
  /** Arms on their way round, behind their body's. */
  private readonly round = [false, false];
  /** Getting up from the back: a hand that the bound above drew through the ground comes out of it by a turn of the whole arm in its shoulder. */
  private clear() {
    const { joint, shown, was } = this;
    for (const b of B.arm) {
      const e = b + 2;
      if (!this.body.alive[b] || !this.body.alive[b + 1] || !this.body.alive[e]) continue;
      for (const j of [b, b + 1, e]) this.place(j);
      // One that swings round lifts in time.
      const deep = this.hidden(b === B.arm[0] ? 0 : 1);
      const over = this.round[b === B.arm[0] ? 0 : 1] ? 0.05 * this.s.height * ease(0.2, 0.3, this.way()) : 0;
      for (let n = 0; n < 6; n++) {
        const gap = this.gap(e), x = joint[e * 3] - joint[b * 3], z = joint[e * 3 + 2] - joint[b * 3 + 2], l = Math.hypot(x, z);
        const soft = gap > -0.004;
        if (gap > over - 0.004 - deep || l < 1e-3 || (soft && n)) break;
        for (const j of [b, b + 1]) {
          const o = shown.subarray(j * 4, j * 4 + 4);
          qmul(o, qaxis(q, -z / l, 0, x / l, soft ? Math.min(0.05, (over - gap) / l) : Math.min(0.1, -gap / l)), o);
        }
        this.place(b + 1); this.place(e);
        this.unroll(b);
      }
      // Out of the ground no faster than an arm turns: the rest in the next steps.
      for (const j of [b, b + 1]) {
        const o = shown.subarray(j * 4, j * 4 + 4), p = this.prior.subarray(j * 4 - 16, j * 4 - 12), far = 2 * Math.acos(Math.min(1, Math.abs(o[0] * p[0] + o[1] * p[1] + o[2] * p[2] + o[3] * p[3])));
        if (far > 0.45) qslerp(o, p, o, 0.45 / far);
      }
      for (const j of [b, b + 1]) was.set(shown.subarray(j * 4, j * 4 + 4), j * 8);
    }
  }
  /** A palm that carries and was drawn a little off the ground by the bounds of its arm goes back down with what shoulder and elbow have left. */
  private touch() {
    const { shown, body, was } = this;
    for (const [i, b] of B.arm.entries()) {
      const e = b + 2, holds = ease(0.6, 0.95, this.plan[P.arm[i] + A.hold]), y0 = this.gap(e);
      if (holds <= 0 || ![b, b + 1, e].every(j => body.alive[j]) || y0 < 0.01 || y0 > 0.12) continue;
      const arm = body.bend(b, shown).slice(), palm = body.bend(e, shown).slice(), fore = body.bend(b + 1, shown).slice(), at = [...arm, fore[0]], m = [...easy[b], limits[b + 1][0], limits[b + 1][1]];
      const height = () => { body.set(b, shown, at[0], at[1], at[2]); body.set(b + 1, shown, at[3], fore[1], fore[2]); body.set(e, shown, palm[0], palm[1], palm[2]); this.place(b + 1); this.place(e); return this.gap(e); };
      for (let step = 0; step < 3; step++) {
        const y = height(), wants = 0.004 + y0 * (1 - holds * (1 - ease(0.06, 0.12, y0)));
        if (y <= wants) break;
        const slope = at.map((x, k) => { at[k] = x + 0.005; const d = (height() - y) / 0.005; at[k] = x; return d * ease(0, 0.08, d < 0 ? m[2 * k + 1] - x : x - m[2 * k]); });
        const by = (wants - y) / (0.002 + slope.reduce((n, x) => n + x * x, 0));
        const from = at.slice(), lies = Math.min(this.gap(b + 1), -0.003), go = (share: number) => { for (let k = 0; k < 4; k++) { const to = from[k] + clamp(slope[k] * by, -0.15, 0.15) * share; at[k] = by * slope[k] > 0 ? Math.max(from[k], Math.min(to, m[2 * k + 1])) : Math.min(from[k], Math.max(to, m[2 * k])); } return height() >= -0.002 && this.gap(b + 1) >= lies; };
        // Only as far as neither the hand nor its forearm goes into the ground for it.
        if (go(1)) continue;
        let most = 0, least = 1;
        for (let n = 0; n < 5; n++) { const half = (most + least) / 2; if (go(half)) most = half; else least = half; }
        go(most);
        break;
      }
      height();
      for (const j of [b, b + 1, e]) was.set(shown.subarray(j * 4, j * 4 + 4), j * 8);
    }
  }
  /** The same at the very end, only what is left of it: the hand goes with its forearm. */
  private rid(fall = 0) {
    const { joint, shown, was } = this;
    for (const i of [0, 1]) {
      const b = B.arm[i], e = b + 2;
      if (![b, b + 1, e].every(j => this.body.alive[j])) continue;
      for (const j of [b, b + 1, e]) this.place(j);
      const gap = fall ? this.gap(e, closed(this.s.palms[i], this.fingers[i])) : this.gap(e) + this.hidden(i), x = joint[e * 3] - joint[b * 3], z = joint[e * 3 + 2] - joint[b * 3 + 2], l = Math.hypot(x, z);
      // Getting up, an arm that is out of the ground has its own pace.
      if (fall && gap > -0.003 && this.mode === 'rise') continue;
      if (fall) {
        // On the back a bent wrist can carry the fingers through the ground. Lift the arm as one
        // and ease off where its shoulder would run out of room.
        const o = shown.subarray(b * 4, b * 4 + 4), wasArm = o.slice(), rises = this.mode === 'rise', m = rises ? easy[b].map((x, k) => mix(limits[b][k], x, ease(0, 0.15, this.since))) : limits[b];
        const wanted = l > 0 ? clamp((-gap - 0.003) / (l + 0.04), 0, 0.28) * fall : 0;
        qmul(o, qaxis(q, -z / (l || 1), 0, x / (l || 1), wanted), o);
        const [u, side, t] = this.body.bend(b, shown);
        const excess = Math.max(m[0] - u, u - m[1], m[2] - side, side - m[3], m[4] - t, t - m[5]);
        if (excess > 0) {
          qmul(o, qaxis(q, -z / (l || 1), 0, x / (l || 1), wanted * (1 - ease(0, 0.2, excess))), wasArm);
          const [a, c, d] = this.body.bend(b, shown);
          this.body.set(b, shown, clamp(a, m[0], m[1]), clamp(c, m[2], m[3]), clamp(d, m[4], m[5]));
        }
        // A nearly overhead arm can only move sideways at its roll stop.
        // Project the lift onto the shoulder angles still free to move.
        if (gap < -0.003) {
          const lower = shown.slice((b + 1) * 4, (e + 1) * 4), palm = closed(this.s.palms[i], this.fingers[i]);
          const height = () => {
            qmul(q, o, qconj([0, 0, 0, 1], wasArm));
            for (const j of [b + 1, e]) qmul(shown.subarray(j * 4, j * 4 + 4), q, lower.subarray((j - b - 1) * 4));
            this.place(b + 1); this.place(e);
            return this.gap(e, palm);
          };
          const angles = this.body.bend(b, shown).slice(), start = angles.slice();
          const turn = () => this.body.set(b, shown, angles[0], angles[1], angles[2]);
          for (let step = 0; step < 4; step++) {
            const y = height();
            if (y >= 0.007) break;
            const slope = angles.map((x, k) => {
              angles[k] = x + 0.005; turn();
              const d = (height() - y) / 0.005;
              angles[k] = x;
              return d * ease(0, 0.08, d > 0 ? m[2 * k + 1] - x : x - m[2 * k]);
            });
            const by = (0.009 - y) * fall / (0.002 + slope.reduce((a, x) => a + x * x, 0));
            for (let k = 0; k < 3; k++) angles[k] = clamp(angles[k] + clamp(slope[k] * by, -0.18, 0.18), Math.max(start[k] - 0.56, m[2 * k]), Math.min(start[k] + 0.56, m[2 * k + 1]));
            turn();
          }
          shown.set(lower, (b + 1) * 4);
        }
        // Follow the chest on the way out of contact too, so the wrist cannot snap back.
        const parent = parentOf[b] * 4;
        const previous = qrel([0, 0, 0, 1], this.before.subarray(parent, parent + 4), this.before.subarray(b * 4, b * 4 + 4));
        qmul(previous, shown.subarray(parent, parent + 4), previous);
        const far = 2 * Math.acos(Math.min(1, Math.abs(o.reduce((n, x, k) => n + x * previous[k], 0))));
        const pace = rises ? 0.38 : 0.18;
        if (far > pace) {
          qslerp(o, previous, o, pace / far);
          const [a, c, d] = this.body.bend(b, shown);
          if (a > m[1] && Math.hypot(a, c) < 2.6) this.body.set(b, shown, m[1], c, d);
        }
        qmul(q, o, qconj([0, 0, 0, 1], wasArm));
        for (const j of [b + 1, e]) { const r = shown.subarray(j * 4, j * 4 + 4); qmul(r, q, r); }
        // What bounded the arm before may have left the wrist a little past its end.
        if (rises) { const l = limits[e], own = this.body.bend(e, shown), c = own.map((x, k) => clamp(x, l[k * 2], l[k * 2 + 1])); if (c.some((x, k) => x !== own[k])) this.body.set(e, shown, c[0], c[1], c[2]); }
        if (rises) for (const j of [b, b + 1, e]) was.set(shown.subarray(j * 4, j * 4 + 4), j * 8);
        continue;
      }
      if (gap > -0.008 || l < 1e-3) continue;
      // Only what an arm may still turn in this step.
      const left = Math.min(...[b, b + 1].map(j => 0.48 - 2 * Math.acos(Math.min(1, Math.abs([0, 1, 2, 3].reduce((n, c) => n + shown[j * 4 + c] * this.before[j * 4 + c], 0))))));
      if (left <= 0) continue;
      qaxis(q, -z / l, 0, x / l, Math.min(0.12, left, (-0.006 - gap) / l));
      for (const j of [b, b + 1, e]) { const o = shown.subarray(j * 4, j * 4 + 4); qmul(o, q, o); was.set(o, j * 8); }
    }
  }
  private wide = 0;
  /** What held the arms while it got up ends with that: how much further they were than they are now fades out, it does not drop away in one tick. */
  private handOver() {
    const { shown, before, left } = this, at = (o: Float64Array, b: number) => o.subarray(b * 4, b * 4 + 4), k = 1 - ease(0, 0.3, this.since), bones = [...B.arm, ...B.fore, ...B.hand], own = bones.map(b => qrel([0, 0, 0, 1], at(shown, parentOf[b]), at(shown, b)));
    if (this.since < 1e-6) bones.forEach((b, i) => { left[i] = qrel([0, 0, 0, 1], own[i], qrel([0, 0, 0, 1], at(before, parentOf[b]), at(before, b))) as number[]; });
    if (k > 0) bones.forEach((b, i) => { if (this.body.alive[b]) qmul(at(shown, b), at(shown, parentOf[b]), qmul(q, own[i], qslerp(q, [0, 0, 0, 1], left[i], k))); });
  }
  private readonly left = [0, 1, 2, 3, 4, 5].map(() => [0, 0, 0, 1]);
  /**
   * Getting up, forearm, wrist and palm go round the own body and not through it: the whole arm turns away from trunk, thighs, shins
   * and boots in its shoulder. Off a leg by the shortest way, off the trunk to its own side: the shortest way from behind to
   * the front leads through. Once it stands that fades within 0.4 s.
   */
  private around() {
    const { joint, shown, was, body } = this, { radius, thigh, shin, ball, com } = this.s, w = this.wide = this.mode === 'rise' ? ease(0.1, 0.22, this.way()) : Math.max(0, this.wide - 1 / 24), bone = [0, 0, 0], palm = [0, 0, 0], from = [0, 0, 0], off = [0, 0, 0], arm = [0, 0, 0], own = [0, 0, 0];
    if (w <= 0) return;
    for (const g of B.leg) for (let l = g; l < g + 3; l++) if (body.alive[l]) this.place(l);
    for (const b of B.arm) {
      const f = b + 1, e = b + 2;
      if (!body.alive[b] || !body.alive[f] || !body.alive[e]) continue;
      for (const j of [b, f, e]) this.place(j);
      qrot(own, shown.subarray(8, 12), [b === B.arm[0] ? 1 : -1, 0, 0]);
      // Out of one it may come into the next: more than one look.
      let left = 0.6;
      for (let n = 0; n < 8 && left > 0; n++) for (const l of [0, ...body.alive[10] ? [10, 11, 12] : [], ...body.alive[13] ? [13, 14, 15] : []]) for (const m of [0.5, 1, 2]) {
        if (!body.alive[l]) continue;
        const part = l ? (l - 10) % 3 : 3;
        if (part === 3) for (let c = 0; c < 3; c++) bone[c] = joint[6 + c] - joint[c];
        else qrot(bone, shown.subarray(l * 4, l * 4 + 4), part === 2 ? [0, 0, ball] : [0, part ? -shin : -thigh, 0]);
        if (m === 2) qrot(palm, shown.subarray(e * 4, e * 4 + 4), com[e]);
        let t = 0, long = 0;
        for (let c = 0; c < 3; c++) { from[c] = m === 2 ? joint[e * 3 + c] + palm[c] : mix(joint[f * 3 + c], joint[e * 3 + c], m); arm[c] = from[c] - joint[b * 3 + c]; from[c] -= joint[l * 3 + c]; t += from[c] * bone[c]; long += bone[c] * bone[c]; }
        t = clamp(t / long, 0, 1);
        for (let c = 0; c < 3; c++) off[c] = from[c] - bone[c] * t;
        const d = Math.hypot(off[0], off[1], off[2]), need = w * (part === 3 ? 0.8 * mix(radius[0], radius[2], t) : 1.15 * radius[l]) + (m === 2 ? 1 : 0.4) * w * radius[m < 1 ? f : e];
        if (d >= need || d < 1e-4) continue;
        for (let c = 0; c < 3; c++) off[c] = part === 3 ? own[c] : off[c] / d;
        const x = arm[1] * off[2] - arm[2] * off[1], y = arm[2] * off[0] - arm[0] * off[2], z = arm[0] * off[1] - arm[1] * off[0], size = Math.hypot(x, y, z);
        if (size < 1e-6) continue;
        const by = Math.min(left, (need - d) / size);
        left -= by;
        for (const j of [b, f, e]) { const o = shown.subarray(j * 4, j * 4 + 4); qmul(o, qaxis(q, x / size, y / size, z / size, by), o); if (j < e) was.set(o, j * 8); }
        this.place(f); this.place(e);
      }
    }
  }
  /** How far the drawn neck bends back beyond the body's, rad. */
  private craned = 0;
  /**
   * Whoever crawls lifts the face to where he is going, or a camera from above sees nothing but cap and hair. Drawn only: the
   * body keeps its neck, so nothing else moves with it. A neck and its throat give 0.5 rad more than the limit of the body.
   */
  private look(dt: number) {
    const o = this.shown.subarray(12, 16), f = qrot([0, 0, 0], o, [0, 0, 1]), l = Math.hypot(f[0], f[2]);
    const want = this.mode === 'crawl' && !this.dead && l > 0.3 ? clamp(0.23 - Math.atan2(f[1], l), 0, 0.5) * ease(0.6, 1.6, this.since) : 0;
    this.craned += (want - this.craned) * follow(this.mode === 'crawl' ? 4 : 8, dt);
    if (this.craned > 1e-3 && l > 1e-3) qmul(o, qaxis(q, -f[2] / l, 0, f[0] / l, this.craned), o);
  }
  private slept = false;
  private dozes = 0;
  private readonly shell: Float64Array[];
  private readonly joint = new Float64Array(N * 3);
  /** Deepest skin point of body b below the ground, drawn at its joint; `v` is the way there. */
  private deep(b: number) {
    const P = this.shell[b], Q = this.shown, o = b * 4, J = this.joint, jx = J[b * 3], jy = J[b * 3 + 1], jz = J[b * 3 + 2], qx = Q[o], qy = Q[o + 1], qz = Q[o + 2], qw = Q[o + 3];
    let most = 0;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x), wx = x + qw * tx + qy * tz - qz * ty, wy = y + qw * ty + qz * tx - qx * tz, wz = z + qw * tz + qx * ty - qy * tx;
      if (this.world.flat && !this.world.boxes.length && jy + wy > -most) continue;
      // Deeper inside a box than this it is beside the box, not on it.
      const d = this.world.top(jx + wx, jz + wz, jy + wy + 0.07) - jy - wy;
      if (d > most) { most = d; v[0] = wx; v[1] = wy; v[2] = wz; }
    }
    return most;
  }
  private place(b: number) {
    const J = this.joint, p = parentOf[b], i = b === 4 ? 0 : b === 7 ? 1 : -1;
    if (b === B.chest || b === B.head) this.skin.above(b, this.shown, w3);
    else qrot(w3, this.shown.subarray(p * 4, p * 4 + 4), i < 0 ? this.s.offset[b] : this.solved.shoulder[i]);
    for (let k = 0; k < 3; k++) J[b * 3 + k] = J[p * 3 + k] + w3[k];
  }
  private lift = 0;
  private nape = 0;
  private readonly nod = [0, 0];
  /** How far a living head was turned out of the ground a tick ago, about which level line: it goes on from there, or it would tip over whenever its lowest point goes from one cheek to the other. */
  private readonly tilted = [0, 0];
  /** How far the lowest skin point of b is above the ground (below it: negative); `v` is the way there. */
  gap(b: number, P = this.shell[b]) {
    const Q = this.shown, o = b * 4, J = this.joint, jx = J[b * 3], jy = J[b * 3 + 1], jz = J[b * 3 + 2], qx = Q[o], qy = Q[o + 1], qz = Q[o + 2], qw = Q[o + 3];
    let least = Infinity;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x), wx = x + qw * tx + qy * tz - qz * ty, wy = y + qw * ty + qz * tx - qx * tz, wz = z + qw * tz + qx * ty - qy * tx;
      const d = jy + wy - this.world.top(jx + wx, jz + wz, jy + wy + 0.07);
      if (d < least) { least = d; v[0] = wx; v[1] = wy; v[2] = wz; }
    }
    return least;
  }
  /** Lying and crawling: skin that would show below the ground is lifted out, trunk first, then every limb about its joint. */
  private afloat() {
    const { joint, hip, shown, s } = this, out = 0.003;
    for (let k = 0; k < 3; k++) joint[k] = hip[k];
    // A cut thigh shares the hip shell. Roll it clear before a deep contact under the stump hoists the whole trunk.
    if (this.mode === 'crawl' && this.since < 1 && B.hand.every(b => this.body.alive[b]) && B.leg.some(b => !this.body.alive[b])) {
      const turn = shown.subarray(0, 4), d = this.deep(0), [x, , z] = qrot([0, 0, 0], turn, [0, -1, 0]), l = Math.hypot(x, z);
      if (d > 0.032 * s.height && l > 1e-4 && x * v[0] + z * v[2] > 0) {
        const by = ease(0.032, 0.048, d / s.height) * 0.18 * (1 - ease(0.75, 1, this.since));
        qmul(turn, qaxis(q, -z / l, 0, x / l, by), turn);
      }
    }
    this.place(1); this.place(2);
    let trunk = Math.max(this.deep(0), this.deep(1), this.deep(2)) - out;
    // Dead on an arm, the trunk lies on top of it; a big belly lies high enough.
    // The seat of a thigh belongs to the trunk: turning the leg about the hip would lift it by nothing and throw the foot up.
    let seat = 0;
    if (this.mode !== 'rise')
      for (const b of this.dead && !s.rocks ? [...B.leg, ...B.arm] : B.leg) {
        if (!this.body.alive[b]) continue;
        this.place(b);
        const d = this.deep(b) - out;
        if (d > 0) seat = Math.max(seat, d * clamp(1.4 - (2 * Math.hypot(v[0], v[2])) / (b < 10 ? s.upper : s.thigh), 0, 1));
      }
    // Rolling over to crawl it lies on that leg for a moment: the leg gives way, the body is not heaved up over it.
    if (this.mode === 'crawl') seat *= ease(1, 1.6, this.since);
    this.seat += clamp(seat - this.seat, -0.012, 0.012) * s.at[0][1];
    trunk = Math.max(trunk, this.seat, 0) + this.nape;
    this.lift = trunk = this.lift + clamp(trunk - this.lift, -0.012, this.mode === 'crawl' ? Math.min(0.03, 0.008 * s.height) : 0.03);
    if (trunk > 0) {
      hip[1] += trunk;
      for (let b = 0; b < 3; b++) joint[b * 3 + 1] += trunk;
    }
    for (let b = 3; b < N; b++) {
      if (!this.body.alive[b]) continue;
      this.place(b);
      if (b >= 4 && b < 10) this.body.human(b, shown);
      const free = this.mode === 'rise' && b >= 10 ? 1 - this.lock : 1;
      if (b >= 10 && this.lock < 1) {
        const o = shown.subarray(b * 4, b * 4 + 4);
        for (let k = 0; k < 4; k++) keep[k] = o[k];
        this.body.human(b, shown);
        if (this.lock > 0) qslerp(o, keep, o, 1 - this.lock);
      }
      if (free <= 0) continue;
      const tilts = b === B.head && this.mode === 'crawl' && !this.dead, tilted = this.tilted;
      if (tilts) {
        tilted[0] *= 0.9; tilted[1] *= 0.9;
        const by = Math.hypot(tilted[0], tilted[1]);
        if (by > 1e-4) { qmul(shown.subarray(12, 16), qaxis(q, tilted[0] / by, 0, tilted[1] / by, by), shown.subarray(12, 16)); this.place(b); }
      } else if (b === B.head) tilted[0] = tilted[1] = 0;
      for (let n = 0; n < (b >= 4 && (b - 4) % 3 === 0 && !this.body.alive[b + 1] ? 6 : 2); n++) {
        if (n && b === B.head) this.place(b);
        const d = this.deep(b) - out;
        if (d <= 0) break;
        if (b >= 4 && (b - 4) % 3 === 1) {
          // Elbows and knees only fold: the end of the limb goes up as far as needed.
          const far = b >= 10 ? s.shin : s.fore, share = clamp(Math.hypot(v[0], v[1], v[2]) / far, 0.4, 1);
          this.place(b + 1);
          this.raise(b - 1, (d / share) * free);
          this.place(b);
          continue;
        }
        const l = Math.hypot(v[0], v[2]), a = Math.min(0.6, d / Math.max(l, 0.35 * s.radius[b], 0.02)) * free;
        // About the level line across the limb, so that its far end rises.
        const x = l > 1e-4 ? -v[2] / l : 1, z = l > 1e-4 ? v[0] / l : 0;
        qaxis(q, x, 0, z, a);
        if (tilts) { tilted[0] += x * a; tilted[1] += z * a; }
        // A thigh turns alone, the shin stays as it lies; so does an upper arm of the dead.
        const thigh = b === B.leg[0] || b === B.leg[1] || (this.dead && (b === B.arm[0] || b === B.arm[1])), end = b < 4 || thigh ? b : b + 2 - ((b - 4) % 3);
        for (let c = b; c <= end; c++) qmul(shown.subarray(c * 4, c * 4 + 4), q, shown.subarray(c * 4, c * 4 + 4));
        if (thigh) this.body.human(b + 1, shown);
      }
      if (b === B.head && this.dead) {
        // The head lies on the ground: it nods down where it would hover. A neck at its end takes the trunk along instead, slowly.
        this.place(b);
        this.gap(b);
        const n = Math.hypot(v[0], v[2]);
        // One turn that grows and shrinks bit by bit: the lowest point may change from nose to ear in one tick, the head does not follow it over.
        const nod = this.nod, by = Math.hypot(nod[0], nod[1]), dx = n > 1e-4 ? v[2] / n : 0, dz = n > 1e-4 ? -v[0] / n : 0;
        if (by > 1e-4) qmul(shown.subarray(12, 16), qaxis(q, nod[0] / by, 0, nod[1] / by, by), shown.subarray(12, 16));
        this.body.human(b, shown);
        this.place(b);
        // A broad belly rolls the trunk on after impact. A partly turned cheek
        // catches as it crosses the ground. Face down or fully on one side it rolls free.
        if (s.rocks && this.body.stout && this.lies > 0) {
          const from = this.landedTurn, neck = this.sheet.neck, side = Math.abs(from) / neck;
          const drag = ease(0.5, 0.95, Math.abs(this.fallTo[1])) * ease(0.1, 0.7, this.lies)
            * ease(0.15, 0.45, side) * (1 - ease(0.8, 1, side));
          const [x, z, turn] = this.body.bend(b, shown);
          if (drag && turn * from < 0 && Math.abs(turn - from) > neck) {
            this.body.set(b, shown, x, z, mix(turn, from + Math.sign(turn) * neck, drag));
            this.place(b);
          }
        }
        const gap = this.gap(b), l = Math.max(n, 0.35 * s.radius[b]);
        const along = nod[0] * dx + nod[1] * dz, step = Math.max(-Math.max(0, along), clamp((0.15 * (gap - out)) / l, -0.012, this.body.touch[b] ? 0.012 : 0));
        nod[0] += dx * step; nod[1] += dz * step;
        // Too deep although it nods another way: that goes first, before the trunk comes up.
        const size = Math.hypot(nod[0], nod[1]) || 1, most = Math.min(1, 0.35 / size, along + step <= 1e-6 && gap < 0 ? Math.max(0, 1 - 0.012 / size) : 1), nods = size < 1 && size * most > 1e-3;
        nod[0] *= most; nod[1] *= most;
        this.nape = clamp(this.nape + clamp(nods ? -gap : -gap - 0.015, -0.003, nods ? 0 : 0.003) * s.at[0][1], 0, 0.06 * s.at[0][1]);
      }
      if (b < 4 || (b - 4) % 3 < 2) continue;
      // A hand or a foot that points down: the whole limb bends to lift it.
      const left = (this.deep(b) - out) * free;
      if (left > 0.002) this.raise(b - 2, left);
      if (b >= 10 && this.dead && this.mode === 'fall') { this.straightens(b); this.settles(b); }
    }
    if (this.dead && this.mode === 'fall') for (const b of B.arm) if (this.body.alive[b]) this.sink(b);
  }
  /**
   * The trunk of a dead body is drawn higher than it lies where an arm is under it. Its arms do not go up with it: from the shoulder, the elbow, then the wrist
   * they come down to where they really lie, on the ground or on the body.
   */
  private sink(b: number) {
    const { shown, joint, body, s } = this, c = [0, 0, 0], P = b + 2;
    if (!body.alive[b + 1]) return;
    // If a raised forearm stalls nearly level, let it drop once the shoulder settles.
    const hand = body.alive[P] ? body.over(P) : 0, elbow = this.lies > 0.3 && this.lies <= 0.5 ? body.over(b + 1) : 0;
    const stalled = elbow > 0.18 * s.height && hand > elbow && hand - elbow < 0.08 * s.height && Math.hypot(...body.V.subarray(P * 3, P * 3 + 3)) < 0.4 * s.height;
    const lies = body.alive[P] && (hand < 0.01 || ((this.lies > 0.5 || stalled) && this.gap(P) > 0.025)), w = ease(0, 0.3, this.lies);
    // Lifted with the trunk, the arm is clear of the ground as its body has it: no need to bend it out, and its wrist keeps the way it lies.
    if (w > 0) for (let e = b; e <= P; e++) { const o = shown.subarray(e * 4, e * 4 + 4); qslerp(o, o, body.Q.subarray(e * 4, e * 4 + 4), w); }
    if (body.alive[P]) this.dangle(P);
    for (const on of [b, b + 1, P]) {
      if (!body.alive[on]) break;
      const end = body.alive[P] ? P : b + 1, ox = joint[on * 3], oz = joint[on * 3 + 2];
      for (let e = on; e <= end; e++) this.place(e);
      qrot(c, shown.subarray(end * 4, end * 4 + 4), s.com[end]);
      const high = lies ? 1 : joint[end * 3 + 1] + c[1] - body.X[end * 3 + 1] - 0.006, ex = joint[end * 3] + c[0] - ox, ez = joint[end * 3 + 2] + c[2] - oz, l = Math.hypot(ex, ez);
      if (high < 0.002 || l < 0.05) continue;
      let a = Math.min(0.35, high / l);
      // No further than until the first of its skin touches.
      for (let e = on; e <= end; e++) {
        const S = this.shell[e], jx = joint[e * 3], jy = joint[e * 3 + 1], jz = joint[e * 3 + 2], qx = shown[e * 4], qy = shown[e * 4 + 1], qz = shown[e * 4 + 2], qw = shown[e * 4 + 3];
        for (let i = 0; i < S.length; i += 3) {
          const sx = S[i], sy = S[i + 1], sz = S[i + 2], tx = 2 * (qy * sz - qz * sy), ty = 2 * (qz * sx - qx * sz), tz = 2 * (qx * sy - qy * sx);
          const x = jx + (sx + qw * tx + qy * tz - qz * ty), z = jz + (sz + qw * tz + qx * ty - qy * tx), d = ((x - ox) * ex + (z - oz) * ez) / l, y = jy + (sy + qw * ty + qz * tx - qx * tz);
          if (d > 0.02) a = Math.min(a, Math.max(0, y - this.world.top(x, z, y + 0.07) - 0.003) / d);
        }
      }
      qaxis(q, ez / l, 0, -ex / l, a);
      for (let e = on; e <= b + 2; e++) qmul(shown.subarray(e * 4, e * 4 + 4), q, shown.subarray(e * 4, e * 4 + 4));
      for (let e = on; e <= b + 2; e++) this.place(e);
    }
  }
  /** A dead hand with nothing under it hangs from its wrist: that rolls and bends to where the hand lies lowest, as far as it goes. */
  private dangle(h: number) {
    const { body, shown } = this, own = this.hung[h === B.hand[0] ? 0 : 1], m = limits[h], c = body.bend(h, shown).slice(), step = 0.1;
    for (const j of [h - 2, h - 1, h]) this.place(j);
    const low = (z: number, t: number) => { body.set(h, shown, c[0], clamp(c[1] + z, m[2], m[3]), clamp(c[2] + t, m[4], m[5])); return this.gap(h); };
    const w = body.asleep ? 0 : ease(0.2, 0.5, this.lies) * ease(0.004, 0.012, low(own[0], own[1]) / this.s.height);
    if (w > 0) {
      const z = low(own[0] - step, own[1]) - low(own[0] + step, own[1]), t = low(own[0], own[1] - step) - low(own[0], own[1] + step), l = Math.hypot(z, t);
      // Slowly where it hardly gets lower: it would swing to and fro.
      if (l > 1e-5) for (const [k, d] of [[0, z], [1, t]]) own[k] = clamp(own[k] + (d / Math.max(l, 0.008)) * 0.025 * this.beat * w, k ? m[4] - c[2] : m[2] - c[1], k ? m[5] - c[2] : m[3] - c[1]);
    }
    low(own[0], own[1]);
  }
  private readonly hung = [[0, 0], [0, 0]];
  /** A dead arm b as drawn turns no further than its joint, but for a little across the chest. */
  private ends(b: number) {
    const { body, shown } = this, m = limits[b];
    if (!body.alive[b] || !body.alive[b + 1]) return;
    const own = body.bend(b, shown).slice(), c = own.map((x, k) => clamp(x, m[k * 2] - (b === B.arm[0] && k === 1 ? 0.3 : 0), m[k * 2 + 1] + (b === B.arm[1] && k === 1 ? 0.3 : 0)));
    const f = body.bend(b + 1, shown).slice();
    if (f[0] >= limits[b + 1][0] && f[0] <= limits[b + 1][1] && c.every((x, k) => x === own[k])) return;
    body.set(b, shown, c[0], c[1], c[2]); body.set(b + 1, shown, clamp(f[0], limits[b + 1][0], limits[b + 1][1]), f[1], f[2]);
  }
  /** A wrist can settle inside a thigh when the drawn arm lags behind the body. Slide it sideways without lifting it off the ground. */
  private freeWrists() {
    const { joint, shown, body, s } = this, w = ease(1.2, 1.8, this.lies);
    for (const g of B.leg) for (let l = g; l <= g + 2; l++) this.place(l);
    for (const b of B.arm) {
      const h = b + 2;
      if (!body.alive[h] || !body.alive[b + 1] || !body.alive[b]) continue;
      for (let j = b; j <= h; j++) this.place(j);
      for (const g of B.leg) for (let l = g; l <= g + 1; l++) {
        if (!body.alive[l]) continue;
        const r = l * 3, x = joint[h * 3] - joint[r], y = joint[h * 3 + 1] - joint[r + 1], z = joint[h * 3 + 2] - joint[r + 2];
        const u = joint[r + 3] - joint[r], v = joint[r + 4] - joint[r + 1], a = joint[r + 5] - joint[r + 2];
        const t = clamp((x * u + y * v + z * a) / (u * u + v * v + a * a), 0, 1), depth = w * s.radius[l] - Math.hypot(x - u * t, y - v * t, z - a * t);
        if (depth <= 0) continue;
        const dx = joint[h * 3] - joint[b * 3], dz = joint[h * 3 + 2] - joint[b * 3 + 2], by = Math.sign((x - u * t) * dz - (z - a * t) * dx) * Math.min(0.35, depth / Math.hypot(dx, dz));
        for (let j = b; j <= h; j++) { const o = shown.subarray(j * 4, j * 4 + 4); qmul(o, qaxis(q, 0, 1, 0, by), o); }
        this.place(b + 1); this.place(h);
      }
    }
  }
  /** What is drawn of a dead body that lies moves no faster than the body may. */
  private ebb(dt: number) {
    // When a heel swings well above the hip after landing, let the whole leg drop while the knee is still clear.
    if (this.lies > 0.1) for (const b of B.leg) if (this.body.alive[b + 2]) {
      const { joint, shown, s } = this;
      for (let j = b; j <= b + 2; j++) this.place(j);
      const h = b * 3, k = h + 3, f = h + 6, x = joint[f] - joint[h], z = joint[f + 2] - joint[h + 2], l = Math.hypot(x, z);
      const knee = joint[k + 1] - this.world.top(joint[k], joint[k + 2], joint[k + 1]);
      const w = ease(0.1, 0.35, this.lies) * ease(0.15, 0.22, (joint[f + 1] - joint[h + 1]) / s.height) * ease(0.08, 0.16, knee / s.height);
      if (!w || l <= 0.1) continue;
      qaxis(q, z / l, 0, -x / l, 0.38 * w);
      for (let j = b; j <= b + 2; j++) { const o = shown.subarray(j * 4, j * 4 + 4); qmul(o, q, o); }
    }
    if (this.lies > 1.2) this.freeWrists();
    // A nearly straight leg can balance with its thigh level and its knee high.
    // Roll it downhill about the hip-to-ankle line so the planted foot stays put.
    if (this.lies > 1.4) {
      const { joint, s, shown } = this;
      joint.set(this.hip, 0);
      for (const b of B.leg) if (this.body.alive[b + 2]) {
        this.place(b); this.place(b + 1); this.place(b + 2);
        const h = b * 3, k = h + 3, f = h + 6, up = (joint[k + 1] - this.world.top(joint[k], joint[k + 2], joint[k + 1]) - s.radius[b + 1]) / s.shin;
        // Even a bent leg can balance on its heel with the knee above the hip.
        const tilt = (joint[k + 1] - joint[h + 1]) / s.thigh, bend = this.body.bend(b + 1, shown)[0];
        const level = (1 - ease(0.1, 0.3, Math.abs(tilt))) * (1 - ease(0.7, 0.9, bend));
        // Let the heel finish sliding first, while it can still open the knee.
        const raised = ease(2.5, 2.95, this.lies) * ease(0.08, 0.16, tilt) * ease(0.42, 0.55, (joint[k + 1] - joint[f + 1]) / s.shin) * (1 - ease(1, 1.3, bend));
        const w = ease(0.5, 0.58, up) * ease(1.4, 2.1, this.lies) * Math.max(level, raised);
        if (!w) continue;
        const x = joint[f] - joint[h], y = joint[f + 1] - joint[h + 1], z = joint[f + 2] - joint[h + 2], l = Math.hypot(x, y, z) || 1;
        const sign = clamp((x * (joint[k + 2] - joint[h + 2]) - z * (joint[k] - joint[h])) / (l * s.shin * 0.08), -1, 1);
        const by = sign * 0.39 * w;
        if (!by) continue;
        qaxis(q, x / l, y / l, z / l, by);
        for (const j of [b, b + 1]) { const o = shown.subarray(j * 4, j * 4 + 4); qmul(o, q, o); }
      }
    }

    const { was, shown, hip } = this, most = this.body.hush * 3 * dt, step = [0, 1, 2].map(k => hip[k] - this.seatAt[k]), way = Math.hypot(...step), goes = Math.min(way, most / 3 * this.s.height, this.pace[N] + 0.09 * dt * this.s.height);
    if (this.ebbs && way > goes) for (let k = 0; k < 3; k++) hip[k] = this.seatAt[k] + (step[k] * goes) / way;
    this.pace[N] = this.ebbs ? goes : way;
    for (let k = 0; k < 3; k++) this.seatAt[k] = hip[k];
    const turn = (a: Vec, b: Vec) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
    const then = this.ebbed.slice();
    for (let from = 0; from < N; from += from < 4 ? 1 : 3) {
      // A limb goes its way as one: each part for itself, elbow and wrist would open where they cannot.
      const to = from < 4 ? from + 1 : from + 3;
      if (from === B.arm[0] || from === B.arm[1]) this.ends(from);
      let share = 1;
      for (let b = from; b < to; b++) {
        const own = this.body.Q.subarray(b * 4, b * 4 + 4), lay = this.laid.subarray(b * 4, b * 4 + 4), moved = turn(own, lay), far = turn(shown.subarray(b * 4, b * 4 + 4), this.ebbed.subarray(b * 4, b * 4 + 4));
        lay.set(own);
        // It gathers pace and loses it again: no tick stands out. What has come to rest stays as it is drawn while its body does: the corrections above may go over to another way out of the ground.
        const may = Math.min(most, this.pace[b] + 0.5 * dt, Math.max(moved, 0.2 * far)) * Math.max(ease(0.0003, 0.0012, moved), ease(0.0005, 0.002, this.pace[b]), ease(0.03, 0.06, far));
        if (this.ebbs && far > may) share = Math.min(share, may / far);
      }
      for (let b = from; b < to; b++) {
        const o = shown.subarray(b * 4, b * 4 + 4), last = this.ebbed.subarray(b * 4, b * 4 + 4);
        this.pace[b] = turn(o, last) * share;
        if (share < 1) qslerp(o, last, o, share);
        last.set(o);
        if (b >= 4) was.set(o, b * 8);
      }
      // Halfway from one way to lie to another a shoulder or a wrist would turn further than in either.
      if (from === B.arm[0] || from === B.arm[1]) { this.ends(from); [from, from + 1].forEach(j => { const o = shown.subarray(j * 4, j * 4 + 4); this.ebbed.set(o, j * 4); was.set(o, j * 8); }); }
      const h = from + 2, hand = shown.subarray(h * 4, h * 4 + 4);
      if ((from === B.arm[0] || from === B.arm[1]) && this.body.alive[h]) {
        const own = this.body.bend(h, shown), m = limits[h], c = [0, 1, 2].map(k => clamp(own[k], m[k * 2], m[k * 2 + 1]));
        if (c.some((x, k) => x !== own[k])) { this.body.set(h, shown, c[0], c[1], c[2]); this.ebbed.set(hand, h * 4); was.set(hand, h * 8); }
        for (const k of [0, 1, 2]) this.wrist[from === B.arm[0] ? 0 : 1][k] = c[k];
      }
      // Back within its joints, but not in a jerk either.
      if (this.ebbs && (from === B.arm[0] || from === B.arm[1]) && most > 0.045 * this.beat) this.alongChest(from, then, most);
      else if (this.ebbs && (from === B.arm[0] || from === B.arm[1])) for (let b = from; b < to; b++) {
        const o = shown.subarray(b * 4, b * 4 + 4), last = then.subarray(b * 4, b * 4 + 4), far = turn(o, last), limit = Math.max(most, 0.045 * this.beat);
        // The shoulder can hit its back stop and brake the forearm. Carry that slower speed into the next tick.
        if (b === from + 1 && far + 0.25 * dt < this.pace[b] && this.body.bend(from, shown)[0] >= limits[from][1] - 1e-6) this.pace[b] = far;
        if (far <= limit) continue;
        const goal = this.body.bend(b, shown).slice(), l = limits[b];
        qslerp(o, last, o, limit / far);
        // The shortest way may lead out of the shoulder: then along its angles, as far as one step goes.
        const within = (x: number, k: number) => clamp(x, l[k * 2] - 0.012, l[k * 2 + 1] + 0.012);
        const [, side, roll] = this.body.bend(b, shown), low = l[2] - (from === B.arm[0] ? 0.32 : 0.02), high = l[3] + (from === B.arm[1] ? 0.32 : 0.02);
        if (b === from && (roll < l[4] - 0.02 || roll > l[5] + 0.02 || side < low || side > high)) {
          o.set(last);
          const start = this.body.bend(b, shown).slice();
          for (let w = 1; w > 0.01; w *= 0.8) { this.body.set(b, shown, mix(start[0], goal[0], w), clamp(mix(start[1], goal[1], w), low, high), clamp(mix(start[2], goal[2], w), l[4] - 0.02, l[5] + 0.02)); if (turn(o, last) <= limit) break; }
        }
        // The hand follows a forearm that was held back: no further than its wrist bends.
        if (b === h && this.body.alive[h]) { const own = this.body.bend(h, shown), c = [0, 1, 2].map(k => within(own[k], k)); if (c.some((x, k) => x !== own[k])) this.body.set(h, shown, c[0], c[1], c[2]); }
        this.ebbed.set(o, b * 4); was.set(o, b * 8);
      }
    }
    this.ebbs = true;
  }
  /** During impact the chest carries the arm `from` along, only its joints open and close at that pace, against how all was drawn `then`: halfway between two ways in the world a shoulder or an elbow would turn beyond its stops. */
  private alongChest(from: number, then: Float64Array, most: number) {
    const { shown } = this, at = (o: Float64Array, b: number) => o.subarray(b * 4, b * 4 + 4), arm = [from, from + 1, from + 2], aims = arm.map(b => qrel([0, 0, 0, 1], at(shown, parentOf[b]), at(shown, b)) as number[]);
    arm.forEach((b, i) => {
      const last = qrel([0, 0, 0, 1], at(then, parentOf[b]), at(then, b)), aim = aims[i], far = 2 * Math.acos(Math.min(1, Math.abs(aim.reduce((n, x, k) => n + x * last[k], 0))));
      qmul(at(shown, b), at(shown, parentOf[b]), far > most ? qslerp(aim, last, aim, most / far) : aim);
      this.ebbed.set(at(shown, b), b * 4); this.was.set(at(shown, b), b * 8);
    });
  }
  private ebbs = false;
  private readonly pace = new Float64Array(N + 1);
  private readonly seatAt = [0, 0, 0];
  private readonly laid = new Float64Array(N * 4);
  private readonly ebbed = new Float64Array(N * 4);
  private readonly drawnBy = [0, 0];
  /** How much higher elbows and knees are held than planned, so that they stay out of the ground. */
  private readonly bow = [0, 0, 0, 0];
  /** Crawling: hands and a whole leg's foot are drawn where they were put, on the ground, and the body goes past them. */
  private bear() {
    const { plan, shown, joint, body } = this, w = ease(0.35, 0.9, this.since), goal = [0, 0, 0], side = [0, 0, 0];
    if (w <= 0) return void this.drawnBy.fill(0);
    // An arm that is a touch too short draws the trunk along, not the hand.
    const arm = (this.s.upper + this.s.fore) * 0.995;
    let wx = 0, wz = 0;
    for (const i of [0, 1]) {
      const b = B.arm[i], o = P.arm[i];
      this.place(b);
      if (!body.alive[b + 2] || !body.alive[b + 1] || plan[o + A.reach] < 0.5 || this.arms.hands[i].swing) continue;
      const dx = plan[o + A.hand] - joint[b * 3] - wx, dy = plan[o + A.hand + 1] - joint[b * 3 + 1], dz = plan[o + A.hand + 2] - joint[b * 3 + 2] - wz, l = Math.hypot(dx, dz), over = l - Math.sqrt(Math.max(0, arm * arm - dy * dy));
      if (over > 0) { wx += (dx / l) * over; wz += (dz / l) * over; }
    }
    const far = Math.hypot(wx, wz), most = far > 0.12 * arm ? (0.12 * arm) / far : 1, by = this.drawnBy;
    // Quickly there, slowly back.
    atMost([wx, wz].map((want, c) => want * most * w - by[c]), (far > Math.hypot(by[0], by[1]) ? 0.05 : 0.01) * arm).forEach((d, c) => { by[c] += d; });
    for (const c of [0, 1]) { this.hip[c * 2] += by[c]; for (let b = 0; b < N; b++) joint[b * 3 + c * 2] += by[c]; }
    for (let k = 0; k < 4; k++) {
      const i = k & 1, leg = k > 1, b = leg ? B.leg[i] : B.arm[i], o = leg ? P.leg[i] : P.arm[i], e = b + 2;
      if (!body.alive[b] || !body.alive[b + 1] || !body.alive[e] || (leg ? plan[o + L.free] > 0.5 : plan[o + A.reach] < 0.5)) continue;
      const to = o + (leg ? L.ankle : A.hand), pole = o + (leg ? L.kneeTo : A.elbowTo), turn = o + (leg ? L.turn : A.turn), swings = (leg ? this.arms.feet : this.arms.hands)[i].swing;
      this.place(b); this.place(b + 1); this.place(e);
      for (let c = 0; c < 3; c++) { goal[c] = joint[e * 3 + c] + (plan[to + c] - joint[e * 3 + c]) * w; side[c] = plan[pole + c] * w + ((joint[(b + 1) * 3 + c] - (joint[b * 3 + c] + joint[e * 3 + c]) / 2) / (leg ? this.s.shin : this.s.fore)) * (1 - w); }
      const own = shown.subarray(e * 4, e * 4 + 4), flat = qslerp([0, 0, 0, 1], own, plan.subarray(turn, turn + 4), w);
      // Elbow and knee come out of the ground first, then palm or foot are laid on it.
      let up = 0;
      const first = side.slice(), down = goal[1] - joint[b * 3 + 1], steep = leg || this.world.top(joint[b * 3], joint[b * 3 + 2], joint[b * 3 + 1]) < this.world.top(goal[0], goal[2], goal[1] + 0.05) + 0.04 ? 0 : ease(0.5, 0.95, -down / Math.hypot(goal[0] - joint[b * 3], down, goal[2] - joint[b * 3 + 2]));
      for (let n = 0; n < 9; n++) {
        // Hanging down over an edge, "up" would change nothing: there the elbow goes ahead, away from the wall.
        side[0] = first[0] + Math.sin(this.intent.yaw) * this.bow[k] * steep; side[1] = first[1] + this.bow[k]; side[2] = first[2] + Math.cos(this.intent.yaw) * this.bow[k] * steep;
        this.bend(b, goal, side);
        for (let c = 0; c < 4; c++) own[c] = flat[c];
        if (!leg) {
          // A palm turns with the forearm where the wrist would end; forced further it would stand on its edge.
          this.place(b + 1); this.place(e);
          const along = Math.atan2(joint[e * 3] - joint[(b + 1) * 3], joint[e * 3 + 2] - joint[(b + 1) * 3 + 2]), f = qrot(v, flat, [0, -1, 0]), far = wrap(Math.atan2(f[0], f[2]) - along), off = Math.abs(far) > 2.2 && far * this.edge[k] < 0 ? far - Math.sign(far) * 2 * Math.PI : far, over = off - clamp(off, -0.6, 0.6);
          this.edge[k] = off;
          if (over) qmul(own, qaxis(q, 0, 1, 0, -over), own);
        }
        body.human(e, shown);
        this.place(b + 1); this.place(e);
        const bow = up < 6 ? this.gap(b + 1) : 0;
        if (bow < -0.004 && this.bow[k] < 6) { this.bow[k] += 0.25 + 0.25 * this.bow[k]; up++; continue; }
        if (!up && bow > 0.02 && !n) this.bow[k] = Math.max(0, this.bow[k] - 0.03);
        const gap = this.gap(e) - 0.002;
        if (Math.abs(gap) < 0.001 || (swings && gap > 0)) break;
        goal[1] -= gap * w;
        // Folding over a planted hand can tip it onto its fingers. Do not
        // chase that height past the shoulder before the elbow has turned.
        if (!leg && !swings && this.arms.tipped[i] > this.arms.palm[i] && -down < 0.6 * arm)
          goal[1] = Math.min(goal[1], this.arms.high[i] + 0.06 * arm * this.beat);
      }
      if (this.swivel(b, goal, side)) { body.human(e, shown); this.place(b + 1); this.place(e); }
      // Last of all as it is turned now: that always lands.
      const gap = this.gap(e) - 0.002;
      if (Math.abs(gap) > 0.001 && (!swings || gap < 0)) {
        const now = Array.from(own);
        for (let c = 0; c < 3; c++) goal[c] = joint[e * 3 + c];
        goal[1] -= gap * w;
        this.bend(b, goal, side);
        for (let c = 0; c < 4; c++) own[c] = now[c];
        this.place(b + 1); this.place(e);
      }
    }
  }
  /**
   * Getting up from the back: the palm that pushes the trunk up stays where the plan has it, and the elbow gives. It is
   * the plan's arm that is drawn: the body's may swing over its shoulder, the palm on the ground does not go with it.
   */
  private lean() {
    const { plan, joint, shown, body } = this, goal = [0, 0, 0];
    for (const i of [0, 1]) {
      const b = B.arm[i], e = b + 2, o = P.arm[i], w = ease(0.05, 0.17, this.way()) * ease(0.02, 0.3, plan[o + A.hold]) * ease(0.5, 0.95, plan[o + A.reach]);
      if (w <= 0 || !body.alive[b] || !body.alive[b + 1] || !body.alive[e]) continue;
      for (const j of [b, b + 1, e]) this.place(j);
      // First the elbow is down. Flat on the back no shoulder turns the palm down with it: the hand follows as the trunk comes up.
      const waits = Math.max(0, this.solved.at[e][1] - plan[o + A.hand + 1] - 0.01 * this.s.height);
      for (let c = 0; c < 3; c++) goal[c] = mix(joint[e * 3 + c], waits ? this.solved.at[e][c] : plan[o + A.hand + c], w);
      for (const j of [b, b + 1]) { const own = shown.subarray(j * 4, j * 4 + 4); qslerp(own, own, this.solved.Q[j], w); }
      this.place(b + 1); this.place(e);
      const own = shown.subarray(e * 4, e * 4 + 4), flat = qslerp([0, 0, 0, 1], own, this.solved.Q[e], w);
      let step = 1, last = 0;
      for (let n = 0; n < 10; n++) {
        this.stretch(b, goal);
        for (let c = 0; c < 4; c++) own[c] = flat[c];
        // The wrist as it will be drawn in the end.
        body.wrist(e, shown, this.wrist[i].slice(), 0.3);
        this.place(b + 1); this.place(e);
        const gap = this.gap(e) - 0.002 - waits;
        if (Math.abs(gap) < 0.002) break;
        // A wrist at its limit tips the hand over: then smaller steps.
        if (gap * last < 0) step *= 0.5;
        last = gap;
        // On its way there it may still be above the ground, but never in it.
        goal[1] -= gap * step * (gap < 0 ? 1 : w);
      }
      // The hand stays, and the elbow swings about the line to it until the forearm lies on the ground.
      for (let n = 0; n < 4; n++) {
        const d = -this.gap(b + 1) - 0.002;
        if (d <= 0) break;
        const line = [0, 1, 2].map(c => joint[e * 3 + c] - joint[b * 3 + c]), l = Math.hypot(line[0], line[1], line[2]) || 1, at = [0, 1, 2].map(c => joint[(b + 1) * 3 + c] + v[c] - joint[b * 3 + c]);
        // How fast the deepest point rises: the upward part of line x arm.
        const lever = (line[2] * at[0] - line[0] * at[2]) / l;
        if (Math.abs(lever) < 0.01) break;
        qaxis(q, line[0] / l, line[1] / l, line[2] / l, clamp(d / lever, -0.4, 0.4) * ease(0.05, 0.09, this.way()));
        for (const j of [b, b + 1]) { const own = shown.subarray(j * 4, j * 4 + 4); qmul(own, q, own); }
        this.place(b + 1); this.place(e);
      }
      // Where the shoulder ends before that, the hand comes up by what is left.
      for (let n = 0; n < 3; n++) {
        const d = -this.gap(b + 1) - 0.002;
        if (d <= 0) break;
        for (let c = 0; c < 3; c++) goal[c] = joint[e * 3 + c];
        goal[1] += d * ease(0.05, 0.09, this.way());
        this.stretch(b, goal);
      }
    }
  }
  /** Which way each palm was turned out of its forearm's line: half a turn away, both ways round are as short. */
  private readonly edge = [0, 0, 0, 0];
  /** Elbow or knee swings around the line from root to end no faster than 0.3 rad a step, the end stays where it is; palm and foot turn no faster than 0.35. */
  private swivel(b: number, goal: number[], side: number[]) {
    const { joint, shown, was } = this, e = b + 2, own = shown.subarray(e * 4, e * 4 + 4), hand = Array.from(own), before = was.subarray(e * 8, e * 8 + 4);
    const [x, y, z] = [0, 1, 2].map(c => joint[e * 3 + c] - joint[b * 3 + c]), l = Math.hypot(x, y, z) || 1, line = [x / l, y / l, z / l];
    const across = (d: number[]) => { const t = d[0] * line[0] + d[1] * line[1] + d[2] * line[2], o = d.map((q, c) => q - t * line[c]), n = Math.hypot(o[0], o[1], o[2]) || 1; return o.map(q => q / n); };
    const from = across(Array.from(qrot([0, 0, 0], was.subarray(b * 8, b * 8 + 4), [0, -1, 0]))), to = across([0, 1, 2].map(c => joint[(b + 1) * 3 + c] - joint[b * 3 + c]));
    const turn = Math.acos(clamp(from[0] * to[0] + from[1] * to[1] + from[2] * to[2], -1, 1)), swings = turn > 0.3;
    if (swings) {
      const by = 0.3 * Math.sign((from[1] * to[2] - from[2] * to[1]) * line[0] + (from[2] * to[0] - from[0] * to[2]) * line[1] + (from[0] * to[1] - from[1] * to[0]) * line[2] || 1), d = qrot([0, 0, 0], qaxis(q, line[0], line[1], line[2], by), from);
      for (let c = 0; c < 3; c++) { side[c] = d[c]; goal[c] = joint[e * 3 + c]; }
      this.bend(b, goal, side);
      for (let c = 0; c < 4; c++) own[c] = hand[c];
    }
    const far = 2 * Math.acos(Math.min(1, Math.abs(own[0] * before[0] + own[1] * before[1] + own[2] * before[2] + own[3] * before[3])));
    if (far > 0.35) qslerp(own, before, own, 0.35 / far);
    return swings || far > 0.35;
  }
  /** A dead foot whose trouser leg holds the shin up does not stay in the air: it sinks in its ankle, slowly, until the shoe lies or the joint ends. */
  private settles(b: number) {
    const { shown } = this, drop = this.drops[b === B.foot[0] ? 0 : 1], o = shown.subarray(b * 4, b * 4 + 4), was = o.slice(), step = 0.012;
    const at = (x: number, z: number) => { const l = Math.hypot(x, z); qmul(o, was, l > 1e-9 ? qaxis(q, x / l, 0, z / l, l) : [0, 0, 0, 1]); this.body.human(b, shown); this.place(b); return this.gap(b); };
    const now = at(drop[0], drop[1]);
    if (now > 0.006) {
      // The way it goes down fastest, bent or turned over sideways.
      let least = now - 1e-4, by = [0, 0];
      for (const way of [[step, 0], [-step, 0], [0, step], [0, -step]]) { const y = at(drop[0] + way[0], drop[1] + way[1]); if (y < least) { least = y; by = way; } }
      drop[0] += by[0]; drop[1] += by[1];
    } else if (now < 0) {
      const l = Math.hypot(drop[0], drop[1]), k = l > step ? 1 - step / l : 0;
      drop[0] *= k; drop[1] *= k;
    }
    this.air[b === B.foot[0] ? 0 : 1] = at(drop[0], drop[1]);
  }
  /** And where the ankle is at its end the knee gives: the shin presses its trouser leg flat instead of standing up on it. It opens, or closes a little, but no leg folds up for its shoe. */
  private straightens(b: number) {
    const { shown, body } = this, a = b === B.foot[0] ? 0 : 1, shin = b - 1, was = this.knee[a], hangs = this.air[a] > 0.012 * this.s.height && !body.asleep;
    if (!was && !hangs) return;
    const own = body.bend(shin, shown).slice(), foot = body.bend(b, shown).slice();
    const at = (by: number) => { body.set(shin, shown, own[0] + by, own[1], own[2]); body.set(b, shown, foot[0], foot[1], foot[2]); this.place(shin); this.place(b); return this.gap(b); };
    const now = at(was);
    if (body.asleep) return;
    if (this.air[a] < 0 && was) this.knee[a] = Math.abs(was) < 0.012 ? 0 : was - 0.012 * Math.sign(was);
    else if (hangs) for (const d of [-0.012, 0.012]) {
      const to = was + d, x = own[0] + to;
      if (x < limits[shin][0] || x > limits[shin][1] || (d > 0 && x > 1.7) || at(to) > now - 1e-4 || this.gap(shin) < -0.012 * this.s.height) continue;
      this.knee[a] = to;
      return;
    }
    at(this.knee[a]);
  }
  private readonly knee = [0, 0];
  /** How high each dead shoe was over the ground when its ankle was done. */
  private readonly air = [0, 0];
  /** How far each dead foot has sunk in its ankle: bent and turned over, rad. */
  private readonly drops = [[0, 0], [0, 0]];
  /** Lifts the end of limb b by bending it at its middle joint, which stays on its side. */
  private raise(b: number, up: number) {
    const { shown, joint } = this, goal = [0, 0, 0], side = [0, 0, 0], leg = b >= 10;
    for (let k = 0; k < 3; k++) {
      goal[k] = joint[(b + 2) * 3 + k];
      side[k] = joint[(b + 1) * 3 + k] - (joint[b * 3 + k] + goal[k]) / 2;
    }
    goal[1] += up;
    // Straight limbs have no side of their own: the hinge knows it.
    qrot(w3, shown.subarray(b * 4, b * 4 + 4), [0, 0, leg ? 0.12 : -0.12]);
    for (let k = 0; k < 3; k++) side[k] += w3[k];
    this.bend(b, goal, side);
    if (!leg && this.mode !== 'crawl') { this.place(b + 1); this.place(b + 2); this.unroll(b); }
  }
  /**
   * Brings the drawn hand of arm b to `goal` by the smallest way: the elbow opens or closes about its own hinge, then the arm turns in the
   * shoulder. Unlike `bend` nothing rolls, also when the arm is all but straight and its elbow points nowhere.
   */
  private stretch(b: number, goal: number[], n = 4) {
    const { shown, joint, s, body } = this, f = b + 1, e = b + 2, from = [0, 0, 0], to = [0, 0, 0];
    const far = Math.hypot(goal[0] - joint[b * 3], goal[1] - joint[b * 3 + 1], goal[2] - joint[b * 3 + 2]), straight = clamp((far * far - s.upper ** 2 - s.fore ** 2) / (2 * s.upper * s.fore), -0.85, 1);
    const hinge = qrot(w3, shown.subarray(b * 4, b * 4 + 4), [1, 0, 0]), by = -Math.acos(straight) - body.bend(f, shown)[0], turn = (j: number, x: number, y: number, z: number, a: number) => { const o = shown.subarray(j * 4, j * 4 + 4); qmul(o, qaxis(q, x, y, z, a), o); };
    turn(f, hinge[0], hinge[1], hinge[2], by);
    this.place(f); this.place(e);
    for (let c = 0; c < 3; c++) { from[c] = joint[e * 3 + c] - joint[b * 3 + c]; to[c] = goal[c] - joint[b * 3 + c]; }
    const x = from[1] * to[2] - from[2] * to[1], y = from[2] * to[0] - from[0] * to[2], z = from[0] * to[1] - from[1] * to[0], l = Math.hypot(x, y, z);
    if (l > 1e-9) for (const j of [b, f]) turn(j, x / l, y / l, z / l, Math.atan2(l, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]));
    this.place(f); this.place(e);
    // The arm that swings round rolls with it: no further than the shoulder and its sleeve allow. The forearm goes along, the hand comes as near as that leaves it.
    if (n > 0 && this.unroll(b)) this.stretch(b, goal, n - 1);
  }
  /** In a fall the drawn upper arm b comes back to what its joint can do, quickly but not in one step: flung round it may pass its end for a moment. */
  private within(b: number) {
    const { shown, body, held } = this, up = b === B.arm[0] ? 0 : 1;
    if (!body.alive[b] || !body.alive[b + 1]) return;
    const own = body.bend(b, shown).slice(), m = limits[b], c = body.bend(b + 1, shown).slice(), at = (j: number) => shown.subarray(j * 4, j * 4 + 4), turn = (j: number) => qrel([0, 0, 0, 1], at(parentOf[j]), at(j)) as number[];
    if (this.since < 0.02) for (const k of [0, 1]) held[up * 2 + k] = turn(b + k);
    // Folded past its end, it reads as bent the wrong way.
    if (c[0] > 1.5) c[0] -= 2 * Math.PI;
    // The upper arm is thrown round and the forearm as drawn lags behind it: that folds an elbow which is open in the body and was open a moment ago. It takes the body's bend then.
    const real = body.bend(b + 1, body.Q).slice();
    if (c[0] < real[0] - 0.3) {
      const e = at(b + 1), lags = e.slice();
      qmul(e, at(b), held[up * 2 + 1]);
      if (c[0] < body.bend(b + 1, shown)[0] - 0.1) c.splice(0, 3, ...real);
      e.set(lags);
    }
    body.set(b, shown, clamp(own[0], m[0], m[1]), clamp(own[1], m[2], m[3]), clamp(own[2], m[4], m[5])); body.set(b + 1, shown, clamp(c[0], limits[b + 1][0], limits[b + 1][1]), c[1], c[2]);
    // As one turn, not angle by angle: with a raised arm those run away while the arm hardly moves.
    const to = [turn(b), turn(b + 1)], goal = body.bend(b, shown).slice(), apart = (x: number[], y: number[]) => 2 * Math.acos(Math.min(1, Math.abs(x[0] * y[0] + x[1] * y[1] + x[2] * y[2] + x[3] * y[3])));
    if (apart(held[up * 2], to[0]) > 0.3) {
      const from = held[up * 2], far = apart(from, to[0]);
      qmul(at(b), at(parentOf[b]), from);
      const start = body.bend(b, shown).slice();
      qmul(at(b), at(parentOf[b]), qslerp([0, 0, 0, 1], from, to[0], 0.3 / far));
      // The shortest way may lead out of the joint: then along its angles, as far as one step goes.
      if (body.bend(b, shown).some((x, c) => x < m[c * 2] - 0.02 || x > m[c * 2 + 1] + 0.02)) for (let w = 1; w > 0.01; w *= 0.7) {
        body.set(b, shown, mix(start[0], goal[0], w), mix(start[1], goal[1], w), mix(start[2], goal[2], w));
        if (apart(from, turn(b)) <= 0.3) break;
      }
      to[0] = turn(b);
    }
    for (const k of [0, 1]) {
      const last = held[up * 2 + k], t = to[k], far = 2 * Math.acos(Math.min(1, Math.abs(last[0] * t[0] + last[1] * t[1] + last[2] * t[2] + last[3] * t[3])));
      if (far > 0.3) qslerp(t, last, t, 0.3 / far);
      held[up * 2 + k] = t;
      qmul(at(b + k), at(parentOf[b + k]), t);
      this.was.set(at(b + k), (b + k) * 8);
    }
  }
  /** Left upper arm and forearm, then right, against what they hang on. */
  private readonly held = [0, 1, 2, 3].map(() => [0, 0, 0, 1]);
  /** Turns the drawn upper arm b back to what is easy, its forearm with it. Whether it had to. In a fall it may go to the end of its joint; lying, that room narrows, not all at once. */
  private unroll(b: number) {
    const { shown, body } = this, a = overhead(body.bend(b, shown), b), calm = this.mode === 'fall' ? ease(0.02, 0.35, this.lies) : 1, m = easy[b].map((x, k) => mix(limits[b][k], x, calm)), wide = this.mode === 'rise' ? 1 - ease(0, 0.15, this.since) : 1, x = clamp(a[0], m[0], m[1]), more = this.dead && this.mode === 'fall' ? 0.3 : 0, z = clamp(a[1], m[2] - (b === B.arm[0] ? more : 0), m[3] + (b === B.arm[1] ? more : 0)), t = clamp(a[2], mix(m[4], limits[b][4], wide), mix(m[5], limits[b][5], wide));
    if (this.mode === 'crawl' || (this.mode === 'fall' && this.lies < 0.02) || Math.abs(x - a[0]) + Math.abs(z - a[1]) + Math.abs(t - a[2]) < 1e-6) return false;
    const c = body.bend(b + 1, shown).slice();
    body.set(b, shown, x, z, t); body.set(b + 1, shown, c[0], c[1], c[2]);
    this.place(b + 1); this.place(b + 2);
    return true;
  }
  /** Brings the end of the drawn limb b to `goal`, its middle joint towards `side`. */
  private bend(b: number, goal: number[], side: number[]) {
    const { solved, shown, joint, s } = this, own = solved.Q, at = solved.at, keepQ = [own[b].slice(), own[b + 1].slice()], keepA = [at[b].slice(), at[b + 1].slice()], leg = b >= 10;
    for (let k = 0; k < 3; k++) at[b][k] = joint[b * 3 + k];
    for (let c = 0; c < 2; c++) for (let k = 0; k < 4; k++) own[b + c][k] = shown[(b + c) * 4 + k];
    solved.reach(b, goal, leg ? s.thigh : s.upper, leg ? s.shin : s.fore, side, !leg, 1);
    for (let c = 0; c < 2; c++) for (let k = 0; k < 4; k++) { shown[(b + c) * 4 + k] = own[b + c][k]; own[b + c][k] = keepQ[c][k]; }
    for (let c = 0; c < 2; c++) for (let k = 0; k < 3; k++) at[b + c][k] = keepA[c][k];
  }
  /** Brings the drawn hip a touch closer where a leg would not reach its foot: millimetres, but they are what a sliding foot is made of. */
  private near() {
    const { s, hip, shown, gait } = this, most = (s.thigh + s.shin) * 0.9985, x0 = hip[0], y0 = hip[1], z0 = hip[2];
    for (let pass = 0; pass < 2; pass++)
      for (const i of [0, 1]) {
        const f = gait.feet[i], w = this.lock * (this.mode === 'up' && f.swing ? ease(0.7, 1, f.u) : 1), o = P.leg[i] + L.ankle;
        if (w <= 0 || gait.gone === i || (i === 1 && this.actor.name === 'knee' && this.plan[P.leg[1] + L.free] > 0)) continue;
        qrot(v, shown.subarray(0, 4), s.offset[B.leg[i]]);
        if (s.bare[i]) { const d = qrot(w3, this.plan.subarray(P.leg[i] + L.turn, P.leg[i] + L.turn + 4), s.bare[i]!.move); for (let c = 0; c < 3; c++) v[c] -= d[c]; }
        const x = this.plan[o] - hip[0] - v[0], y = this.plan[o + 1] - hip[1] - v[1], z = this.plan[o + 2] - hip[2] - v[2], l = Math.sqrt(x * x + y * y + z * z);
        if (l <= most) continue;
        const k = ((l - most) / l) * w;
        hip[0] += x * k; hip[1] += y * k; hip[2] += z * k;
      }
    // A foot out of reach has to come along instead.
    const far = Math.hypot(hip[0] - x0, hip[1] - y0, hip[2] - z0), cap = 0.06 * s.at[0][1];
    if (far > cap) { hip[0] = x0 + ((hip[0] - x0) * cap) / far; hip[1] = y0 + ((hip[1] - y0) * cap) / far; hip[2] = z0 + ((hip[2] - z0) * cap) / far; }
  }
  private readonly give = [0, 0];
  /** Bends leg i so that its foot is where the plan has it, as much as the lock says. */
  private stand(i: number) {
    const { shown, solved } = this, b = B.leg[i], own = solved.Q, at = solved.at, keepH = own[0].slice(), keepA = at[0].slice(), k = this.lock;
    for (let c = 0; c < 4; c++) own[0][c] = shown[c];
    for (let c = 0; c < 3; c++) at[0][c] = this.hip[c];
    solved.oneLeg(this.plan, i);
    if (this.mode === 'up' && this.gait.feet[i].swing) {
      // The ankle did not turn as far as the free foot wanted: then the leg lifts it clear of the ground.
      const { s, plan, world } = this, o = P.leg[i], a = o + L.ankle + 1, keep = plan[a];
      // Deep in the knees an ankle ends before the plan does: then the toes bend for it.
      this.give[i] = 0;
      for (let n = 0; n < 3; n++) {
        // Seen as a shoe, also when it is bare.
        const bare = s.bare[i], sole = bare ? qmul([0, 0, 0, 1], own[b + 2], qconj([0, 0, 0, 1], bare.turn)) : own[b + 2], off = bare ? qrot([0, 0, 0], sole, bare.move) : [0, 0, 0];
        qrot(v, sole, [0, 0, 1]);
        this.give[i] = clamp(Math.asin(clamp(-v[1], -1, 1)) - plan[o + L.toe], 0, 1.1 - plan[o + L.toe]);
        let low = 0;
        for (const [z, y] of [[-s.rear, -s.ankle], [0, -s.ankle], [s.ball * 0.5, -s.ankle], [s.ball, -s.ankle], [s.tip, -s.ankle + (s.tip - s.ball) * Math.sin(plan[o + L.toe] + this.give[i])]]) {
          qrot(v, sole, [0, y, z]);
          for (let c = 0; c < 3; c++) v[c] -= off[c];
          const foot = at[b + 2][1] + v[1];
          low = Math.max(low, world.top(at[b + 2][0] + v[0], at[b + 2][2] + v[2], foot + 0.5 * s.shin) - foot);
        }
        if (low < 0.002) break;
        plan[a] += low; solved.oneLeg(plan, i);
      }
      plan[a] = keep;
    }
    for (let c = 0; c < 4; c++) own[0][c] = keepH[c];
    for (let c = 0; c < 3; c++) at[0][c] = keepA[c];
    for (let j = 0; j < 3; j++) {
      const o = (b + j) * 4;
      if (k < 1) qslerp(own[b + j], shown.subarray(o, o + 4), own[b + j], ease(0, 1, k));
      for (let c = 0; c < 4; c++) shown[o + c] = own[b + j][c];
    }
  }
  private pivotUntil = -1;
  private transfer?: { start: number; x: number; z: number };
  /** Share the last few centimetres between the pivot and the reaching limb.
   * Keep the support foot in its planned place as the weight goes over it. */
  finishStep(distance: number, sn: number, cs: number) {
    if (this.mode !== 'up' || this.sheet.unharmed || !Number.isFinite(distance)) return;
    const leg = this.actor.name === 'frontKick' || this.actor.name === 'sideKick' || this.actor.name === 'knee';
    const ahead = (this.hip[0] - this.intent.x) * sn + (this.hip[2] - this.intent.z) * cs;
    const reach = 0.51 * this.gait.leg;
    const by = clamp(distance, -Math.min(0.45, 0.45 + ahead), Math.min(reach, 0.475 - ahead));
    this.transfer = { start: this.time, x: sn * by, z: cs * by };
    this.hip[0] += sn * by;
    this.hip[2] += cs * by;
    if (leg) {
      this.plan[P.leg[1]] += sn * by;
      this.plan[P.leg[1] + 2] += cs * by;
    }
    this.stand(0);
    if (!leg) this.stand(1);
    this.skin.write(this.shown, this.hip, this.solved.collar, this.toe, this.fingers);
    this.closeFists();
  }
  private closeFists() {
    if (!this.weapon && !this.sheet.unharmed && this.mode === 'up')
      bareFist(this.skin, this.actor.bareStrike ? 1 : this.actor.name ? 0 : this.guard);
  }
  /** Is it lying quietly? */
  get resting() {
    return this.mode === 'fall' && (this.body.asleep || (this.since > 0.7 && this.body.fastest < 0.4));
  }
  /** Speed of a joint's body, for hair and cloth: linear and angular, world. */
  motion(body: number) {
    return { v: this.body.V.subarray(body * 3, body * 3 + 3), w: this.body.W.subarray(body * 3, body * 3 + 3) };
  }
}
export { parentOf };
export type { Pose, Vec };
