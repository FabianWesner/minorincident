// A face that lives: where it looks, when it blinks, what it feels. Numbers in, weights of face shapes and small turns out.
// Seeded, fixed tick, nothing allocated while running.
import { clamp, ease, follow, mix, wander } from '../core/math';
import { felt, most, sober, type Mood } from './moods';
import { shapes, type Shape } from './names';

export { shapes, type Shape };
const S = Object.fromEntries(shapes.map((n, i) => [n, i])) as Record<Shape, number>;
const N = shapes.length;

export type Persona = {
  /** Seconds between blinks, seconds to close, stay shut and open, how far the lids come down. */
  every: number; close: number; shut: number; open: number; depth: number;
  /** Lids that hang without a reason, and how far they wander up and down. */
  heavy: number; droop: number;
  /** Seconds a look rests on one thing; how wide idle looks go (radians); share of a look the head follows; how late, 1/s. */
  rest: number; roam: number; head: number; late: number;
  /** Lives in the shadow of fear: what an enemy near does to it, 0 to 1. */
  timid: number;
  /** Resting face, and how strong each shape of this model has to be driven to read. */
  mood: Partial<Record<Shape, number>>; gain: Partial<Record<Shape, number>>;
  /** Breaths per second at rest; how fast it gets out of breath. */
  breath: number; puff: number;
  undead: boolean;
  /** How far the corners of the mouth may be turned down in pain (1 is as far as a smile goes up), more under a moustache, which keeps smiling longest; and how much the inner ends of the brows go up in pain that lasts, 0 to 1. */
  sorrow?: number; plead?: number;
  /** The mouth while a wound hurts: shut and pressed, or left as it was before there was a rule for pain (`own`); without a word the teeth are bared. */
  lips?: 'pressed' | 'own';
  /** Suffers a pain rather than setting the teeth against it: the brows half as steep, their inner ends pinched and a little up. */
  soft?: boolean;
  /** How far a feeling may bow head and back: less for those who stoop already or wear a cap, or the face is lost. */
  bow: number;
  /** Crawling with a limb gone: how much of it shows, and whether it is borne with clenched teeth (0) or gasped out in fright (1). */
  toll: number; gasp: number;
  /** What it does by itself now and then when nothing happens. */
  whims: Expression[];
  /** A child's eyes: how much wider than built they stand; every droop and squint counts only a part. */
  awake?: number;
  /** Dead for good: how far the jaw drops. */
  jaw: number;
  /** Only the infected: seconds between two twitches (at least, and up to that much more); a jaw that hangs and jerks; round eyes that look frightened when wide, so rage narrows them. */
  twitch?: [number, number]; hangs?: boolean; round?: boolean;
  /** Fell ill, was not born so: how much lower the right lid hangs than the left. Their eyes stay narrow when they see prey. */
  uneven?: number;
};
/** By attitude, never by figure: a recipe names one in `motion.persona`. */
export const personas = {
  /** Awake and bright: quick looks, a hint of a smile, bites her teeth together before a blow. */
  bright: { plead: 1, lips: 'pressed', every: 3.4, close: 0.06, shut: 0.03, open: 0.13, depth: 1, heavy: 0, droop: 0.04, rest: 1.5, roam: 0.32, head: 0.45, late: 7, timid: 0.45, mood: { smile: 0.7, closed: 0.5, browDown: 0.12 }, gain: { browUp: 1.2, browDown: 1.2, smile: 1.1, fear: 1.15 }, breath: 0.27, puff: 1, undead: false, toll: 1, gasp: 0.3, bow: 0.45, whims: ['happy', 'curious', 'determined', 'happy'], jaw: 0.32 },
  /** Friendly, but never still: looks everywhere, blinks too much, brows up. */
  nervous: { soft: true, sorrow: 1.35, every: 2.1, close: 0.05, shut: 0.02, open: 0.1, depth: 1, heavy: 0, droop: 0.03, rest: 0.65, roam: 0.5, head: 0.4, late: 10, timid: 1, mood: { browUp: 0.25, smile: 0.6 }, gain: { browUp: 1.1 }, breath: 0.38, puff: 1.4, undead: false, toll: 1.1, gasp: 0.6, bow: 0.45, whims: ['curious', 'happy', 'relieved', 'curious'], jaw: 0.45 },
  /** Lids of lead that almost fall shut, jaw hangs. */
  drowsy: { every: 6.5, close: 0.3, shut: 0.12, open: 0.38, depth: 0.95, heavy: 0.18, droop: 0.38, rest: 2.8, roam: 0.3, head: 0.5, late: 2.2, timid: 0, mood: { closed: 0.6 }, gain: {}, breath: 0.17, puff: 0.3, undead: true, toll: 0, gasp: 0, bow: 0.35, whims: ['angry', 'yawn', 'tired', 'curious'], jaw: 0.45, twitch: [0.9, 3.4], hangs: true, round: true },
  /** Someone who was healthy once: as the drowsy, but awake behind narrow lids, one of them lame. A recipe names it for all who fell ill. */
  ill: { every: 6.5, close: 0.3, shut: 0.12, open: 0.38, depth: 0.95, heavy: 0, droop: 0.04, rest: 2.8, roam: 0.3, head: 0.5, late: 2.2, timid: 0, mood: { closed: 0.6 }, gain: {}, breath: 0.17, puff: 0.3, undead: true, toll: 0, gasp: 0, bow: 0.35, whims: ['angry', 'yawn', 'tired', 'curious'], jaw: 0.45, twitch: [0.9, 3.4], hangs: true, round: true, uneven: 0.22 },
  /** Slow and sour. */
  sour: { every: 7.5, close: 0.2, shut: 0.1, open: 0.32, depth: 1, heavy: 0.08, droop: 0.1, rest: 3.2, roam: 0.28, head: 0.55, late: 2.6, timid: 0, mood: { sneer: 0.2, browDown: 0.45, closed: 0.35 }, gain: {}, breath: 0.2, puff: 0.6, undead: true, toll: 0, gasp: 0, bow: 0.5, whims: ['angry', 'tired', 'angry'], jaw: 0.45, twitch: [3, 6] },
  /** Used to being obeyed: looks at one thing for long, moves the head with the eyes, hardly a smile. */
  firm: { every: 4.2, close: 0.07, shut: 0.03, open: 0.14, depth: 1, heavy: 0.03, droop: 0.03, rest: 2.4, roam: 0.24, head: 0.6, late: 7, timid: 0.25, mood: { browDown: 0.22, closed: 0.45, smile: 0.2 }, gain: {}, breath: 0.25, puff: 0.9, undead: false, toll: 0.85, gasp: 0.2, bow: 0.35, whims: ['determined', 'curious', 'determined', 'relieved'], jaw: 0.4 },
  /** A child: everything is new, the whole head goes along, the mouth forgets to close. */
  curious: { awake: 0.3, every: 2.7, close: 0.045, shut: 0.02, open: 0.09, depth: 1, heavy: 0, droop: 0.02, rest: 0.85, roam: 0.6, head: 0.7, late: 11, timid: 0.8, mood: { browUp: 0.35, smile: 0.5, open: 0.1 }, gain: {}, breath: 0.42, puff: 0.8, undead: false, toll: 0, gasp: 0, bow: 0.45, whims: ['curious', 'surprised', 'happy', 'curious', 'happy'], jaw: 0.4 },
  /** Calm and kind: slow lids, a smile that stays, soon out of breath. */
  warm: { every: 4.6, close: 0.09, shut: 0.05, open: 0.2, depth: 1, heavy: 0.06, droop: 0.06, rest: 2.6, roam: 0.26, head: 0.5, late: 4.5, timid: 0.5, mood: { smile: 0.85, closed: 0.3, browUp: 0.15 }, gain: {}, breath: 0.24, puff: 1.7, undead: false, toll: 1.05, gasp: 0.8, bow: 0.45, whims: ['happy', 'relieved', 'happy', 'curious'], jaw: 0.4 },
} satisfies Record<string, Persona>;
export type PersonaName = keyof typeof personas;
/** Too little sleep for years, but alive: what `drowsy` means on the living. */
const weary: Persona = { every: 4.6, close: 0.12, shut: 0.06, open: 0.22, depth: 1, heavy: 0.06, droop: 0.14, rest: 2.6, roam: 0.26, head: 0.5, late: 4, timid: 0.3, mood: { browDown: 0.12, closed: 0.4, smile: 0.1 }, gain: {}, breath: 0.22, puff: 1, undead: false, toll: 0.95, gasp: 0.3, bow: 0.4, whims: ['determined', 'tired', 'curious'], jaw: 0.4 };
const heavyIll: Persona = { ...personas.sour, heavy: 0, droop: 0.04, uneven: 0.22 };
/** A living attitude that got infected keeps nothing of it: the heavy turn sour, the others ill. And a sour man who lives is a grumbler, not one of the infected: no twitching, no bared teeth, and he can smile. */
export function persona(name: string, undead?: boolean, heavy = false): Persona {
  const p: Persona | undefined = (personas as Record<string, Persona>)[name];
  if (!p) throw Error(`no persona "${name}"; known: ${Object.keys(personas).join(', ')}`);
  if (!undead && name === 'drowsy') return weary;
  if (!undead && p.undead) return { ...p, undead: false, twitch: undefined, hangs: undefined, round: undefined, timid: 0.3, toll: 0.9, gasp: 0.15, mood: { browDown: 0.4, closed: 0.35, smile: -0.15 }, gain: { smile: 1.15 }, whims: ['determined', 'tired', 'curious'] };
  return undead && !p.undead ? (heavy ? heavyIll : personas.ill) : p;
}
/** One acted expression: how far each shape goes, lids (above 0 shut, below 0 torn open), and the head: yaw, pitch (down), roll, radians. */
type Acted = { shape: Partial<Record<Shape, number>>; lids: number; tilt: [number, number, number]; /** What it looks like at half strength, when that is no half of the whole: shapes, left and right lid. */ half?: { shape: Partial<Record<Shape, number>>; lids: [number, number] } };
export const expressions = {
  happy: { shape: { smile: 1.25, open: 0.25, browUp: 0.55 }, lids: 0.22, tilt: [0, -0.07, 0.13] },
  curious: { shape: { browUp: 1.1, smile: 0.35 }, lids: -0.22, tilt: [0.05, -0.02, -0.2] },
  determined: { shape: { browDown: 1.2, closed: 0.4, smile: -0.2, sneer: 0.25 }, lids: 0.24, tilt: [0, 0.12, 0.03] },
  angry: { shape: { browDown: 1.3, sneer: 0.85, open: 0.3, smile: -0.5 }, lids: -0.2, tilt: [0, 0.15, 0.05] },
  effort: { shape: { browDown: 1.25, sneer: 1.25, open: 0.15, smile: -0.3 }, lids: 0.45, tilt: [0, 0.1, 0.09] },
  pain: { shape: { browDown: 1.2, sneer: 1, open: 0.55, smile: -0.7 }, lids: 0.95, tilt: [0.14, 0.12, -0.16] },
  scared: { shape: { fear: 1.3, browUp: 0.8, open: 0.42, smile: -0.8 }, lids: -0.35, tilt: [0, -0.12, 0.07] },
  surprised: { shape: { browUp: 1.35, open: 0.95, fear: 0.3 }, lids: -0.35, tilt: [0, -0.15, -0.05] },
  sad: { shape: { fear: 0.9, smile: -0.9, closed: 0.3 }, lids: 0.38, tilt: [0.06, 0.2, 0.12] },
  relieved: { shape: { open: 0.45, browUp: 1, smile: 1.05 }, lids: 0.42, tilt: [0, -0.16, 0.1] },
  roar: { shape: { open: 1.3, sneer: 0.75, browDown: 1 }, lids: -0.4, tilt: [0, -0.2, 0] },
  tired: { shape: { open: 0.4, fear: 0.45, smile: -0.7 }, lids: 0.68, tilt: [0, 0.2, -0.14] },
  yawn: { shape: { open: 1.3, browUp: 0.8, sneer: 0.2 }, lids: 0.8, tilt: [0.03, -0.2, 0.1] },
} satisfies Record<string, Acted>;
export type Expression = keyof typeof expressions;
/** Grown-up people: narrowed eyes are angry, torn open ones look startled. Children keep their round eyes. */
const grown: Partial<Record<Expression, Acted>> = { angry: { ...expressions.angry, lids: 0.1 } };
/** Grown-up people and children with the shapes frown and bare. A child's own ones arrive as they stand here: nothing of its mood stays, and its eyes are not held open. */
const older: Partial<Record<Expression, Acted>> = { tired: { ...expressions.tired, shape: { frown: 0.35, fear: 0.4, open: 0.05 }, lids: 0.6 } };
/** Pain of the soft ones among the grown-ups, with the shape bare. */
const suffered: Acted = { ...expressions.pain, shape: { browDown: 0.4, fear: 0.45, bare: 0.9, sneer: 0.8 }, lids: 0.97 };
const young: Partial<Record<Expression, Acted>> = {
  curious: { ...expressions.curious, shape: { browUp: 1.3, open: 0.38, fear: 0.12 }, lids: -0.25 },
  sad: { ...expressions.sad, shape: { frown: 0.9, fear: 0.6, smile: -0.2 }, lids: 0.22 },
  tired: { ...expressions.tired, shape: { frown: 0.5, fear: 0.3, open: 0.05 }, lids: 0.5 },
  pain: { ...expressions.pain, shape: { browDown: 0.95, bare: 0.9, sneer: 0.8 }, lids: 0.97, half: { shape: { fear: 0.8, browDown: 0.6, bare: 0.6, sneer: 1.1 }, lids: [0.15, 0.38] } },
};
/** The infected with the shapes press, bare and frown: teeth shown with the jaw nearly closed threaten more than an open mouth. Lids as they are, no further change. */
const infected: Partial<Record<Expression, Acted>> = {
  angry: { shape: { browDown: 1, bare: 1 }, lids: -0.14, tilt: [0, 0.18, 0.06] },
  determined: { shape: { browDown: 0.8, press: 0.8 }, lids: 0.05, tilt: [0, 0.12, 0.03] },
  effort: { shape: { browDown: 0.9, bare: 0.7, smile: -0.3 }, lids: 0.45, tilt: [0, 0.1, 0.09] },
  pain: { shape: { browDown: 0.75, bare: 0.55, sneer: 0.3, smile: -0.5 }, lids: 0.93, tilt: [0.14, 0.05, -0.16] },
  happy: { shape: { press: 0.55, smile: 0.9, browUp: 0.4 }, lids: 0.2, tilt: [0, -0.07, 0.13] },
  scared: { shape: { fear: 1, browUp: 0.8, open: 0.3 }, lids: -0.2, tilt: [0, -0.12, 0.07] },
  surprised: { shape: { browUp: 1.2, open: 0.8 }, lids: -0.27, tilt: [0, -0.15, -0.05] },
  sad: { shape: { frown: 0.8, fear: 0.6 }, lids: 0.35, tilt: [0.06, 0.12, 0.12] },
  roar: { shape: { open: 1, sneer: 0.7, browDown: 1 }, lids: -0.12, tilt: [0, -0.05, 0] },
  tired: { shape: { closed: 0.45, browUp: 0.3, smile: -0.3 }, lids: 0.62, tilt: [0, 0.1, -0.14] },
};
/** Those who fell ill: only the lids differ, the left one's are given. */
const ill: Partial<Record<Expression, Acted>> = { angry: { ...infected.angry!, lids: 0.05 }, tired: { ...infected.tired!, lids: 0.55 } };
/** What the body tells the face, each tick. */
export type Feeling = {
  dt: number; up: boolean; fallen: boolean; /** Never hurt, whatever happens: a child. */ unharmed: boolean; rising: boolean; /** The rising is a crawl, which goes on. */ crawls: boolean; /** 1 while the arms heave the body forward in a crawl. */ heave: number; since: number; dead: boolean;
  /** 0 to 1 each. */
  scared: number; tired: number; pain: number; /** Pain that stays after the blow. */ ache: number; effort: number; stagger: number; /** Breath lost by running, 0 to 1, and seconds since it stopped to pant (below 0: does not). */ winded: number; pant: number;
  speed: number;
  /** Running action: its kind, seconds since it began, second of the contact; '' for none. */
  act: string; t: number; hit: number;
  /** Turn of the head in the world and place of the eyes. */
  head: ArrayLike<number>; eye: ArrayLike<number>;
  /** Something worth watching in the world, how near and dangerous (0 to 1). */
  watch?: ArrayLike<number>; threat: number;
  /** How far what it says opens the mouth, 0 to 1. */
  voice?: number;
  /** How far sleep shuts its eyes, 0 to 1. */
  asleep?: number;
  /** What the situation does to it (moods.ts); without it fear comes from `scared` and `threat` alone. */
  mood?: Mood;
};
export class Face {
  /** Weight of each shape, in the order of `shapes`. */
  readonly weight = new Float64Array(N);
  /** Turn of each eye: left yaw, left pitch, right yaw, right pitch; and what the head adds: yaw, pitch, roll. Yaw to its left, pitch down. */
  readonly eyes = new Float64Array(4);
  readonly head = new Float64Array(3);
  /** Chest: -1 empty to 1 full, how deep a breath is (metres of a person's chest are the caller's), shoulders 0 to 1. */
  breath = 0; depth = 0.5; shrug = 0;
  /** Out of breath, 0 to 1. */
  puffed = 0;
  private readonly want = new Float64Array(N);
  private time = 0;
  private r: number;
  private phase = 0; private phase0 = 0;
  // Gaze: a place in the world, a small aim error that is corrected, the eyes' own state.
  private readonly spot = [0, 0, 10];
  private hold = 0; private correct = 0;
  private offY = 0; private offP = 0;
  private yaw = 0; private pitch = 0;
  private goY = 0; private goP = 0;
  // Blink.
  private next = 1; private lid = -1; private slow = 1; private deep = 1; private again = false;
  // Blow, fright, relief.
  private wince = 9; private hurt = 0; private wasPain = 0; private fright = 0; private startle = 9; private relief = 9; private ground = 9; private wasFallen = false; private wasThreat = 0; private awake = 0;
  private twitch = 1; private jerk = 9; private jerkTo = 0;
  private slack = 0;
  private readonly d = [0, 0, 0];
  constructor(readonly p: Persona, seed = 1) {
    this.r = (Math.imul(seed + 11, 2654435761) >>> 0) || 1;
    this.phase = this.chance() * 6; this.phase0 = this.phase + 3;
    this.next = 0.6 + this.chance() * this.p.every;
  }
  private chance() {
    // xorshift: same seed, same life.
    let x = this.r;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    this.r = x;
    return x / 4294967296;
  }
  /** Acts an expression by name. `strength` 0 to 1.5 (1 reads across a street), `seconds` until it lets go; Infinity keeps it until the next or `express()`. */
  express(name?: Expression, strength = 1, seconds = 1.6) {
    if (!name) return void (this.actEnd = Math.min(this.actEnd, this.actT + 0.01));
    const { undead, awake, uneven } = this.p, own = this.rich && undead ? (uneven ? ill[name] : undefined) ?? infected[name] : undefined, child = this.rich && awake ? young[name] : undefined;
    const e: Acted = own ?? child ?? (undead || awake ? undefined : (this.rich ? (name === 'pain' && this.p.soft ? suffered : older[name]) : undefined) ?? grown[name]) ?? expressions[name];
    this.asIs = !!own; this.childs = !!child; this.playful = false;
    for (let i = 0; i < N; i++) this.acted[i] = e.shape[shapes[i]] ?? 0;
    this.actHalf = e.half?.lids; this.halved.fill(0); if (e.half) for (const n of shapes) this.halved[S[n]] = e.half.shape[n] ?? 0;
    this.actLids = e.lids; this.actTilt = e.tilt; this.actStrong = clamp(strength, 0, 1.5); this.actT = 0; this.actEnd = seconds; this.playing = name; this.chosen = this.grip > 0.05;
    if (e.lids < 0.5 && name !== 'roar' && this.actStrong > 0.6) this.blink(0.9, 0.9);
  }
  /** Name of the acted expression, while one is on. */
  playing?: Expression;
  /** How much of the acted expression is on, and how afraid it is by itself. */
  get acting() { return this.actK * this.actStrong * (1 - this.actGive); }
  get fear() { return this.fright; }
  /** 1 lives by itself: small moods now and then while nothing happens; 0 only what `express` and the body say. */
  moods = 1;
  private readonly acted = new Float64Array(N);
  /** The model has the shapes press, bare and frown. */
  rich = false;
  private hunger = 0;
  private asIs = false;
  /** The half-way face of what it plays, how far the right lid hangs below the left in it. */
  private readonly halved = new Float64Array(N); private actHalf?: [number, number]; private askew = 0;
  /** The acted expression is one of a child's own. */
  private childs = false;
  private actLids = 0; private actTilt: readonly number[] = [0, 0, 0]; private actStrong = 0; private actT = 0; private actEnd = 0; private actK = 0; private actGive = 0;
  private whim = 2.5; /** What it plays is a whim of its own. */ private playful = false;
  private readonly lidded = [0, 0];
  /** What the feeling adds to the head: yaw, pitch, roll. */
  readonly tilt = new Float64Array(3);
  private readonly tilting = [0, 0, 0]; private readonly lean = [0, 0, 0];
  /** Shut the eyes once; `slow` stretches it. */
  /** A limb came off: everything screams for a moment, whatever else happens, also in the fall. */
  scream() { this.cry = 0; }
  private cry = 9;
  /** Who fell ill does not blink in the middle of a claw or bite: the slow lids would be shut just as it lands. */
  private fierce = false;
  blink(slow = 1, deep = 1) {
    if (this.lid >= 0 || this.fierce) return;
    this.lid = 0; this.slow = slow; this.deep = deep * (0.92 + 0.08 * this.chance());
  }
  /** Where the place it looks at is, seen from the head. */
  private seen(f: Feeling) {
    const { spot, d } = this, x = spot[0] - f.eye[0], y = spot[1] - f.eye[1], z = spot[2] - f.eye[2], h = f.head, qx = -h[0], qy = -h[1], qz = -h[2], w = h[3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    d[0] = x + w * tx + qy * tz - qz * ty; d[1] = y + w * ty + qz * tx - qx * tz; d[2] = z + w * tz + qx * ty - qy * tx;
    this.goY = Math.atan2(d[0], d[2]); this.goP = Math.atan2(-d[1], Math.sqrt(d[0] * d[0] + d[2] * d[2]));
  }
  /** Picks the place in a direction of the head's own axes. */
  private aim(f: Feeling, yaw: number, pitch: number, far: number) {
    const { spot } = this, c = Math.cos(pitch), x = Math.sin(yaw) * c * far, y = -Math.sin(pitch) * far, z = Math.cos(yaw) * c * far, h = f.head, tx = 2 * (h[1] * z - h[2] * y), ty = 2 * (h[2] * x - h[0] * z), tz = 2 * (h[0] * y - h[1] * x);
    spot[0] = f.eye[0] + x + h[3] * tx + h[1] * tz - h[2] * ty; spot[1] = f.eye[1] + y + h[3] * ty + h[2] * tx - h[0] * tz; spot[2] = f.eye[2] + z + h[3] * tz + h[0] * ty - h[1] * tx;
  }
  private look(f: Feeling) {
    const { p, spot } = this, dt = f.dt;
    const fixed = f.watch && f.mood?.focus;
    if (fixed) {
      this.watching = true;
      this.hold = 0.4;
    }
    this.hold -= dt;
    const nervous = this.fright;
    const wasY = this.goY, wasP = this.goP, busy = f.act !== '' && f.effort > 0.15, on = f.watch && (this.watching || busy);
    if (on) for (let k = 0; k < 3; k++) spot[k] = f.watch![k];
    this.seen(f);
    const lost = Math.abs(this.goY) > 0.58 || Math.abs(this.goP) > 0.6;
    if (!fixed && (this.hold < 0 || (lost && this.hold < p.rest - 0.25))) {
      // A new thing to look at: the enemy most of the time, the way ahead when it runs, somewhere else in between.
      const c = this.chance(), fast = clamp(f.speed / 2.5, 0, 1);
      this.watching = !!f.watch && c < 0.72 + 0.2 * f.threat;
      this.hold = p.rest * (0.45 + 1.3 * this.chance()) * (this.watching ? 1.5 : 1) * mix(1, 0.6, nervous);
      if (this.watching) { for (let k = 0; k < 3; k++) spot[k] = f.watch![k]; this.offY = (this.chance() - 0.5) * 0.1; this.offP = (this.chance() - 0.3) * 0.08; }
      else {
        // Not twice to the same side in a row, mostly.
        const wide = p.roam * mix(1, 0.35, fast) * (1 + 0.3 * nervous), s = this.yaw > 0.05 ? (this.chance() < 0.75 ? -1 : 1) : this.yaw < -0.05 ? (this.chance() < 0.75 ? 1 : -1) : this.chance() < 0.5 ? -1 : 1;
        // Whoever drags himself along looks where he is going, and now and then back over the shoulder.
        if (f.crawls && p.toll) { this.aim(f, this.back ? s * (0.75 + 0.3 * this.chance()) : s * 0.12 * this.chance(), this.back ? 0.05 : -0.08 + 0.12 * this.chance(), 4); this.hold = this.back ? 0.5 + 0.4 * this.chance() : 1.1 + 1.6 * this.chance(); this.back = !this.back && this.chance() < 0.55; }
        else this.aim(f, this.chance() < 0.3 ? 0 : s * wide * (0.35 + 0.65 * this.chance()), (this.chance() - 0.45) * 0.24 + 0.06 * fast, 3 + 5 * this.chance());
        this.offY = (this.chance() - 0.5) * 0.05; this.offP = (this.chance() - 0.5) * 0.04;
      }
      this.seen(f);
      this.correct = 0.14 + 0.1 * this.chance();
      const far = Math.hypot(this.goY - wasY, this.goP - wasP);
      if (far > 0.22 && this.chance() < 0.65 * (1 - 0.8 * nervous)) this.blink(1, 0.9);
    }
    // The jump falls a little short or beside; soon a small second one puts it right, and then it never rests completely.
    this.correct -= dt;
    if (this.correct < 0) {
      const small = p.undead ? 0.012 : 0.022 + 0.02 * nervous;
      this.offY = (this.chance() - 0.5) * 2 * small; this.offP = (this.chance() - 0.5) * 1.4 * small;
      this.correct = (p.undead ? 0.7 : 0.3) + this.chance() * (p.undead ? 1.6 : 0.9) * mix(1, 0.5, nervous);
    }
    // Whoever has a wound to hold looks down at it.
    const sore = f.act === '' && !f.fallen ? (p.plead ?? 0) * this.grip : 0;
    const toY = clamp(mix(this.goY + this.offY, 0.12 * this.offY, sore), -0.44, 0.44), toP = clamp(mix(this.goP + this.offP, 0.34, sore), mix(-0.38, -0.08, clamp(this.lazy * 1.8, 0, 1)), 0.42), dy = toY - this.yaw, dp = toP - this.pitch, l = Math.sqrt(dy * dy + dp * dp);
    // (Under heavy lids they do not look up: only white would be left.)
    // Eyes are the fastest thing in the body: up to 500 degrees a second, slower for tired ones.
    const most = (p.undead ? 5 : 9.5) * mix(1, 0.6, f.tired) * dt, k = l > most ? most / l : 1;
    this.yaw += dy * k; this.pitch += dp * k;
    // The head comes after and gives the eyes some way back.
    const w = p.late * (0.75 + 0.6 * nervous) * (busy ? 0.6 : 1), lean = f.up || f.rising ? 1 : 0;
    this.nod(0, clamp((this.goY + this.head[0]) * p.head, -0.42, 0.42) * lean, w, dt);
    this.nod(1, clamp((this.goP + this.head[1]) * p.head * 0.7, -0.22, 0.25) * lean, w, dt);
    this.nod(2, (-0.22 * this.head[0] + 0.045 * wander(this.time * 0.45, this.phase0)) * lean, 5, dt);
  }
  private readonly nodding = [0, 0, 0];
  /** A head has weight: it starts and stops softly. */
  private nod(k: number, to: number, w: number, dt: number, v: number[] = this.nodding, x: Float64Array = this.head) {
    v[k] = (v[k] + dt * w * w * (to - x[k])) / (1 + 2 * w * dt + w * w * dt * dt);
    x[k] += v[k] * dt;
  }
  private watching = false; private back = false;
  private lids(f: Feeling) { return Math.max(this.blinks(f), f.asleep ?? 0); }
  private blinks(f: Feeling) {
    const { p } = this, dt = f.dt;
    // Fear stares: it hardly blinks.
    this.next -= dt * (1 - 0.65 * this.fright + 0.4 * f.tired);
    if (this.next < 0) {
      this.blink(mix(1, 1.6, f.tired));
      this.next = p.every * (0.35 + 0.5 * this.chance() + 1.1 * this.chance() ** 3);
      this.again = !p.undead && this.chance() < 0.14;
    }
    if (this.lid < 0) return 0;
    // Nobody blinks in the middle of a roar.
    if (f.act === 'roar' && f.t > f.hit - 0.2) return (this.lid = -1), 0;
    this.lid += dt / this.slow;
    const { close, shut, open } = p, t = this.lid;
    if (t < close) return this.deep * ease(-close * 0.25, close, t);
    if (t < close + shut) return this.deep;
    const u = (t - close - shut) / open;
    if (u < 1) return this.deep * (1 - u) * (1 - u) * (1 + 0.6 * u);
    this.lid = -1;
    if (this.again) { this.again = false; this.next = 0.08; }
    return 0;
  }
  step(f: Feeling) {
    const { p, want, weight } = this, { mood } = f, dt = f.dt, t = (this.time += dt), was = this.phase;
    if (f.dead) return this.end(f);
    this.slack = this.dying = 0;
    this.fierce = !!p.uneven && (f.act === 'claw' || f.act === 'bite') && f.t < f.hit + 0.35;
    // What it has been through.
    const danger = mood ? mood.fear * (1 - 0.9 * mood.resolve) : Math.max(f.scared, f.threat * p.timid);
    this.fright += (danger - this.fright) * follow(danger > this.fright ? 9 : 1.1, dt);
    if (this.wasThreat > 0.5 && danger < 0.25 && this.fright < 0.5) { this.relief = 0; this.wasThreat = 0; this.blink(2.4); }
    this.wasThreat = Math.max(this.wasThreat - dt * 0.05, danger);
    if (f.pain > this.wasPain + 0.12) { if (this.wince > 0.25) { this.wince = 0; this.chosen = false; this.hurt = clamp(f.pain - this.wasPain + 0.35 * f.pain, 0.35, 1); } }
    this.wasPain = f.pain;
    if (f.fallen && !this.wasFallen) { this.startle = 0; this.ground = -0.42; }
    this.wasFallen = f.fallen;
    this.wince += dt; this.relief += dt; this.startle += dt; this.jerk += dt;
    if (f.fallen || this.ground > 0) this.ground += dt;
    this.puffed = clamp(this.puffed + dt * (p.puff * (0.09 * Math.max(0, f.speed - 1.6) + 0.5 * f.effort) - 0.11 * (1 + this.puffed)), 0, 1);
    if (f.winded > this.puffed) this.puffed += (f.winded - this.puffed) * follow(4, dt);
    // Breath: in quicker than out, a rest at the end; the chest is held before a blow.
    const rate = p.breath * (1 + 1.6 * this.puffed + 1.1 * this.fright + 0.3 * f.tired), held = f.act !== '' && f.t < f.hit + 0.05 && f.t > 0.04;
    this.phase = was + dt * rate * (held ? 0.15 : 1);
    // Hands on the thighs the back goes up and down (habit `pant`): the breath goes with it, in as the back rises.
    if (f.pant > 0.6 && f.pant < 4.3) this.phase = Math.floor(this.phase) + ((f.pant - 0.7) / 0.8) % 1;
    const u = this.phase % 1, wave = u < 0.38 ? ease(0, 0.38, u) : 1 - ease(0.38, 0.92, u);
    this.breath += ((held ? 1 : wave * 2 - 1) - this.breath) * follow(held ? 14 : 30, dt);
    this.depth = clamp(0.4 + 0.75 * this.puffed + 0.25 * this.fright + 0.3 * f.tired, 0, 1.4);
    this.shrug += (clamp(0.25 * this.fright + 0.4 * (this.wince < 0.3 ? this.hurt : 0) - (this.relief < 1.6 ? 0.25 : 0) - 0.12 * f.tired, -0.3, 1) - this.shrug) * follow(10, dt);
    this.look(f);
    const lid = this.lids(f);

    // Layers, each only as much as it needs.
    want.fill(0);
    for (const n of shapes) want[S[n]] = p.mood[n] ?? 0;
    const calm = clamp(1 - this.fright - f.pain - f.effort - this.puffed * 0.4, 0, 1);
    // Lids that hang by habit or for tiredness open as soon as something happens, and sink again a second or two after it. The infected fight with hanging lids.
    const alert = p.undead ? 0 : Math.min(1, Math.max(f.act ? 1 : 0, this.fright, 2 * f.pain, f.threat));
    this.awake += (alert - this.awake) * follow(alert > this.awake ? 25 : 1, dt);
    let squint = (p.heavy + p.droop * (0.5 + 0.5 * wander(t * 0.5, p.every)) + 0.32 * f.tired) * (1 - this.awake), wide = 0;
    // On its belly after someone: nothing droops now.
    if (p.undead && f.rising) { squint *= 0.3; wide += 0.34; }
    want[S.smile] *= calm * (0.7 + 0.5 * wander(t * 0.33, 2));
    want[S.closed] *= 1 - 0.6 * this.puffed;
    // Brows are never quite still.
    const brow = wander(t * 0.7, 5 + p.every);
    if (brow > 0) want[S.browUp] += 0.16 * brow * (1 + this.fright); else want[S.browDown] -= 0.12 * brow;
    // Breath in the mouth.
    const inhale = 0.5 + 0.5 * this.breath;
    want[S.open] += this.puffed * (0.16 + 0.3 * (1 - inhale)) + 0.05 * this.fright * inhale;
    want[S.browUp] += 0.25 * this.puffed * inhale;
    want[S.closed] *= 1 - 0.5 * this.puffed;
    this.hunger += ((f.watch ? 1 : 0) - this.hunger) * follow(4, dt);
    const lean = this.lean;
    lean[0] = 0; lean[1] = 0.1 * f.tired; lean[2] = 0;
    // Tired.
    want[S.browUp] += 0.2 * f.tired; want[S.smile] *= 1 - f.tired;
    // Fear.
    const fr = this.fright;
    if (!mood && fr > 0.02) {
      want[S.fear] += 0.95 * fr; want[S.browUp] += 0.4 * fr; want[S.closed] *= 1 - 0.55 * fr; wide += 0.3 * fr; lean[1] -= 0.1 * fr; lean[2] += 0.05 * fr; want[S.smile] -= 0.75 * fr;
      want[S.open] += fr * (0.1 + 0.05 * Math.sin(t * 47) * fr);
    }
    // Prey in sight: the sorrow of the dead face turns into hunger.
    if (!mood && this.rich && p.undead && f.watch && f.act === '' && !f.fallen) { const h = this.hunger; want[S.browDown] += 0.8 * h; want[S.browUp] *= 1 - h; want[S.bare] += 0.55 * h; want[S.fear] *= 1 - h; if (!p.uneven) wide += 0.3 * h; lean[1] += 0.06 * h; }
    // The situation, as a whole face.
    let much = 0;
    if (mood) { const l = this.lidded; l[0] = squint; l[1] = wide; much = felt(mood, p, want, l, lean, this.breath, t); squint = l[0]; wide = l[1]; }
    // Effort: teeth together until the blow, then the breath comes out with it. A sign with the arms is no effort.
    if (f.act !== '' && f.act !== 'aim' && f.act !== 'beckon' && !mood?.gesture) this.strike(f);
    else if (f.act === 'aim') { squint += 0.16; want[S.browDown] += 0.45; want[S.closed] += 0.2; }
    // Crawling goes on for long: the lids only squeeze for the first heave, then he looks where he is going.
    if (f.rising) { want[S.browDown] += 0.55; want[S.sneer] += 0.4; squint += p.undead ? 0.04 : 0.25 * (f.crawls ? 1 - ease(1, 2.2, f.since) : 1); }
    // Losing the ground: a fright, then the impact.
    if (this.startle < 0.42 && f.fallen) { const w = ease(0.05, 0.12, this.startle); wide += 0.35 * w; lean[1] -= 0.12 * w; want[S.open] += 0.85 * w; want[S.browUp] += 0.7 * w; want[S.browDown] *= 1 - w; }
    if (f.fallen && this.ground > 0) { const w = ease(0, 0.05, this.ground) * (1 - ease(0.35, 1.1, this.ground)), low = 0.35 * (1 - ease(0.8, 2.5, this.ground)); squint += 0.95 * w + low; want[S.browDown] += 0.8 * w + low; want[S.sneer] += 0.6 * w; want[S.open] += 0.3 * w; }
    // A blow: two ticks of surprise, the wince, and the ache that stays.
    if (this.wince < 1.4) {
      const h = this.hurt * (f.fallen && this.startle < 0.5 ? 0.2 : 1), first = ease(0, 0.03, this.wince) * (1 - ease(0.05, 0.09, this.wince)), w = h * ease(0.045, 0.1, this.wince) * (1 - ease(0.13 + 0.1 * h, 0.34 + 0.26 * h, this.wince));
      lean[0] += 0.12 * w; lean[1] += 0.1 * w; lean[2] -= 0.14 * w;
      wide += 0.25 * first * h; want[S.browUp] = want[S.browUp] * (1 - w) + 0.6 * first * h; want[S.fear] *= 1 - 0.7 * w;
      squint += w * (p.undead ? 0.5 : 1); want[S.browDown] += 0.95 * w; want[S.sneer] += 0.75 * w; want[S.open] += 0.34 * w; want[S.smile] = want[S.smile] * (1 - w) - 0.4 * w; want[S.closed] *= 1 - w;
    }
    const hurts = Math.max(f.pain, f.ache);
    want[S.browDown] += 0.75 * hurts; want[S.sneer] += 0.45 * hurts; want[S.open] += 0.22 * hurts * (0.6 + 0.4 * this.breath); want[S.fear] += 0.35 * hurts; want[S.smile] = want[S.smile] * (1 - hurts) - 0.55 * hurts; want[S.closed] *= 1 - hurts;
    this.woe = 0;
    if (f.crawls && p.toll) squint += this.drag(f);
    if (this.rich && p.undead) { want[S.sneer] -= 0.3 * hurts; want[S.bare] += 0.55 * hurts; }
    squint += (p.undead ? 0.03 : 0.3) * hurts * (1 - 0.8 * this.fright); lean[1] += 0.06 * hurts; lean[2] -= 0.08 * hurts;
    if (f.stagger > 0.05 && this.wince > 0.5) { wide += 0.15 * f.stagger; want[S.browUp] += 0.4 * f.stagger; want[S.open] += 0.25 * f.stagger; }
    // Over: the air goes out, the brows drop.
    if (this.relief < 2.6) { const w = ease(0, 0.35, this.relief) * (1 - ease(1.2, 2.6, this.relief)); want[S.open] += 0.35 * w * (1 - ease(0.5, 1.1, this.relief)); want[S.browUp] += 0.5 * w; want[S.smile] += 0.55 * ease(0.8, 1.3, this.relief) * (1 - ease(1.9, 2.6, this.relief)); }
    if (p.undead) this.undead(f);
    if (mood?.anger !== undefined && f.up && !f.act) {
      const idle = 1 - ease(0.1, 0.7, f.speed);
      if (p.undead) {
        // Lift the nose twice, cock the head, then snap the jaw. The hotter ones jerk even on the move.
        const phase = (t * (0.85 + 0.42 * mood.anger) + this.phase0 + 2 * (mood.lurk ?? 0)) % 4.7, sniff = Math.max(0, Math.sin(phase * 11)) * +(phase < 1.1);
        const snap = ease(1.2, 1.5, phase) * (1 - ease(1.5, 1.59, phase));
        lean[2] += 0.19 * idle * Math.sin(phase * 1.34) * (1 - (mood.lurk ?? 0));
        lean[1] -= 0.13 * idle * sniff + 0.12 * mood.anger * snap;
        lean[0] += 0.17 * mood.anger * Math.sin(phase * 16) * snap;
        want[S.sneer] += 0.3 * sniff * idle;
        want[S.open] = mix(want[S.open], snap, (0.4 + 0.6 * mood.anger) * ease(1.1, 1.35, phase) * (1 - ease(1.65, 1.95, phase)));
      } else lean[2] += 0.046 * mood.cower * Math.sin(t * 21);
      lean[1] += 0.16 * (mood.slow ?? 0);
    }
    // Small moods of its own, only while it is at ease.
    const ease0 = f.up && f.act === '' && f.speed < 0.4 && calm > 0.6 && f.threat * p.timid < 0.3 && !(mood && Math.max(mood.guard, mood.hunger, mood.rage) > 0.1);
    if (this.moods > 0 && !this.playing && ease0 && this.tense < 0.25 && f.ache < 0.2 && (this.whim -= dt) < 0) {
      const own = p.whims;
      this.express(own[Math.floor(this.chance() * own.length)], (0.65 + 0.35 * this.chance()) * this.moods, 1.3 + 1.6 * this.chance());
      this.whim = 2.2 + 4 * this.chance(); this.playful = true;
    }
    // A whim is over as soon as something is wrong.
    if (this.playful && this.playing && mood && Math.max(mood.guard, mood.hunger, mood.rage) > 0.1) { this.express(); this.playful = false; }
    if (this.playing) {
      this.actT += dt;
      const t = this.actT, on = t < this.actEnd;
      // Comes fast, a little too far, holds, and goes slowly.
      const to = on ? 1 + 0.12 * (1 - ease(0.1, 0.4, t)) : 0;
      this.actK += (to - this.actK) * follow(on ? 16 : 5, dt);
      // The body comes first: a blow, a fall or a strike breaks through a kept face.
      const body = Math.max(f.act !== '' && f.act !== 'aim' ? 0.85 : 0, f.fallen ? 0.7 : 0, this.wince < 0.7 ? 0.85 : 0, this.chosen ? 0 : this.grip);
      this.actGive += (body - this.actGive) * follow(this.grip > this.actGive ? 50 : 12, dt);
      // Lids of the dead hang anyway, and a chin on the chest hides the face: they glare from below instead.
      // The zombie's round eyes look frightened when wide: her rage narrows them and lowers the head.
      const rage = p.round && !this.asIs ? Math.min(1, this.acted[S.browDown]) * (this.actLids < 0.6 ? 1 : 0) : 0;
      const shut = this.asIs ? this.actLids : rage > 0.5 ? clamp(this.actLids, -0.25, 0) + 0.05 : p.undead && this.actLids < 0.6 ? Math.min(0, this.actLids - 0.32) - 0.3 * Math.min(1, this.acted[S.browDown]) : this.actLids, down = rage > 0.5 ? 0.16 - 0.9 * Math.min(0, this.actTilt[1]) : p.undead && !this.asIs ? -0.14 : 0;
      const k = this.actK * Math.min(1, this.actStrong) * (1 - this.actGive), more = Math.max(1, this.actStrong), keep = 1 - Math.min(1, k);
      // Half a resting smile under half a pain is a smirk: on a child its own mood is gone before the rest has come.
      const stays = this.childs ? 1 - Math.min(1, k / 0.4) : keep;
      // By way of the half face where there is one: first all of that, then from it to the whole.
      const half = this.actHalf, near = Math.min(1, k / 0.5), on2 = clamp((k - 0.5) / 0.5, 0, 1);
      for (let i = S.browUp; i < N; i++) want[i] = want[i] * stays + (half ? mix(this.halved[i] * near, this.acted[i], on2) : this.acted[i] * k) * more;
      want[S.sneer] += 0.45 * rage * k; want[S.browUp] *= 1 - rage * k; want[S.fear] *= 1 - rage * k;
      // A child in pain is about to cry, not angry: the inner ends of the brows go up.
      if (p.awake && this.playing === 'pain' && !this.childs) { want[S.browDown] *= 1 - 0.85 * k; want[S.sneer] *= 1 - 0.5 * k; want[S.fear] += 0.9 * k; want[S.browUp] += 0.25 * k; }
      if (half) { squint = squint * stays + mix(half[0] * near, shut, on2); this.askew = (half[1] - half[0]) * near * (1 - on2); }
      else squint = squint * keep + Math.max(0, shut) * k;
      wide = wide * keep + Math.max(0, -shut) * k * more;
      for (let i = 0; i < 3; i++) lean[i] = lean[i] * keep + (this.actTilt[i] * (i === 1 && this.actTilt[1] > 0 ? p.bow : 1) + (i === 1 ? down : 0)) * k * more;
      if (!on && this.actK < 0.02) { this.playing = undefined; this.actK = 0; }
    }
    for (let i = 0; i < 3; i++) this.nod(i, (f.up || f.rising ? lean[i] : 0), 11, dt, this.tilting, this.tilt);

    if (mood) sober(mood, want);
    // What it says goes over any face it makes meanwhile.
    const voice = f.voice ?? 0;
    if (voice > 0.01) { want[S.open] = Math.max(want[S.open], 0.42 * voice); want[S.press] *= 1 - voice; want[S.closed] *= 1 - voice; }
    // Hurt: from the first moment the whole face is in it, whatever it showed before, and nothing of a smile is left; only a face put on after the blow wins against it. It stays while the wound is held, weaker after a while, then the face is tense for a while.
    const sore = f.unharmed ? 0 : ease(0.1, 0.3, hurts) * mix(1, 0.6, ease(1.5, 4, this.wince));
    this.grip += (sore - this.grip) * follow(sore > this.grip ? 60 : 3, dt);
    this.tense = Math.max(this.tense - dt / 6, this.grip);
    if (this.tense > 0.01) {
      const own = this.chosen && this.playing ? 1 - clamp(this.actK, 0, 1) * (1 - this.actGive) : 1, g = this.grip * own, s = this.tense * own, least = (i: number, x: number) => { want[i] = Math.max(want[i], x); };
      if (want[S.smile] > 0) want[S.smile] *= 1 - s;
      // The infected have their own way of being hurt.
      if (!p.undead) {
        const up = (p.plead ?? 0) * g * ease(0.25, 0.6, this.wince);
        // Pain is work: brows together and down, the nose wrinkled so that the lower lids rise, teeth together, corners down.
        want[S.browUp] *= 1 - g; least(S.browDown, 0.35 * s + 0.85 * g); want[S.browDown] = mix(want[S.browDown], 0.5, up);
        if (p.lips !== 'own') {
          want[S.smile] = Math.min(want[S.smile], -0.5 * s - (this.sorrow - 0.5) * g); want[S.closed] *= 1 - g; least(S.fear, 0.3 * s + 0.2 * g); least(S.sneer, 0.2 * s + 0.9 * g); want[S.open] = want[S.open] * (1 - g) + (0.32 + 0.08 * this.breath) * g;
          // Pressed: nothing opens, or the teeth show at the corners. Fear makes the mouth narrow; so much of `smile` only gives it back its width, the corners stay well below rest. (It lifts the lower lids too: the upper ones hang less for it.)
          if (p.lips) { want[S.open] *= 1 - g; want[S.sneer] = mix(want[S.sneer], 0.8, g); want[S.fear] = mix(want[S.fear], 0.6 + 0.3 * up, g); want[S.smile] = mix(want[S.smile], 0.65, g); }
        }
        // In the game it has to be read from above and far away: steep brows, the mouth open and its corners down.
        if (mood) { much = Math.max(much, g); least(S.browDown, 1.9 * g); want[S.open] = mix(want[S.open], 0.5, g); want[S.smile] = mix(want[S.smile], -0.2, g); least(S.frown, 0.9 * g); want[S.press] *= 1 - g; }
        squint = Math.max(squint, mix(0.88, p.lips ? 0.45 : 0.55, p.plead ? ease(0.45, 0.65, this.wince) : ease(1.4, 2.6, this.wince)) * g * (1 - 0.6 * this.fright));
      }
    }
    this.cry += dt;
    if (this.cry < 2.2) {
      // Eyes fly open first, then they are pressed shut; the mouth stays wide and sinks slowly into the ache.
      const w = ease(0.02, 0.09, this.cry) * (1 - ease(1.4, 2.2, this.cry)) * (p.undead ? 0.7 : 1), first = 1 - ease(0.16, 0.34, this.cry), quake = 0.06 * Math.sin(this.cry * 63);
      for (let i = S.browUp; i < N; i++) want[i] *= 1 - w;
      want[S.open] += w * (1.25 + quake); want[S.browDown] += w * (1 - 0.8 * first); want[S.browUp] += 0.7 * w * first; want[S.sneer] += 0.35 * w; want[S.fear] += 0.75 * w; want[S.smile] -= 0.75 * w;
      squint = squint * (1 - w) + 0.72 * w * (1 - first); wide = wide * (1 - w) + 0.5 * w * first;
      lean[0] *= 1 - w; lean[1] = lean[1] * (1 - w) - (p.undead ? 0.25 : 0.75) * w; lean[2] = lean[2] * (1 - w) + 0.12 * w;
    }
    const gape = this.cry < 2 || (f.act !== '' && f.act !== 'aim') || (this.playing === 'roar' || this.playing === 'yawn' || this.playing === 'surprised') || f.fallen || (mood?.rage ?? 0) > 0.3;
    if (this.rich && p.undead) {
      // Four shapes for one pair of lips: together never more than one whole, and an open mouth and they exclude each other.
      const lips = want[S.press] + want[S.bare] + want[S.frown], room = gape ? 1 - clamp(1.4 * want[S.open], 0, 1) : 1;
      if (!gape) want[S.open] *= 1 - clamp(lips, 0, 1);
      want[S.closed] *= 1 - clamp(lips, 0, 1);
      const all = want[S.closed] + lips, k = room / Math.max(1, all);
      want[S.press] *= k; want[S.bare] *= k; want[S.frown] *= k; want[S.closed] *= k;
      const shutLips = want[S.closed] + want[S.press] + want[S.frown];
      want[S.sneer] = Math.min(want[S.sneer], 1, 0.5 / Math.max(0.01, shutLips));
      // A tooth comes over the lip when both are strong.
      if (want[S.smile] > 0.5) want[S.closed] = Math.min(want[S.closed], 0.5); if (want[S.closed] > 0.45) want[S.smile] = Math.min(want[S.smile], 0.5);
    }
    // Muscles: quick to tighten, slow to let go; the mouth a little later than the brows.
    for (let i = S.browUp; i < N; i++) {
      let to = clamp(want[i], i === S.smile ? mix(Math.min(-0.75 + 0.4 * clamp(want[S.fear], 0, 1), p.undead || p.lips === 'own' ? 0 : -(p.lips ? 1 : this.sorrow) * this.grip), -1.35, this.woe) : 0, i === S.fear ? 1.05 : most(i, 1.35, much)) * mix(p.gain[shapes[i]] ?? 1, 1, much);
      // Brows, sneer and shut lids push the same skin together: all at full strength it folds over itself.
      if (i === S.browDown) to = Math.min(to, most(i, p.undead ? 1 : 1.2, much), 2 + 0.9 * much - 0.55 * weight[S.sneer] - 0.35 * clamp(squint, 0, 1));
      // The mouths of the undead stand open by nature: `closed` brings them half together.
      else if (i === S.closed && p.undead) to = Math.min(to * (1 - clamp(1.4 * want[S.open], 0, 1)), 0.75);
      // Wide only when it means something: roar, bite, yawn. Further than its shape goes, the gums come through the lip.
      else if (i === S.open && p.undead) to = Math.min(to, gape ? 1 : 0.4);
      else if (i === S.sneer && p.undead) to = Math.min(to, 1.35 - 0.6 * weight[S.open]);
      else if (i === S.sneer) to = Math.min(to, 1.45 - 0.4 * clamp(squint, 0, 1));
      const up = to > weight[i], mouth = i >= S.smile && i !== S.fear;
      weight[i] += (to - weight[i]) * follow(this.wince < 0.25 && this.grip > 0.3 ? 45 : up ? (mouth ? 20 : 26) : mouth ? 8 : 5.5, dt);
    }
    // Lids: hang, follow the look, squint, blink; the two never quite alike.
    const down = clamp(this.pitch / 0.36, 0, 1), upw = clamp(-this.pitch / 0.32, 0, 1);
    weight[S.lookDown] = down * (1 - lid) * (p.undead && f.rising ? 0.25 : 1 - 0.9 * this.glare); weight[S.lookUp] = upw * (1 - lid);
    if (p.awake) {
      const acted = this.playing && this.actLids > 0.5 ? clamp(this.actK * (1 - this.actGive), 0, 1) : 0;
      const own = this.childs && this.playing ? clamp(this.actK * this.actStrong * (1 - this.actGive) * (this.actHalf ? 2 : 1), 0, 1) : 0;
      squint *= mix(this.wince < 0.7 ? 0.8 : 0.35 + 0.4 * acted, 1, own); wide = Math.max(wide, p.awake * (1 - own));
      // Whoever may not be hurt never lies there with shut eyes: a flinch, and he looks.
      if (f.unharmed && (f.fallen || f.rising)) squint = Math.min(squint, 0.3);
    }
    squint *= 1 - 0.85 * this.glare; if (this.rich && !p.uneven) wide += 0.2 * this.glare;
    const fury = this.glare; this.glare = 0;
    const shut = clamp(squint, 0, 0.97) - clamp(wide, 0, p.undead ? 0.6 : 0.4) * (1 - clamp(squint * 1.3, 0, 1)), odd = 0.05 * wander(t * 0.6, 9) + (this.wince < 0.8 ? 0.04 : 0);
    this.lazy += (shut - this.lazy) * follow(shut > this.lazy ? 32 : p.undead ? 7 : 11, dt);
    // The lame lid: lower than the other, less so in an acted mood, not at all when the eyes are pressed shut or torn open.
    const lame = (p.uneven ?? 0) * (1 - 0.3 * Math.max(this.playing ? clamp(this.actK, 0, 1) : 0, fury)) * ease(-0.2, -0.12, this.lazy) * (1 - ease(0.7, 0.93, this.lazy)) + this.askew;
    this.askew = 0;
    for (let s = 0; s < 2; s++) {
      const own = (s ? lame : 0) + (this.lazy > 0 ? this.lazy * (1 + (s ? -odd : odd)) : this.lazy);
      weight[s] = clamp(own + (1 - Math.max(0, own)) * (s ? lid + (this.lastLid - lid) * 0.25 : lid), p.undead ? -0.55 : -0.3, 1);
    }
    // The right eye follows a breath later, never so much that one stands open.
    this.lastLid = lid;
    // Both eyes meet at what they look at, a hand's breadth away at the nearest.
    const near = Math.sqrt(this.d[0] ** 2 + this.d[1] ** 2 + this.d[2] ** 2), cross = clamp(0.035 / Math.max(0.35, near), 0, 0.1);
    this.eyes[0] = this.yaw - cross; this.eyes[2] = this.yaw + cross; this.eyes[1] = this.eyes[3] = this.pitch;
    // A frightened head trembles, hardly to be seen.
    this.shake = fr > 0.4 ? 0.006 * (fr - 0.4) * Math.sin(t * 58) : 0;
  }
  /** Size of the pupils against rest. */
  get pupil() {
    const w = this.weight, small = clamp(0.8 * w[S.fear] + 0.35 * Math.max(0, w[S.browUp] - 0.9) + 0.25 * w[S.sneer] + (this.p.undead ? 0.7 * w[S.browDown] : 0), 0, 1);
    return this.slack > 0 ? 1.15 : 1 - 0.42 * small + 0.12 * clamp(w[S.smile], 0, 1) * (1 - small);
  }
  /** How far the face of a dead one has let go, 0 to 1. The shape `slack` of the models is not used: it draws the brows together and squeezes the lids, which is pain. */
  get gone() { return ease(0.15, 1.6, this.slack); }
  /** Tremble of the head, radians, to be added to its yaw. */
  shake = 0;
  private lazy = 0; private lastLid = 0;
  private strike(f: Feeling) {
    const { want, p } = this, left = f.hit - f.t, before = ease(0, Math.min(0.12, f.hit * 0.6), f.t) * (left > 0 ? 1 : 0), after = left <= 0 ? 1 - ease(0.1, 0.5, -left) : 0, out = left <= 0.03 ? 1 - ease(0.06, 0.3, -left) : 0;
    this.lean[1] += (p.undead ? -0.06 : 0.1) * before + 0.04 * after; this.lean[2] += 0.07 * before;
    if (f.act === 'roar') {
      this.lean[1] -= 0.1;
      // Draws the air in with the mouth shut, then everything.
      const inn = ease(0, 0.3, f.t) * (1 - ease(-0.2, -0.05, -left)), full = ease(-0.22, -0.02, -left) * (1 - ease(0.75, 1.5, -left)), quake = 0.07 * Math.sin(this.time * 71) + 0.05 * Math.sin(this.time * 113);
      want[S.browDown] += 0.5 * inn + 0.8 * full; want[S.sneer] = want[S.sneer] * (1 - inn) + full * (0.85 + quake); want[S.open] = Math.max(want[S.open], full * (1 + quake)); want[S.closed] += 0.6 * inn;
      this.press = 0.35 * inn - 0.2 * full; this.glare = full;
    } else if (p.undead) {
      const claw = f.act === 'claw' || f.act === 'bite';
      if (claw) {
        // The eyes fly open before the lunge; the jaw drops with it and snaps.
        if (this.rich) {
          // Fury, not fright: brows down over torn open eyes, the upper teeth first.
          const m = Math.max(before, after);
          want[S.browUp] *= 1 - m; want[S.browDown] += m; want[S.sneer] += 0.6 * before; want[S.fear] *= 1 - m; want[S.bare] += 0.9 * after; this.glare = 0.8 * m;
        } else { want[S.browUp] += 1 * Math.max(before, after * 0.5); want[S.fear] += 0.85 * before; want[S.browDown] *= 1 - before; }
        want[S.open] += 0.95 * before; want[S.closed] = f.act === 'bite' && left <= 0 ? (this.rich ? 0 : after) : want[S.closed] * (1 - before);
        // Who fell ill strikes with narrow eyes: torn open ones are for fright.
        this.press = p.uneven ? 0.05 : -0.5 * Math.max(before, out);
      } else {
        want[S.browDown] += 0.8 * before + 0.6 * after; want[S.sneer] += 0.75 * before + 0.5 * after; if (this.rich) want[S.bare] += 0.8 * before; want[S.open] += 0.75 * out; this.press = 0.25 * before + 0.5 * out;
      }
    } else {
      const soft = f.act === 'throw' ? 0.6 : 1;
      want[S.browDown] += soft * (0.95 * before + 0.7 * after); want[S.sneer] += soft * (0.85 * before + 0.3 * after); want[S.closed] += 0.25 * before; want[S.fear] *= 1 - 0.75 * Math.max(before, after); want[S.browUp] *= 1 - Math.max(before, after); want[S.smile] = -0.35 * before;
      want[S.open] += soft * 0.55 * out; this.press = soft * (0.3 * before + 0.5 * out + 0.15 * after) * (f.mood ? 0.35 : 1);
    }
    this.lazy += (Math.max(this.press, -0.3) - this.lazy) * (this.press > this.lazy ? 0.4 : p.undead && this.press < 0 ? 0.35 : 0);
  }
  private strain = 0; private grit = 1; private pulled = false;
  /** How far the corners of the mouth may sink with misery, 0 to 1: deeper than in any other mood. */
  private woe = 0;
  /** Pulling itself along with a leg gone: teeth together and brows down with every heave, no two alike; in between the mouth falls open for air and the brows show what it costs. It eases with time, never to calm. Returns how far the lids squeeze: little, he has to see his way. */
  private drag(f: Feeling) {
    const { want, p } = this, on = f.heave > 0.25;
    if (on && !this.pulled) this.grit = 0.75 + 0.5 * this.chance();
    this.pulled = on;
    this.strain += (f.heave - this.strain) * follow(f.heave > this.strain ? 14 : 4, f.dt);
    const k = p.toll * (1 - 0.35 * ease(6, 30, f.since)) * ease(0.2, 1, f.since), s = ease(0.08, 0.55, this.strain) * this.grit, loose = 1 - Math.min(1, s), on1 = Math.min(1, k), keep = 1 - on1;
    // Two kinds of pain. Who bears it: brows down and teeth, no fear and no lifted brows in it, they pull against the frown. Who suffers it: brows together and up in the middle, the corners of the mouth sink.
    const woe = ease(0.35, 0.6, p.gasp), tight = Math.min(1, s), bear = 1 - woe; this.woe = woe * on1;
    want[S.browDown] = want[S.browDown] * keep + ((1.45 * tight + (1.1 - 0.2 * p.gasp) * loose) * bear + (0.7 + 0.3 * tight) * woe) * k;
    want[S.browUp] *= keep;
    want[S.fear] = want[S.fear] * keep + 1.3 * woe * k;
    want[S.sneer] = want[S.sneer] * keep + ((1.25 * s + 0.85 * loose) * bear + 1.2 * tight * woe) * k;
    want[S.open] = want[S.open] * keep + ((0.28 * tight + (0.75 + 0.2 * p.gasp - 0.14 * this.breath) * loose) * bear + (0.15 * tight + (0.5 - 0.14 * this.breath) * loose) * (this.rich ? 0.4 : 0.45) * woe) * k;
    want[S.smile] = want[S.smile] * keep - (0.7 * bear + (this.rich ? 0.6 : 1.35) * woe) * k;
    if (this.rich) want[S.frown] = want[S.frown] * keep + 0.8 * woe * k;
    want[S.closed] *= keep;
    this.lean[2] += 0.07 * s * k * (this.grit > 1 ? 1 : -1); this.lean[0] += 0.05 * s * k * (this.grit > 1 ? -1 : 1);
    return (0.15 * tight * bear + (0.1 + 0.3 * tight) * woe) * k;
  }
  private press = 0;
  /** Eyes torn open by rage, against every other pull. */
  private glare = 0;
  /** Dead tissue has its own will: the jaw hangs and jerks, the lids sink until something tears them up again. */
  private undead(f: Feeling) {
    const { want } = this, { hangs, twitch = [3, 6] } = this.p;
    this.twitch -= f.dt;
    if (this.twitch < 0) { this.twitch = twitch[0] + this.chance() * twitch[1]; this.jerk = 0; this.jerkTo = this.chance(); }
    const j = this.jerk < 0.35 ? ease(0, 0.05, this.jerk) * (1 - ease(0.09, 0.35, this.jerk)) : 0;
    if (hangs) {
      const hang = 0.5 + 0.5 * wander(this.time * 0.55, 4);
      if (f.act === '') { want[S.closed] = (0.5 + 0.25 * hang) * (1 - j); want[S.open] += 0.35 * j * (this.jerkTo < 0.6 ? 1 : 0); }
      if (this.jerkTo > 0.6) { want[S.sneer] += 0.8 * j; want[S.browDown] += 0.5 * j; }
      if (this.jerkTo > 0.85) want[S.browUp] += j;
    } else { want[S.sneer] += 0.5 * j + 0.12 * wander(this.time * 0.6, 8); want[S.open] += 0.12 * (0.5 + 0.5 * this.breath) + 0.2 * f.effort; }
  }
  /** How much pain holds the face, how long it stays tense after it; seconds since it was killed, and how fast and far the head has come down since. */
  private get sorrow() { return this.rich ? 0.8 : this.p.sorrow ?? 0.8; }
  private grip = 0; private tense = 0; private chosen = false; private dying = 0; private high = 0; private lies = 0; private last = 0;
  /** Killed: a moment of shock, clenched pain until the body has landed, then every muscle lets go. */
  private end(f: Feeling) {
    const { weight, want } = this, { jaw, undead } = this.p, dt = f.dt, y = f.eye[1];
    if (this.slack >= 4) return;
    if (this.dying === 0) { this.high = this.last = y; this.lies = 0; }
    this.dying += dt;
    const t = this.dying, sinks = (this.last - y) / dt;
    this.high = Math.max(this.high, y); this.last = y;
    // The blow of the ground still hurts for a moment.
    if (t > 1.4 || (sinks < 0.6 && (this.high - y > 0.35 || t > 0.45))) this.lies += dt;
    if (this.lies > 0.09) this.slack = Math.min(4, this.slack + dt);
    const over = this.slack > 0, first = undead ? 1 - ease(0.05, 0.12, t) : 1 - ease(0.1, 0.16, t), k = follow(over ? 8 : t < 0.28 ? 45 : 14, dt), slow = follow(3.2, dt);
    want.fill(0);
    if (!over) {
      want[S.browUp] = 0.8 * first; want[S.browDown] = (undead ? 0.9 : 1.25) * (1 - first); want[S.open] = undead ? 0.6 + 0.25 * first : 0.38 + 0.47 * first; 
      if (undead) { want[S.sneer] = 0.45; want[S.fear] = 0.3; want[S.bare] = 0.5; want[S.smile] = -0.45; } else { want[S.sneer] = 1.25 * (1 - first); want[S.fear] = 0.4 + 0.5 * first; want[S.smile] = -this.sorrow; }
    } else if (undead) { want[S.browUp] = 0.12; want[S.closed] = 0.7; }
    // Mouths are built with a small smile, and `smile` turned round is not enough against it: `frown` where a model has it, else the mouth of fear, with the brows held level against it. Nothing tight is left in it.
    else if (this.rich) { want[S.browUp] = 0.12; want[S.open] = jaw; want[S.smile] = -0.15; want[S.frown] = 0.8; want[S.closed] = 1; }
    else { want[S.browDown] = 0.6; want[S.open] = jaw; want[S.smile] = -Math.max(1, this.sorrow); want[S.fear] = 0.6; want[S.closed] = 0.5; }
    for (let i = S.browUp; i < N; i++) weight[i] += (want[i] - weight[i]) * k;
    // Lids: wide for a moment, pressed together, and at last sunk shut, each on its own. All the way on every face: half shut, only the white was left to see.
    const shut = over ? 1.12 : undead ? 0.5 * (1 - first) : 0.93 - 1.13 * first;
    weight[0] += (shut - weight[0]) * k; weight[1] += (shut - weight[1]) * k * 0.85;
    weight[S.lookDown] *= 1 - slow; weight[S.lookUp] *= 1 - slow;
    this.pitch += (-0.12 - this.pitch) * slow * 0.6; this.yaw += (0.08 - this.yaw) * slow * 0.4;
    this.eyes[0] = this.yaw + 0.03; this.eyes[2] = this.yaw - 0.02; this.eyes[1] = this.pitch; this.eyes[3] = this.pitch + 0.03;
    for (let i = 0; i < 3; i++) { this.head[i] *= 1 - slow; this.tilt[i] *= 1 - slow; }
    this.breath *= 1 - slow; this.breath -= slow * 0.8; this.shrug *= 1 - slow; this.shake = 0;
  }
}
