import { type BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { type CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { premultiplyRow } from '../skinnedCrowd';
import { supportHeight } from './animalRecovery';
import { tau } from './pose';

/**
 * The infected elephant's authored rows, posed joint by joint from its standing idle pose (+x forward, +y up,
 * +z right; positive pitch = nose up / foot forward). Gaits plant the feet at the travel speed of their row and
 * solve the knees; attacks and falls move the whole body. Presentation only; row timings are the game's.
 */

/** Cycles per second of the gaits: a slow, heavy amble instead of the corgi trot the other quadrupeds borrow. */
export const elephantCadence = (speed: number) => (speed < 2.6 ? 0.65 : 1.15 + 0.07 * Math.max(0, speed - 4));

const legs = ['FL', 'FR', 'BL', 'BR'] as const;
type Leg = (typeof legs)[number];
/** x/y: foot offset from its standing spot; a/b: folded upper/lower angles, blended in by k; t: foot pitch; s: splay. */
type Field =
  | 'x' | 'y' | 'z' | 'pitch' | 'roll' | 'yaw' | 'fall' | 'air' | 'seat'
  | 'np' | 'ny' | 'nr' | 'hp' | 'hy' | 'jaw'
  | 'tp' | 'ty' | 'cp' | 'cy'
  | 'ear' | 'fold' | 'wp' | 'wy'
  | `${Leg}${'x' | 'y' | 'a' | 'b' | 'k' | 't' | 's'}`;
type Pose = Partial<Record<Field, number>>;
type Keys = readonly (readonly [number, Pose])[];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const wrap = (t: number) => t - Math.floor(t);

/** Monotone cubic through keyed poses: no overshoot, no velocity jumps. */
function keyed(keys: Keys, t: number): Pose {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i],
    [t1, b] = keys[i + 1];
  const h = t1 - t0,
    u = clamp((t - t0) / h);
  const out: Pose = {};
  for (const f of new Set(keys.flatMap(([, pose]) => Object.keys(pose) as Field[]))) {
    const v0 = a[f] ?? 0,
      v1 = b[f] ?? 0,
      d = (v1 - v0) / h;
    const tangent = (before: number, after: number) => (before * after <= 0 ? 0 : (2 * before * after) / (before + after));
    const m0 = i ? tangent((v0 - (keys[i - 1][1][f] ?? 0)) / (t0 - keys[i - 1][0]), d) : 0;
    const m1 = i + 2 < keys.length ? tangent(d, ((keys[i + 2][1][f] ?? 0) - v1) / (keys[i + 2][0] - t1)) : 0;
    const u2 = u * u,
      u3 = u2 * u;
    out[f] = (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * v1 + (u3 - u2) * h * m1;
  }
  return out;
}

function each(names: readonly Leg[], values: Partial<Record<'x' | 'y' | 'a' | 'b' | 'k' | 't' | 's', number>>): Pose {
  const out: Pose = {};
  for (const leg of names) for (const [key, v] of Object.entries(values)) out[`${leg}${key}` as Field] = v;
  return out;
}
const front = ['FL', 'FR'] as const,
  hind = ['BL', 'BR'] as const,
  left = ['FL', 'BL'] as const,
  right = ['FR', 'BR'] as const;
const folded = (frontA: number, frontB: number, hindA: number, hindB: number): Pose => ({
  ...each(front, { k: 1, a: frontA, b: frontB }),
  ...each(hind, { k: 1, a: hindA, b: hindB }),
});

type Gait = {
  speed: number;
  duty: number;
  lift: number;
  /** Body drop, bounce and side sway. */
  low: number;
  bob: number;
  sway: number;
  /** Head and trunk carriage, and how far they swing behind the steps. */
  head: number;
  trunk: number;
  swing: number;
  ears: number;
  limp?: Leg;
};
const gaits: Record<string, Gait> = {
  walk: { speed: 1, duty: 0.66, lift: 0.3, low: 0.09, bob: 0.035, sway: 0.035, head: -0.02, trunk: -0.1, swing: 0.16, ears: 0.12 },
  shamble: { speed: 1, duty: 0.7, lift: 0.3, low: 0.13, bob: 0.06, sway: 0.075, head: -0.2, trunk: -0.34, swing: 0.24, ears: 0.1, limp: 'FR' },
  run: { speed: 4, duty: 0.3, lift: 0.44, low: 0.14, bob: 0.09, sway: 0.03, head: -0.08, trunk: 0.05, swing: 0.14, ears: 0.3 },
  'infected-run': { speed: 4.2, duty: 0.3, lift: 0.4, low: 0.16, bob: 0.1, sway: 0.05, head: -0.18, trunk: -0.18, swing: 0.2, ears: 0.22 },
  'infected-frail': { speed: 4.6, duty: 0.27, lift: 0.4, low: 0.2, bob: 0.07, sway: 0.08, head: -0.34, trunk: -0.42, swing: 0.26, ears: 0.14, limp: 'BL' },
  'infected-lurch': { speed: 5, duty: 0.25, lift: 0.46, low: 0.17, bob: 0.14, sway: 0.09, head: -0.14, trunk: -0.12, swing: 0.3, ears: 0.28, limp: 'FL' },
  'infected-sprint': { speed: 5.6, duty: 0.24, lift: 0.55, low: 0.17, bob: 0.12, sway: 0.03, head: -0.28, trunk: 0.34, swing: 0.1, ears: 0.5 },
};

/** Lateral-sequence amble: hind left, fore left, hind right, fore right. */
function amble(t: number, g: Gait): Pose {
  const pose: Pose = {},
    travel = (g.speed * g.duty) / elephantCadence(g.speed);
  const offsets: Record<Leg, number> = { BL: 0, FL: 0.25, BR: 0.5, FR: 0.75 };
  for (const leg of legs) {
    const p = wrap(t - offsets[leg]),
      weak = leg === g.limp ? 0.72 : 1;
    if (p < g.duty) pose[`${leg}x`] = travel * (0.5 - p / g.duty);
    else {
      const u = (p - g.duty) / (1 - g.duty),
        u2 = u * u,
        u3 = u2 * u;
      const tangent = (-travel / g.duty) * (1 - g.duty) * 0.3;
      pose[`${leg}x`] = (2 * u3 - 3 * u2 + 1) * (-travel / 2) + (u3 - 2 * u2 + u) * tangent + (3 * u2 - 2 * u3) * (travel / 2) + (u3 - u2) * tangent;
      pose[`${leg}y`] = g.lift * weak * Math.sin(Math.PI * Math.pow(u, 0.85));
      // The toes hang from a well lifted foot only, or they would drag along the road.
      pose[`${leg}t`] = -0.7 * clamp((g.lift * weak) / 0.42 - 0.2) * Math.sin(Math.PI * clamp(u / 0.8));
    }
  }
  // The body drops onto each forefoot; a bad leg makes it drop much further on that side.
  const bad = g.limp ? Math.pow(Math.max(0, Math.cos(tau * (t - offsets[g.limp] - g.duty / 2))), 2) : 0;
  const side = g.limp?.endsWith('L') ? -1 : 1;
  pose.y = -g.low + g.bob * Math.cos(tau * 2 * (t - 0.12)) - bad * g.bob;
  pose.roll = g.sway * Math.sin(tau * (t - 0.1)) + bad * 0.06 * side;
  pose.pitch = 0.025 * Math.sin(tau * 2 * t) - bad * (g.limp?.startsWith('F') ? 0.05 : -0.04);
  pose.np = g.head * 0.5 + 0.05 * Math.sin(tau * 2 * (t - 0.22));
  pose.hp = g.head * 0.5 + 0.035 * Math.sin(tau * 2 * (t - 0.3));
  pose.ny = 0.05 * Math.sin(tau * (t - 0.2));
  // The heavy trunk trails the body: one slow swing to each side per cycle.
  pose.tp = g.trunk + g.swing * 0.35 * Math.sin(tau * (t - 0.35));
  pose.ty = g.swing * 0.8 * Math.sin(tau * (t - 0.3));
  pose.cp = 0.1 * g.trunk + g.swing * 0.5 * Math.sin(tau * (t - 0.5));
  pose.cy = g.swing * Math.sin(tau * (t - 0.48));
  pose.ear = g.ears + 0.14 * Math.sin(tau * 2 * (t - 0.3));
  pose.jaw = -0.05 - 0.04 * Math.sin(tau * 2 * t);
  pose.wp = 0.1;
  pose.wy = 0.3 * Math.sin(tau * (t - 0.4));
  return pose;
}

/** Standing about: a healthy weight shift, a slumped sway with a twitch, and a wide, sniffing search. */
function loiter(name: string, t: number): Pose | undefined {
  const wave = (k: number, lag: number) => Math.sin(tau * (k * t - lag));
  if (name === 'idle')
    return {
      z: 0.05 * wave(1, 0), roll: 0.018 * wave(1, 0), y: -0.04 + 0.02 * wave(2, 0.25), np: -0.12 + 0.04 * wave(1, 0.2), ny: 0.09 * wave(1, 0.15),
      tp: -0.24 + 0.05 * wave(1, 0.3), ty: 0.16 * wave(1, 0.3), cp: -0.2 + 0.08 * wave(1, 0.45), cy: 0.2 * wave(1, 0.42), ear: 0.12 + 0.12 * wave(2, 0.1), jaw: -0.04, wy: 0.35 * wave(2, 0.2),
    };
  if (name === 'infected-idle') {
    // One ugly jerk of head and ears late in the sway.
    const jerk = Math.exp(-Math.pow((t - 0.62) / 0.035, 2)) - 0.6 * Math.exp(-Math.pow((t - 0.7) / 0.05, 2));
    return {
      z: 0.1 * wave(1, 0), roll: 0.045 * wave(1, 0), y: -0.05 + 0.02 * wave(2, 0.25), np: -0.05 + 0.05 * wave(2, 0.3) + 0.1 * jerk, hp: -0.03,
      ny: 0.1 * wave(1, 0.2) - 0.12 * jerk, nr: 0.06 * wave(1, 0.15), tp: -0.05 + 0.06 * wave(2, 0.4), ty: 0.2 * wave(1, 0.5), cp: -0.04 + 0.1 * wave(1, 0.1), cy: 0.26 * wave(1, 0.55),
      ear: 0.05 + 0.4 * jerk, jaw: -0.16 - 0.07 * wave(2, 0.1) - 0.1 * jerk, wp: 0.1, wy: 0.15 * wave(1, 0.3),
    };
  }
  if (name === 'infected-search')
    return {
      z: -0.09 * wave(1, 0.05), x: 0.05, y: -0.05, roll: -0.03 * wave(1, 0.05), yaw: 0.04 * wave(1, 0.05), np: 0.07 + 0.07 * wave(2, 0.15), hp: 0.03, ny: 0.34 * wave(1, 0), hy: 0.2 * wave(1, 0.07),
      tp: 0.1 + 0.08 * wave(2, 0.3), ty: 0.24 * wave(1, 0.12), cp: 0.24 * wave(4, 0.1), cy: 0.22 * wave(1, 0.2), ear: 0.4 + 0.2 * wave(2, 0.05), jaw: -0.1, wp: 0.2, wy: 0.4 * wave(2, 0.1),
    };
  return undefined;
}

/** A broken-down drag on folded knees, one foot at a time. */
function crawl(t: number): Pose {
  const pose = amble(t, { speed: 0.72, duty: 0.72, lift: 0.28, low: 0.5, bob: 0.04, sway: 0.08, head: -0.12, trunk: 0.1, swing: 0.3, ears: -0.1 });
  pose.pitch = -0.04 + 0.04 * Math.sin(tau * t);
  return pose;
}

const stand: Pose = {};
/** Lying flat on one flank (`side` +1 rolls onto the right); the ears fold back against the neck. */
const flank = (side: number): Pose => ({
  fall: side * 1.45,
  seat: 1,
  ...each(side > 0 ? left : right, { k: 1, a: 0.45, b: -0.15 }),
  ...each(side > 0 ? right : left, { k: 1, a: 0.1, b: -0.4 }),
  np: -0.2,
  ny: side * 0.1,
  tp: -0.55,
  ty: -side * 0.2,
  cp: -0.5,
  fold: 1,
  jaw: -0.22,
  wp: -0.3,
});
/** Gone stiff: legs straight out, head thrown back and the trunk flung forward along the road. */
const stiff: Pose = { ...flank(1), ...each(front, { a: 0.55, b: -0.1 }), ...each(hind, { a: -0.35, b: -0.15 }), np: 0.12, hp: 0.06, tp: 0.1, cp: 0.35, jaw: -0.4, fold: 0.6 };
/** Tipped far over onto the back of the flank, every leg its own way. */
const sprawled: Pose = { ...flank(1), fall: 1.6, FLa: 0.95, FLb: -0.9, FRa: 0.25, FRb: -0.3, BLa: -0.5, BLb: -0.5, BRa: 0.35, BRb: -0.9, np: 0.05, ny: -0.2, tp: 0.15, cp: -0.35, cy: 0.4, jaw: -0.35, fold: 0.7 };
/** Down on the chest with the legs under the body. */
const sternum: Pose = { seat: 1, fall: 0.04, ...folded(1.0, -2.3, 0.85, -2.0), ...each(left, { s: -0.14 }), ...each(right, { s: 0.14 }), np: -0.12, hp: -0.05, tp: -0.3, cp: 0.2 };
/** Knocked off its feet but alive: leaning on one flank over folded legs. */
const propped: Pose = { ...sternum, fall: 1.0, np: -0.18, tp: -0.25, cp: -0.1, fold: 0.5, jaw: -0.2 };
const slumped: Pose = { ...sternum, np: -0.34, hp: -0.12, fall: 0.1, tp: -0.45, cp: 0.1, cy: 0.4, jaw: -0.25, fold: 0.4 };

const rows: Record<string, Keys> = {
  // The plain telegraph: weight back onto the haunches, head up, trunk coiled.
  windup: [
    [0, stand],
    [0.3, { x: -0.14, y: -0.1, pitch: 0.06, np: 0.1, hp: 0.06, tp: 0.08, cp: -0.18, jaw: -0.2, ear: 0.2 }],
    [0.75, { x: -0.24, y: -0.14, pitch: 0.09, np: 0.17, hp: 0.09, tp: 0.12, cp: -0.3, jaw: -0.34, ear: 0.4, FRy: 0.28, FRx: 0.12, FRt: -0.6 }],
    [1, { x: -0.24, y: -0.14, pitch: 0.09, np: 0.18, hp: 0.09, tp: 0.13, cp: -0.32, jaw: -0.34, ear: 0.42, FRy: 0.18, FRx: 0.2, FRt: -0.4 }],
  ],
  // Lunges over the forefeet and throws the head through.
  swing: [
    [0, { x: -0.2, y: -0.12, np: 0.15, tp: 0.1, cp: -0.25, jaw: -0.3, ear: 0.4 }],
    [0.2, { x: 0.2, y: -0.16, pitch: -0.07, np: -0.22, hp: -0.12, tp: -0.2, cp: 0.12, jaw: -0.25, ear: 0.3, FRx: 0.35, BLx: -0.05 }],
    [0.42, { x: 0.26, y: -0.17, pitch: -0.08, np: -0.26, hp: -0.14, ny: 0.2, tp: -0.28, cp: 0.2, jaw: -0.1, FRx: 0.35 }],
    [0.7, { x: 0.1, y: -0.1, np: -0.06, ny: -0.08, tp: 0.03, cp: -0.05, FRx: 0.16, FRy: 0.14 }],
    [1, stand],
  ],
  hurt: [
    [0, stand],
    [0.34, { x: -0.12, y: -0.11, roll: 0.05, np: 0.02, ny: 0.07, hp: 0.01, hy: 0.02, jaw: -0.3, tp: -0.04, ty: -0.07, cp: 0.02, ear: -0.2, FLy: 0.14, FLx: -0.12 }],
    [0.66, { x: -0.07, y: -0.08, roll: -0.02, np: -0.03, ny: -0.01, jaw: -0.14, tp: -0.05, ty: 0.05, cy: 0.06, ear: 0.15 }],
    [1, stand],
  ],
  // Front knees give way, the rump follows, then over onto the right flank with one heavy bounce.
  die: [
    [0, { seat: 0 }],
    [0.12, { seat: 0.4, np: 0.18, hp: 0.06, pitch: 0.05, fall: 0.02, jaw: -0.35, tp: 0.16, cp: -0.15, ear: 0.35 }],
    [0.32, { seat: 1, pitch: -0.2, fall: 0.14, ...folded(0.75, -1.7, 0.1, -0.2), np: 0, tp: -0.1, jaw: -0.28 }],
    [0.5, { seat: 1, pitch: -0.1, fall: 0.44, ...folded(0.85, -1.7, 0.6, -1.2), np: -0.1, tp: -0.2, cp: 0.05 }],
    [0.68, { seat: 1, fall: 1.0, ...folded(0.65, -1.1, 0.45, -0.8), np: 0.02, tp: -0.2, fold: 0.6 }],
    [0.82, { ...flank(1), fall: 1.5, np: 0.02, tp: -0.2, cp: -0.1 }],
    [0.91, { ...flank(1), fall: 1.4, np: -0.24, tp: -0.5, cp: -0.42 }],
    [1, flank(1)],
  ],
  // Hind legs fold first: sits back with the trunk thrown up, then topples left.
  'death-back': [
    [0, { seat: 0 }],
    [0.14, { seat: 0.5, x: -0.1, np: 0.24, hp: 0.12, jaw: -0.38, tp: 0.3, cp: 0.15, ear: 0.4 }],
    [0.34, { seat: 1, x: -0.15, pitch: 0.32, fall: -0.1, ...folded(0.35, -0.5, 0.8, -1.55), np: 0.12, tp: 0.2, jaw: -0.3 }],
    [0.52, { seat: 1, x: -0.15, pitch: 0.22, fall: -0.45, ...folded(0.6, -1.0, 0.75, -1.4), np: 0, tp: 0 }],
    [0.7, { seat: 1, x: -0.15, pitch: 0.06, fall: -1.05, ...folded(0.5, -0.8, 0.5, -0.9), np: 0.04, tp: -0.1, fold: 0.6 }],
    [0.84, { ...flank(-1), fall: -1.5, np: 0.04, tp: -0.15 }],
    [0.92, { ...flank(-1), fall: -1.4, np: -0.24, tp: -0.5, cp: -0.42 }],
    [1, { ...flank(-1), np: -0.05, tp: -0.2, cp: -0.7 }],
  ],
  // Legs cross, it sways the other way first and goes over sideways with the legs thrown out.
  'death-side': [
    [0, { seat: 0 }],
    [0.16, { seat: 0.6, z: -0.12, roll: -0.14, ...each(left, { s: -0.16 }), FRy: 0.2, ny: -0.2, np: 0.1, jaw: -0.3, tp: 0.1, ty: -0.15 }],
    [0.36, { seat: 1, fall: 0.26, ...folded(0.2, -0.8, 0.3, -0.5), ny: -0.2, tp: 0, ty: -0.2 }],
    [0.56, { seat: 1, fall: 0.8, ...folded(0.4, -0.7, 0.05, -0.5), ny: -0.18, tp: 0.05, ty: -0.2, fold: 0.4 }],
    [0.76, { ...stiff, fall: 1.52, np: 0.16, tp: 0.12 }],
    [0.87, { ...stiff, fall: 1.36, ...each(front, { a: 0.62, b: -0.4 }), np: -0.12, tp: -0.2, cp: 0 }],
    [1, stiff],
  ],
  // Drops in its own tracks onto the chest; the head and trunk sink last.
  'death-crumple': [
    [0, { seat: 0 }],
    [0.16, { seat: 0.5, np: 0.16, pitch: 0.06, jaw: -0.3, tp: 0.25, cp: -0.2, ear: 0.4 }],
    [0.4, { seat: 1, ...folded(0.7, -1.4, 0.55, -1.15), np: 0.06, tp: 0.1, jaw: -0.3 }],
    [0.58, { ...sternum, np: 0.04, tp: -0.1 }],
    [0.7, { ...sternum, y: 0.07, np: -0.22 }],
    [0.86, { ...slumped, np: -0.42, hp: -0.16 }],
    [1, slumped],
  ],
  knockdown: [
    [0, { seat: 0 }],
    [0.2, { seat: 0.8, pitch: 0.16, x: -0.1, roll: 0.08, fall: 0.05, ...folded(0.7, -1.1, 0.25, -0.45), np: 0.2, jaw: -0.3, tp: 0.25, ear: 0.45 }],
    [0.42, { seat: 1, fall: 0.36, x: -0.16, pitch: 0.06, ...folded(0.85, -1.3, 0.6, -1.0), np: 0.08, tp: 0.1 }],
    [0.64, { seat: 1, fall: 0.82, x: -0.2, ...folded(0.95, -1.7, 0.75, -1.5), np: 0.04, tp: -0.05 }],
    [0.8, { ...propped, fall: 1.14, x: -0.2, np: -0.05, tp: -0.1 }],
    [0.9, { ...propped, fall: 0.94, x: -0.2, np: -0.3, tp: -0.45 }],
    [1, { ...propped, x: -0.2 }],
  ],
  // Rolls onto the chest, props the forelegs, heaves the rump up and shakes its head.
  'get-up': [
    [0, propped],
    [0.12, { ...propped, np: 0.14, tp: 0.05, jaw: -0.3, fold: 0.2 }],
    [0.3, { ...sternum, fall: 0.16, np: 0.08, tp: -0.1 }],
    [0.48, { seat: 1, pitch: 0.24, ...folded(0.5, -0.45, 0.75, -1.55), np: -0.14, tp: -0.2, cp: 0.15 }],
    [0.64, { seat: 1, pitch: -0.1, ...folded(0.25, -0.2, 0.45, -0.7), np: 0.08 }],
    [0.77, { seat: 0.3, y: -0.14, np: -0.16, ny: -0.3, hy: -0.16, tp: -0.1, ty: 0.25, ear: 0.4 }],
    [0.86, { y: -0.04, np: -0.05, ny: 0.3, hy: 0.16, ty: -0.25, cy: -0.2, ear: -0.2, jaw: -0.2 }],
    [0.93, { ny: -0.14, ty: 0.1, ear: 0.3 }],
    [1, stand],
  ],
  // Lifted off its feet and slammed down on its side.
  flung: [
    [0, { seat: 0 }],
    [0.22, { seat: 1, air: 0.35, x: -0.15, pitch: 0.26, fall: 0.2, ...folded(0.8, -1.1, -0.4, -0.5), np: 0.26, jaw: -0.35, tp: 0.35, ear: 0.5 }],
    [0.46, { seat: 1, air: 0.7, x: -0.3, pitch: 0.2, fall: 0.7, ...folded(0.45, -0.6, 0.35, -0.9), np: 0.18, tp: 0.3, ty: -0.2, ear: 0.4 }],
    [0.66, { seat: 1, air: 0.35, x: -0.4, fall: 1.2, ...folded(0.75, -0.4, -0.15, -0.5), tp: 0.2 }],
    [0.8, { ...sprawled, x: -0.45, fall: 1.66, np: 0.2 }],
    [0.9, { ...sprawled, x: -0.45, air: 0.12, fall: 1.48, np: -0.05, tp: 0 }],
    [1, { ...sprawled, x: -0.45 }],
  ],
  'infection-stagger': [
    [0, stand],
    [0.2, { z: 0.22, roll: 0.15, y: -0.14, np: -0.06, ny: 0.26, hy: 0.12, jaw: -0.2, tp: -0.08, ty: 0.12, FRy: 0.3, FRs: -0.2 }],
    [0.4, { z: -0.18, roll: -0.14, y: -0.2, np: 0.1, ny: -0.18, jaw: -0.35, tp: 0.12, ty: -0.12, FRs: -0.18, BLy: 0.25, BLs: 0.2, ear: 0.6 }],
    [0.6, { x: -0.18, y: -0.26, pitch: -0.09, np: -0.16, ny: 0.1, tp: -0.14, cp: 0.1, BLs: 0.16, FLy: 0.32, FLx: 0.3 }],
    [0.8, { x: 0.08, z: 0.14, roll: 0.12, y: -0.14, np: 0.05, ny: -0.2, hy: -0.1, ty: 0.12, FLx: 0.3, FRy: 0.2, jaw: -0.3 }],
    [1, stand],
  ],
  'infection-collapse': [
    [0, stand],
    [0.2, { seat: 0.4, z: 0.14, roll: 0.17, y: -0.16, np: 0.25, nr: 0.2, jaw: -0.4, tp: 0.3, FRs: -0.2 }],
    [0.42, { seat: 1, pitch: -0.24, ...folded(0.8, -1.9, 0.15, -0.15), np: -0.05, ny: -0.25, tp: -0.2 }],
    [0.64, { ...sternum, np: -0.1, ny: -0.12 }],
    [0.86, { ...slumped, np: -0.4 }],
    [1, slumped],
  ],
  'infection-rise': [
    [0, slumped],
    [0.14, { ...slumped, np: -0.2, ny: 0.45, hy: 0.2, ty: 0.4, jaw: -0.3, fold: 0 }],
    [0.28, { ...sternum, np: 0.12, ny: -0.2, tp: 0.2 }],
    [0.45, { seat: 1, pitch: 0.26, ...folded(0.5, -0.45, 0.75, -1.55), np: -0.1, ny: -0.2, jaw: -0.25 }],
    [0.62, { seat: 1, pitch: -0.1, ...folded(0.25, -0.2, 0.45, -0.7), np: -0.2, ny: 0.2, tp: -0.2 }],
    [0.76, { seat: 0.3, y: -0.14, roll: 0.14, z: 0.1, np: 0.3, ny: -0.35, jaw: -0.38, tp: 0.35, cp: 0.25, ear: 0.5, FRs: -0.2 }],
    [0.89, { y: -0.05, roll: -0.07, np: 0.1, ny: 0.2, jaw: -0.2, tp: 0.3, ear: 0.3 }],
    [1, stand],
  ],
};
for (const side of [-1, 1]) {
  // Knocked sideways: the near legs cross-step under the body and catch it.
  rows[side < 0 ? 'stagger-left' : 'stagger-right'] = [
    [0, stand],
    [0.3, { z: side * 0.3, roll: side * 0.12, y: -0.15, np: 0.05, ny: -side * 0.12, hy: -side * 0.03, jaw: -0.28, ty: -side * 0.05, cy: -side * 0.03, ear: 0.25, ...each(side < 0 ? right : left, { s: side * 0.14 }), [side < 0 ? 'FLy' : 'FRy']: 0.36, [side < 0 ? 'BLy' : 'BRy']: 0.22 }],
    [0.55, { z: side * 0.36, roll: side * 0.07, y: -0.2, np: -0.05, ny: -side * 0.04, ty: side * 0.03, [side < 0 ? 'FRy' : 'FLy']: 0.28, [side < 0 ? 'FRs' : 'FLs']: side * 0.1 }],
    [0.8, { z: side * 0.14, roll: -side * 0.03, y: -0.05, np: -0.03, ty: -side * 0.03 }],
    [1, stand],
  ];
}

function poseOf(name: string, t: number): Pose | undefined {
  if (gaits[name]) return amble(t, gaits[name]);
  if (name === 'npc-walk' || name === 'npc-walk-relaxed') return amble(t, gaits.walk);
  if (name === 'civ-flee') return amble(t, gaits.run);
  if (name === 'crawl') return crawl(t);
  if (rows[name]) return keyed(rows[name], t);
  return loiter(name, t);
}

const parentOf: Record<string, string> = {
  hip: 'root', torso: 'hip', body: 'torso', neck: 'body', head: 'neck', trunk: 'head', trunkTip: 'trunk', jaw: 'head',
  earL: 'head', earR: 'head', tail: 'hip', backpackSocket: 'torso', stump_head: 'neck',
  ...Object.fromEntries(
    ['L', 'R'].flatMap(s => [
      [`arm${s}`, 'torso'], [`legF${s}`, `arm${s}`], [`foreArm${s}`, `legF${s}`], [`hand${s}`, `foreArm${s}`], [`pawF${s}`, `hand${s}`],
      [`leg${s}`, 'hip'], [`legB${s}`, `leg${s}`], [`shin${s}`, `legB${s}`], [`foot${s}`, `shin${s}`], [`pawB${s}`, `foot${s}`],
      [`stump_arm${s}`, 'torso'], [`stump_foreArm${s}`, `legF${s}`], [`stump_leg${s}`, 'hip'],
    ]),
  ),
};

export function elephantPerformance<T extends CrowdClip>(clip: T, matrices: Float32Array, geometry: BufferGeometry): T {
  const { parts, binds } = clip;
  if (!binds) return { ...clip, matrices };
  const width = parts.length * 16,
    index = (name: string) => parts.indexOf(name);
  // The standing frame of the baked idle is what every row is posed from.
  const idle = clip.matrices.slice(infectedClips.indexOf('idle') * framesPerClip * width).slice(0, width) as Float32Array;
  const rest = parts.map((_, i) => new Matrix4().fromArray(idle, i * 16));
  const parents = parts.map(name => index(parentOf[name] ?? (name === 'root' ? '' : 'root')));
  const order: number[] = [];
  const visit = (i: number) => {
    if (order.includes(i)) return;
    if (parents[i] >= 0) visit(parents[i]);
    order.push(i);
  };
  parts.forEach((_, i) => visit(i));
  const at = (name: string) => new Vector3().setFromMatrixPosition(rest[index(name)]);
  const chains = {
    FL: ['armL', 'legFL', 'foreArmL', 'handL', 'pawFL'],
    FR: ['armR', 'legFR', 'foreArmR', 'handR', 'pawFR'],
    BL: ['legL', 'legBL', 'shinL', 'footL', 'pawBL'],
    BR: ['legR', 'legBR', 'shinR', 'footR', 'pawBR'],
  } as const;
  const skin = new Float32Array(width),
    frame = new Matrix4(),
    body = new Matrix4(),
    inverse = new Matrix4(),
    euler = new Euler();
  const x = new Vector3(1, 0, 0),
    z = new Vector3(0, 0, 1);
  const pivot = new Vector3(-0.1, at('torso').y, 0);
  const world = parts.map(() => new Matrix4());
  const turns = new Map<number, Quaternion>(),
    placed = new Map<number, Matrix4>();
  const turn = (name: string, pitch: number, yaw = 0, roll = 0) => {
    const i = index(name);
    if (i >= 0 && (pitch || yaw || roll)) turns.set(i, new Quaternion().setFromEuler(euler.set(roll, yaw, pitch, 'YZX')));
  };
  const angle = (v: Vector3) => Math.atan2(v.y, v.x);
  const pose = (row: number, p: Pose) => {
    const v = (f: Field) => p[f] ?? 0;
    body
      .makeTranslation(pivot.x, pivot.y, 0)
      .multiply(frame.makeRotationX(v('fall')))
      .multiply(frame.makeTranslation(v('x'), v('y'), v('z')))
      .multiply(frame.makeRotationFromEuler(euler.set(v('roll'), v('yaw'), v('pitch'), 'YZX')))
      .multiply(frame.makeTranslation(-pivot.x, -pivot.y, 0));
    // Foot targets are on the road; a falling body carries them with it.
    inverse.copy(body).invert();
    turns.clear();
    placed.clear();
    turn('neck', v('np'), v('ny'), v('nr'));
    turn('head', v('hp'), v('hy'));
    turn('jaw', v('jaw'));
    turn('trunk', v('tp'), v('ty'));
    turn('trunkTip', v('cp'), v('cy'));
    // `ear` spreads (positive) or lays back the fans; `fold` presses them to the neck of a fallen body.
    turn('earL', 0, -0.6 * v('ear') + 0.75 * v('fold'));
    turn('earR', 0, 0.6 * v('ear') - 0.75 * v('fold'));
    turn('tail', v('wp'), 0, v('wy'));
    for (const leg of legs) {
      const [joint, upper, lower, ankle, paw] = chains[leg];
      const hip = at(upper),
        knee = at(lower),
        foot = at(ankle);
      const u = knee.clone().sub(hip).setZ(0),
        l = foot.clone().sub(knee).setZ(0);
      const target = new Vector3(foot.x + v(`${leg}x`), foot.y + v(`${leg}y`), foot.z).applyMatrix4(inverse);
      const reach = target.sub(hip).setZ(0);
      const l1 = u.length(),
        l2 = l.length();
      const d = clamp(reach.length(), Math.abs(l1 - l2) + 0.25, l1 + l2 - 0.002);
      const bend = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
      const a0 = angle(reach) + bend;
      const end = reach.setLength(d),
        elbow = new Vector3(Math.cos(a0) * l1, Math.sin(a0) * l1, 0);
      const k = clamp(v(`${leg}k`));
      // The standing legs are not quite straight: solve the change from their own pose.
      const d0 = clamp(foot.clone().sub(hip).setZ(0).length(), 0, l1 + l2 - 0.002);
      const bend0 = Math.acos(clamp((l1 * l1 + d0 * d0 - l2 * l2) / (2 * l1 * d0), -1, 1));
      const a00 = angle(foot.clone().sub(hip)) + bend0;
      const b00 = angle(foot.clone().sub(hip).setZ(0).setLength(d0).sub(new Vector3(Math.cos(a00) * l1, Math.sin(a00) * l1, 0)));
      const a = (a0 - a00) * (1 - k) + v(`${leg}a`) * k;
      const b = (angle(end.sub(elbow)) - b00) * (1 - k) + (v(`${leg}a`) + v(`${leg}b`)) * k;
      const roll = new Quaternion().setFromAxisAngle(x, -v(`${leg}s`));
      const qa = roll.clone().multiply(new Quaternion().setFromAxisAngle(z, a)),
        qb = roll.clone().multiply(new Quaternion().setFromAxisAngle(z, b));
      const kneeAt = knee.clone().sub(hip).applyQuaternion(qa).add(hip);
      const footAt = foot.clone().sub(knee).applyQuaternion(qb).add(kneeAt);
      // Planted and stepping feet stay level with the road; folded ones follow the shin.
      const qt = roll.clone().multiply(new Quaternion().setFromAxisAngle(z, v(`${leg}t`) - v('pitch') * (1 - k) + k * b * 0.8));
      const place = (name: string, position: Vector3, q: Quaternion) => {
        const i = index(name);
        if (i < 0) return;
        const matrix = rest[i].clone();
        matrix.premultiply(frame.makeRotationFromQuaternion(q)).setPosition(position);
        placed.set(i, matrix);
      };
      place(joint, hip, qa);
      place(upper, hip, qa);
      place(lower, kneeAt, qb);
      place(ankle, footAt, qt);
      place(paw, footAt, qt);
    }
    // Forward kinematics: each part keeps its standing offset from its parent, turned about its own joint.
    for (const i of order) {
      const parent = parents[i];
      const solved = placed.get(i);
      if (solved) world[i].copy(solved);
      else {
        if (parent >= 0) world[i].copy(rest[parent]).invert().premultiply(world[parent]).multiply(rest[i]);
        else world[i].copy(rest[i]);
        const q = turns.get(i);
        if (q) {
          const joint = new Vector3().setFromMatrixPosition(world[i]);
          world[i].premultiply(frame.makeRotationFromQuaternion(q).setPosition(joint.clone().sub(joint.clone().applyQuaternion(q))));
        }
      }
    }
    for (let i = 0; i < parts.length; i++) frame.multiplyMatrices(body, world[i]).toArray(matrices, row + i * 16);
    const seat = clamp(v('seat'));
    premultiplyRow(matrices, skin, binds, row, parts.length, 0);
    const support = supportHeight(geometry, skin, true);
    // A fallen body rests on its drawn surface; a standing one never pushes a sole or tusk under the road.
    const lift = v('air') - (support > 0 ? support * seat : support);
    for (let j = 13; j < width; j += 16) matrices[row + j] += lift;
  };
  for (let f = 0; f < clip.frames; f++) {
    const name = infectedClips[Math.floor(f / framesPerClip)];
    if (!name) continue;
    const p = poseOf(name, (f % framesPerClip) / (framesPerClip - 1));
    if (p) pose(f * width, p);
  }
  return { ...clip, matrices };
}
