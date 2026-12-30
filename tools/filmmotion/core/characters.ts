import { habits, type HabitName } from './habit';
import { blows, type ActionName } from './actions';
import { type Limb, limbs } from './limbs';
import { type Arms, weapons } from './weapons';
// Character sheets: how somebody moves, as numbers. An attitude is a ready sheet; a figure's recipe names one and changes what is its own. Lengths are shares of the leg (hip joint to sole), angles radians.
export type Sheet = {
  /** Muscle pace in Hz (stiffness), and largest torque as a multiple of what holding the own weight takes. */
  pace: number; strength: number;
  /** How late arms and head follow a movement: 0 exactly, 1 only through their muscles. */
  loose: number;
  /** Standing: feet apart (times hip width), toes out, bent knees, bent back, head pushed forward, arms away from the body, bent elbows. */
  stance: number; toeOut: number; crouch: number; hunch: number; poke: number; armsOut: number; elbow: number; shrug: number;
  /** The free foot of a waiting figure: ahead (share of the leg), wider (share of the stance), turned out; and how far the hip tips to its side. */
  free: [number, number, number]; tilt: number;
  /** What it does while it waits. */
  habits: HabitName[];
  /** How far the arms are thrown about in a fall. */
  flail: number;
  /** How far the trunk curls up in a fall: a heavy one goes over like a tree. */
  tuck: number;
  /** Hip shifted over one leg while waiting, seconds between changes, size of breathing. */
  lounge: number; restless: number; breath: number;
  /** Steps per second against the natural pace; knee lift, bounce, sway to the side, hip and shoulder turn, arm swing, bent elbows in a run, lean. */
  cadence: number; lift: number; bounce: number; sway: number; hips: number; shoulders: number; arms: number; elbowRun: number; lean: number;
  /** Heel first (1) or flat feet (0); push from the toes. */
  heel: number; push: number;
  /** Uneven steps: 0 to 1; one foot dragged: 0 to 1; sudden jerks: 0 to 1; hands held up in front: 0 to 1. */
  uneven: number; drag: number; jerk: number; grope: number;
  /** Spring of the trunk against starts and stops: pace and damping. Low damping swings on. */
  sway2: [number, number];
  /** Speed at which steps end the swing: head steadiness 0 to 1. */
  steady: number;
  /** Knees and feet turned out when walking, metres apart as share of the hip width. */
  track: number;
  /** Nerves, 0 to 1: hands that find each other and rub, quick looks over the shoulder. */
  nerves: number;
  /** Chin lifted out of the stoop, and how far a dead neck gives way. */
  chin: number; neck: number;
  /** Strikes and shoots with one hand; what it holds is this much larger; how the arm carries a bat: swing, out, twist, elbow, roll, wrist, cock. */
  single: boolean; tool: number; carry: number[];
  /** A head wider than the shoulders: a stick is swung around it. */
  detour: boolean;
  /** How deep it goes down with a slam. */
  bow: number;
  /** Arms and head play along with the steps, 0 to 1. Seconds of running until it is out of breath, 0: never. */
  play: number; wind: number;
  /** How far the arms are held out in a run: past a belly further. */
  runOut: number;
  /** Hand size decides how far a resting hand is closed. */
  fist: number;
  /** A shot in the head does not kill it, it is hard to push, its blows take longer. */
  heavy: boolean;
  /** Never killed, cut, shot or wounded, and nobody's target: pushes and blasts only knock it over. Every child, whatever the recipe says. */
  unharmed: boolean;
  /** The face of the infected. */
  undead: boolean;
  /** Never on its feet: lies on the front and crawls, from the first moment and again after every fall. In a recipe `set: { prone: true }`. */
  prone: boolean;
  /** Limbs it lost long ago, dry stumps: `set: { lost: ['shinL', 'shinR'] }`, names as in limbs.ts. */
  lost: Limb[];
  /** What it has in hand besides a weapon: a shield on the left arm, a stick it walks with (carried.ts). In a recipe `set: { carries: 'shield' }`. */
  carries: '' | 'shield' | 'stick';
  /** Its weapons in sizes of their own; left out: as weapons.ts has them. */
  weapons?: Arms;
  /** Name of its nature in the library of faces, and of its voice. */
  persona: string; voice: string; kg: number;
  /** m/s, m/s2, rad/s and the seconds it lies before it gets up. An attitude has them for a leg of 66 cm; other legs find their own. */
  speed: Speed; /** Speeds that the recipe gives itself. */ own?: (keyof Speed)[];
  /** No sheet in the recipe: the body decides (nature.ts), but for these fields. */ byBody?: string[];
  /** Blows in their order when it hunts by itself, and seconds between them. */
  fight: { hunt: ActionName[]; wait: number };
};
export type Speed = { walk: number; run: number; accel: number; brake: number; turn: number; rise: number };
export const traits = { heavy: 'heavy', undead: 'undead', 'one-handed': 'single', unharmed: 'unharmed' } as const;
export type Trait = keyof typeof traits;
/** `motion` in the recipe of a figure (filmfig/figures/SCHEMA.md). */
export type Motion = {
  /** Left out: weight and way of moving come from the body. */ sheet?: string; kg?: number; persona: string; voice?: string; habits?: string[]; traits?: string[];
  set?: Record<string, unknown>; speed?: Partial<Speed>; fight?: { hunt?: string[]; wait?: number };
  /** Sizes of its weapons, by their names in weapons.ts. */ weapons?: Record<string, number>;
};
const person: Sheet = {
  heavy: false, undead: false, prone: false, lost: [], carries: '', unharmed: false, persona: '', voice: '', kg: 65, speed: { walk: 1.4, run: 4, accel: 14, brake: 17, turn: 8.5, rise: 2.1 }, fight: { hunt: ['claw', 'bite'], wait: 1.9 },
  single: false, detour: false, tool: 1, bow: 1,
  // Searched so that the bat stays clear of head, hair and trunk.
  carry: [0.57, 0.12, 0.06, 1.77, 0.34, 0.1, 0],
  play: 0, wind: 0, runOut: 0.2, chin: 0, neck: 0.5, pace: 5, strength: 7, loose: 0.35, stance: 1.05, toeOut: 0.14, crouch: 0.006, hunch: 0.04, poke: 0.02, armsOut: 0.13, elbow: 0.28, shrug: 0,
  free: [0.12, 0.3, 0.3], tilt: 0.16, habits: [],
  flail: 1, tuck: 1, lounge: 0.6, restless: 4.5, breath: 1, cadence: 1, lift: 1, bounce: 1, sway: 1, hips: 1, shoulders: 1, arms: 1, elbowRun: 1.45, lean: 1, heel: 1, push: 1,
  uneven: 0, drag: 0, jerk: 0, grope: 0, sway2: [2.2, 0.55], steady: 0.9, track: 0.7, nerves: 0, fist: 0.33,
};
/** Ready attitudes. The names are ways to move, not figures. */
export const attitudes: Record<string, Sheet> = {
  person,
  /** Dead tired: hangs in its joints, drags a foot, then a sudden jerk. */
  undead: {
    ...person, single: true, undead: true, speed: { walk: 0.85, run: 2.3, accel: 5, brake: 7, turn: 3.6, rise: 3 }, bow: 0.55, carry: [-0.1, 0.35, 0, 0.15, 0, 0, 0.5], pace: 3.6, strength: 6, loose: 0.75, stance: 1.15, crouch: 0.05, hunch: 0.3, poke: 0.25, armsOut: 0.16, elbow: 0.3, lounge: 1.2, restless: 3.2, breath: 0.7, cadence: 0.82, lift: 0.55, bounce: 1.3,
    sway: 2.2, hips: 0.7, shoulders: 1.25, arms: 0.35, elbowRun: 0.9, lean: 1.6, heel: 0.15, push: 0.5, uneven: 0.55, drag: 0.7, jerk: 0.8, grope: 0.5, sway2: [1.3, 0.35], steady: 0.25, track: 1.1, chin: 0.5, neck: 0.42, fist: 0.24, free: [-0.1, 0.35, 0.35], tilt: 0.16, habits: ['nod', 'reel', 'twitch'],
  },
  /** Slow, with enormous weight: everything starts at the hip and takes a while to stop. */
  giant: {
    ...person, single: true, heavy: true, speed: { walk: 0.9, run: 2.2, accel: 3, brake: 3.7, turn: 3.4, rise: 2.6 }, fight: { hunt: ['slam', 'slam', 'claw'], wait: 3.2 }, tool: 1.55, carry: [-0.05, 0.42, 0, 0.3, 0, 0, 0.5], flail: 0.3, tuck: 0.25, pace: 4, strength: 10, loose: 0.45, stance: 1.45, toeOut: 0.3, crouch: 0.09, hunch: 0.24, poke: 0.12, armsOut: 0.38, elbow: 0.55, lounge: 0.4, restless: 6, breath: 1.6, cadence: 0.86, lift: 0.75, bounce: 1.2,
    sway: 2, hips: 1.1, shoulders: 1.4, arms: 0.7, elbowRun: 0.9, lean: 1, heel: 0.35, push: 0.6, uneven: 0.08, sway2: [1.1, 0.5], steady: 0.6, track: 1.25, chin: 0.22, neck: 0.3, fist: 0.5, free: [0.16, 0.2, 0.2], tilt: 0.12, habits: ['heave', 'roll', 'knuckles'],
  },
  /** Too much spring for so little weight: quick short steps on the toes, knees high, arms flying, never on one spot. */
  child: {
    ...person, unharmed: true, fight: { hunt: ['shove'], wait: 1.4 }, speed: { walk: 1.5, run: 4.4, accel: 16, brake: 14, turn: 9, rise: 1.6 }, tool: 0.7, detour: true, carry: [-0.25, 0.42, 0, 0.12, 0, 0, 0.35], pace: 6.5, strength: 10, loose: 0.42, stance: 1.15, toeOut: 0.04, armsOut: 0.3, elbow: 0.4, free: [0.2, 0.3, 0.1], tilt: 0.22, flail: 1.2,
    lounge: 1.2, restless: 1.1, breath: 1.3, cadence: 1.2, lift: 2, bounce: 2.4, sway: 1.3, hips: 0.9, shoulders: 1.35, arms: 1.5, elbowRun: 1, lean: 1.2, heel: 0.4, push: 1.35, uneven: 0.1, sway2: [3, 0.36], steady: 0.6, track: 0.95, fist: 0.28, neck: 0.42, play: 1, habits: ['kick', 'gaze', 'hop', 'sleeve', 'dangle'],
  },
  /** Rolls from one leg to the other on short steps, wide apart; the arms ride over the hips, the weight swings on after a stop, and a run costs its breath. */
  stout: {
    ...person, fight: { hunt: ['shove'], wait: 2.2 }, speed: { walk: 1.1, run: 2.9, accel: 6, brake: 7, turn: 5, rise: 3 }, pace: 4.6, strength: 8, loose: 0.45, stance: 1.35, toeOut: 0.3, crouch: 0.02, hunch: 0, armsOut: 0.4, elbow: 0.5, free: [0.08, 0.15, 0.3], tilt: 0.16,
    lounge: 0.8, restless: 5, breath: 1.7, cadence: 1.14, lift: 0.8, bounce: 0.9, sway: 2.8, hips: 1.6, shoulders: 1, arms: 0.8, elbowRun: 1.35, lean: 0.55, heel: 0.8, push: 0.75, sway2: [1.5, 0.36], steady: 0.8, track: 1.35, fist: 0.36, play: 0.2, wind: 3.5, runOut: 0.62, neck: 0.36, habits: ['belly', 'watch', 'behind'],
  },
};
/** What an ordinary person does while it waits, by its persona, if the recipe names nothing else. */
const idle: Record<string, HabitName[]> = {
  bright: ['behind', 'akimbo', 'bounce'], nervous: ['startle', 'watch', 'behind'], drowsy: ['nod', 'watch', 'gaze'], sour: ['akimbo', 'watch', 'kick'],
  firm: ['akimbo', 'behind', 'watch'], ill: ['nod', 'reel', 'twitch'], curious: ['gaze', 'behind', 'bounce'], warm: ['watch', 'akimbo', 'gaze'],
};
const known = (what: string, name: string, list: object) => {
  if (!Object.hasOwn(list, name)) throw new Error(`motion: ${what} "${name}" is unknown. Known: ${Object.keys(list).join(', ')}`);
};
/** The sheet of one figure: its attitude, changed by its recipe. Whatever is misspelled stops here and not as a stiff figure later. */
export function character(m: Motion): Sheet {
  const { sheet = 'person' } = m;
  known('sheet', sheet, attitudes);
  const base = attitudes[sheet], s: Sheet = { ...base, ...m.set, kg: m.kg ?? 0, persona: m.persona, voice: m.voice ?? base.voice, habits: (m.habits as HabitName[]) ?? (m.sheet ? base.habits : idle[m.persona] ?? []), speed: { ...base.speed, ...m.speed }, fight: { ...base.fight, ...(m.fight as Sheet['fight']) } };
  for (const [k, v] of Object.entries(m.set ?? {})) {
    known('set', k, person);
    const like = person[k as keyof Sheet];
    if (/^(kg|persona|voice|habits|speed|fight|heavy|undead|single|unharmed)$/.test(k) || typeof v !== typeof like || (k !== 'lost' && Array.isArray(like) && (v as unknown[]).length !== like.length)) throw new Error(`motion: set.${k} cannot be ${JSON.stringify(v)}`);
  }
  if (m.traits) for (const t of Object.values(traits)) s[t] = false;
  for (const t of m.traits ?? []) { known('trait', t, traits); s[traits[t as Trait]] = true; }
  s.unharmed ||= base.unharmed;
  for (const n of Object.keys(m.weapons ?? {})) known('weapon', n, weapons);
  if (m.weapons) s.weapons = m.weapons as Arms;
  for (const l of s.lost) known('limb', l, limbs);
  if (s.lost.length && (s.unharmed || s.lost.includes('head'))) throw new Error('motion: a child loses no limb, and nobody comes without a head');
  for (const h of s.habits) known('habit', h, habits);
  for (const a of s.fight.hunt) known('blow', a, blows);
  for (const k of Object.keys(m.speed ?? {})) known('speed', k, person.speed);
  // What nobody typed grows with the legs, as in nature: long legs go faster and turn slower.
  s.own = Object.keys(m.speed ?? {}) as (keyof Speed)[];
  if (s.habits.length < 2 || !s.persona || (m.kg !== undefined && !(m.kg > 0))) throw new Error('motion: a figure needs a persona, at least two habits with the sheet person, and no weight or one above 0');
  if (!m.sheet) s.byBody = [...Object.keys(m.set ?? {}), ...['habits', 'fight'].filter(k => k in m), ...(m.traits ? Object.values(traits) : [])];
  return s;
}
/** Speeds of this sheet on legs of this length (hip joint to sole). */
export function paces(s: Sheet, leg: number): Speed {
  const k = Math.sqrt(leg / 0.66), own = s.own ?? [], v = s.speed, by = (n: keyof Speed, x: number) => v[n] * (own.includes(n) ? 1 : x);
  return { walk: by('walk', k), run: by('run', k), accel: by('accel', 1), brake: by('brake', 1), turn: by('turn', 1 / k), rise: by('rise', k) };
}
