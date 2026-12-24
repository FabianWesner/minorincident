import { type BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { type CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { premultiplyRow } from '../skinnedCrowd';
import { supportHeight } from './animalRecovery';
import { tau } from './pose';
import { legChains, swingAside } from './quadruped';

/**
 * The infected zebra's authored rows, posed joint by joint from its bind skeleton (+x forward, +y up, +z right,
 * positive pitch = nose up / hoof forward). Every bone keeps its length: gaits place the hooves and solve the
 * knees, falls fold the legs and seat the drawn surface on the road. Presentation only; row timings are the game's.
 */

const legs = ['FL', 'FR', 'BL', 'BR'] as const;
type Leg = (typeof legs)[number];
/** x/y: hoof offset from its standing spot; a/b: folded upper/lower angles, blended in by k; t: hoof pitch; s: splay; low: the height at which a lifted elbow stays fully below the shoulder. */
type LegField = `${Leg}${'x' | 'y' | 'a' | 'b' | 'k' | 't' | 's'}`;
type Field =
  | 'x' | 'y' | 'z' | 'pitch' | 'roll' | 'yaw' | 'fall' | 'air' | 'seat' | 'low'
  | 'nz' | 'ny' | 'nx' | 'hz' | 'hy' | 'jaw' | 'tz' | 'ty'
  | LegField;
type Pose = Partial<Record<Field, number>>;

/** The scan stands with its mouth wide open: this much closes it to about half. */
const zebraJawRest = 0.13;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const wrap = (t: number) => t - Math.floor(t);

/** Monotone cubic through keyed poses: no overshoot, no velocity jumps. */
function keyed(keys: readonly (readonly [number, Pose])[], t: number): Pose {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i],
    [t1, b] = keys[i + 1];
  const h = t1 - t0,
    u = clamp((t - t0) / h);
  const out: Pose = {};
  const fields = new Set(keys.flatMap(([, pose]) => Object.keys(pose) as Field[]));
  for (const f of fields) {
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

/** Both front or both hind legs the same, or all four. */
function each(names: readonly Leg[], values: Partial<Record<'x' | 'y' | 'a' | 'b' | 'k' | 't' | 's', number>>): Pose {
  const out: Pose = {};
  for (const leg of names) for (const [key, v] of Object.entries(values)) out[`${leg}${key}` as LegField] = v;
  return out;
}
const front = ['FL', 'FR'] as const,
  hind = ['BL', 'BR'] as const;
const folded = (frontA: number, frontB: number, hindA: number, hindB: number): Pose => ({
  ...each(front, { k: 1, a: frontA, b: frontB }),
  ...each(hind, { k: 1, a: hindA, b: hindB }),
});

/** One hoof over a gait cycle: planted and travelling back for `duty`, then gathered up and thrown forward. */
function step(pose: Pose, leg: Leg, t: number, offset: number, duty: number, travel: number, lift: number, centre: number, reach = 0) {
  const p = wrap(t - offset);
  if (p < duty) {
    pose[`${leg}x`] = centre + travel * (0.5 - p / duty);
    pose[`${leg}y`] = 0;
    pose[`${leg}t`] = 0;
    return;
  }
  const u = (p - duty) / (1 - duty),
    u2 = u * u,
    u3 = u2 * u;
  const tangent = (-travel / duty) * (1 - duty) * 0.55;
  const x = (2 * u3 - 3 * u2 + 1) * (-travel / 2) + (u3 - 2 * u2 + u) * tangent + (3 * u2 - 2 * u3) * (travel / 2) + (u3 - u2) * tangent;
  const rise = Math.sin(Math.PI * Math.pow(u, 0.8));
  // In the air it trails behind the push-off, then reaches past its landing spot and comes back to meet the road.
  pose[`${leg}x`] = centre + x - reach * Math.sin(tau * u);
  pose[`${leg}y`] = lift * rise;
  // The hoof flicks back as it leaves the road and levels out before it lands.
  pose[`${leg}t`] = -1.5 * Math.sin(Math.PI * clamp(u / 0.8)) * Math.min(1, lift / 0.25);
}

type Gallop = { duty: number; travel: number; lift: number; bob: number; rock: number; head: number; limp: number; tail: number; beat?: Record<Leg, number> };
const bounds: Record<Leg, number> = { BL: 0, BR: 0.09, FL: 0.36, FR: 0.47 };
function gallop(t: number, g: Gallop): Pose {
  const pose: Pose = {},
    beat = g.beat ?? bounds;
  step(pose, 'BL', t, beat.BL, g.duty, g.travel, g.lift * 0.9, 0.06, 0.15);
  step(pose, 'BR', t, beat.BR, g.duty, g.travel, g.lift * 0.9, 0.06, 0.15);
  step(pose, 'FL', t, beat.FL, g.duty, g.travel, g.lift, 0.02, 0.15);
  step(pose, 'FR', t, beat.FR - g.limp * 0.04, g.duty, g.travel, g.lift * (1 - g.limp * 0.3), 0.02, 0.15);
  // Gathered flight just before the hind hooves land, stretched as the forehand reaches.
  const flight = Math.cos(tau * (t - 0.85));
  // The bad foreleg gives under the weight: shoulder down, head jerked up.
  const bad = g.limp * Math.max(0, Math.cos(tau * (t - beat.FR - g.duty / 2))) ** 2;
  pose.y = -0.06 + g.bob * flight - 0.06 * bad;
  pose.pitch = g.rock * Math.cos(tau * (t - 0.27)) - 0.06 * bad;
  pose.roll = g.limp * 0.09 * Math.sin(tau * (t - 0.6)) + 0.08 * bad;
  const pump = Math.cos(tau * (t - 0.62));
  pose.nz = g.head - 0.24 * pump + 0.3 * bad;
  pose.hz = -0.55 * g.head + 0.18 * pump - (pose.pitch ?? 0) * 0.5;
  pose.ny = g.limp * 0.16 * Math.sin(tau * t);
  pose.jaw = -0.09 * Math.max(0, flight);
  pose.low = g.lift;
  pose.tz = -g.tail - 0.22 * Math.sin(tau * (t - 0.2));
  pose.ty = 0.18 * Math.sin(tau * t);
  return pose;
}
const gallops: Record<string, Gallop> = {
  run: { duty: 0.22, travel: 0.33, lift: 0.3, bob: 0.11, rock: 0.12, head: -0.2, limp: 0, tail: 0.9 },
  'infected-run': { duty: 0.22, travel: 0.35, lift: 0.32, bob: 0.11, rock: 0.13, head: -0.3, limp: 0.2, tail: 0.95 },
  // Worn out: a flat three-beat canter, hooves long on the road, the head hanging.
  'infected-frail': { duty: 0.3, travel: 0.512, lift: 0.19, bob: 0.045, rock: 0.05, head: -0.6, limp: 0.35, tail: 0.35, beat: { BL: 0, BR: 0.2, FL: 0.3, FR: 0.56 } },
  // Throws itself forward off both hind legs and falls onto the bad foreleg.
  'infected-lurch': { duty: 0.22, travel: 0.41, lift: 0.34, bob: 0.12, rock: 0.17, head: -0.2, limp: 1, tail: 0.85, beat: { BL: 0.02, BR: 0, FL: 0.34, FR: 0.52 } },
  'infected-sprint': { duty: 0.2, travel: 0.42, lift: 0.36, bob: 0.13, rock: 0.14, head: -0.42, limp: 0, tail: 1.15 },
  'zebra-stampede': { duty: 0.2, travel: 0.45, lift: 0.36, bob: 0.13, rock: 0.15, head: -0.5, limp: 0, tail: 1.2 },
};

/** Four-beat walk; `sick` favours the right fore and lets the head hang. */
function walk(t: number, sick: number): Pose {
  const pose: Pose = {},
    duty = 0.64,
    travel = 0.51;
  step(pose, 'BL', t, 0, duty, travel, 0.19, 0.02);
  step(pose, 'FL', t, 0.25, duty, travel, 0.23, 0);
  step(pose, 'BR', t, 0.5, duty, travel, 0.19 - sick * 0.07, 0.02);
  step(pose, 'FR', t, 0.75, duty, travel, 0.23 - sick * 0.13, 0);
  // Weight on the bad leg (cycle 0.75..1.39) drops the shoulder and jerks the head up.
  const bad = Math.pow(Math.max(0, Math.sin((Math.PI * wrap(t - 0.75)) / duty)), 2) * (wrap(t - 0.75) < duty ? 1 : 0);
  pose.y = -0.05 + 0.025 * Math.cos(tau * 2 * t) - sick * 0.075 * bad;
  pose.pitch = 0.018 * Math.sin(tau * 2 * t) - sick * 0.07 * bad;
  pose.roll = 0.025 * Math.sin(tau * t) + sick * 0.1 * bad;
  pose.nz = 0.07 * Math.sin(tau * 2 * t) - sick * (0.42 - 0.34 * bad);
  pose.hz = -0.05 * Math.sin(tau * 2 * t) + sick * 0.1;
  pose.ny = sick * 0.2 * Math.sin(tau * t);
  pose.nx = sick * 0.17 * Math.sin(tau * t - 1);
  pose.jaw = -sick * 0.06 * Math.max(0, Math.sin(tau * 2 * t));
  pose.ty = 0.28 * Math.sin(tau * t);
  pose.low = 0.23;
  pose.tz = -0.12;
  return pose;
}

/** A broken-down drag: chest low, knees forward, one hoof at a time. */
function crawl(t: number): Pose {
  const pose: Pose = {},
    duty = 0.68,
    travel = 0.55;
  step(pose, 'BL', t, 0, duty, travel, 0.13, -0.2);
  step(pose, 'FL', t, 0.25, duty, travel, 0.1, 0.05);
  step(pose, 'BR', t, 0.5, duty, travel, 0.13, -0.2);
  step(pose, 'FR', t, 0.75, duty, travel, 0.1, 0.05);
  pose.y = -0.3 + 0.035 * Math.cos(tau * 2 * t);
  pose.pitch = -0.02 + 0.04 * Math.sin(tau * t);
  pose.roll = 0.07 * Math.sin(tau * t);
  pose.nz = -0.62 + 0.13 * Math.sin(tau * 2 * t);
  pose.hz = 0.36;
  pose.ny = 0.16 * Math.sin(tau * t);
  pose.ty = 0.12 * Math.sin(tau * t);
  return pose;
}

const stand: Pose = {};
/** Lying flat on one flank (`side` +1 rolls onto the right). */
const flank = (side: number): Pose => ({
  fall: side * 1.48,
  seat: 1,
  ...each(['FL', 'BL'], { k: 1, a: 0.42, b: 0.06 }),
  ...each(['FR', 'BR'], { k: 1, a: 0.08, b: -0.35 }),
  ...(side < 0 ? { ...each(['FL', 'BL'], { a: 0.08, b: -0.35 }), ...each(['FR', 'BR'], { a: 0.42, b: 0.06 }) } : {}),
  nz: -0.62,
  nx: side * 0.12,
  hz: 0.12,
  jaw: -0.05,
  tz: -0.3,
});
/** The end of a fall onto a flank: the upper legs and the head arrive after the barrel, drop past their rest and come back.
 * The less time is left for it, the smaller the swing: a wide one snaps down within a frame. */
const land = (side: number, at: number): (readonly [number, Pose])[] => {
  const upper = side > 0 ? 'L' : 'R',
    lie = flank(side),
    room = Math.min(1, ((1 - at) / 0.23) ** 2),
    swing = (a: number, b: number, s: number, hindA: number, hindB: number): Pose => ({
      [`F${upper}a`]: a, [`F${upper}b`]: b, [`F${upper}s`]: side * s, [`B${upper}a`]: hindA, [`B${upper}b`]: hindB, [`B${upper}s`]: side * s * 0.7,
    }),
    towards = (pose: Pose): Pose =>
      Object.fromEntries((Object.entries(pose) as [Field, number][]).map(([field, v]) => [field, (lie[field] ?? 0) + (v - (lie[field] ?? 0)) * room]));
  return [
    [at, { ...lie, ...towards({ ...swing(0.72, -0.5, -0.34, 0.62, -0.75), fall: side * 1.53, nz: -0.24, hz: -0.05, tz: 0.1 }) }],
    [at + (1 - at) * 0.5, { ...lie, ...towards({ ...swing(0.34, 0.2, 0.05, 0.36, 0.16), fall: side * 1.44, nz: -0.7, hz: 0.2, tz: -0.4 }) }],
    [1, lie],
  ];
};
/** Slumped on the chest with the legs under the body. */
const sternum: Pose = { seat: 1, fall: 0.03, ...folded(0.85, -2.6, 0.55, -1.9), ...each(['FL', 'BL'], { s: -0.12 }), ...each(['FR', 'BR'], { s: 0.12 }), nz: -0.4, hz: 0.2, tz: -0.75 };
/** The same with the neck laid out along the road. */
const slumped: Pose = { ...sternum, nz: -0.68, hz: 0.24, ny: 0.25, fall: 0.1, BRa: 0.7, BLa: 0.45 };
/** Tipping over its left side from the chest: the near legs tuck in under the belly, or they would lever it up. */
const near: Pose = { FLa: 0.9, FLb: -2.3, FLs: 0.3, BLa: 0.55, BLb: -1.8, BLs: 0.3 };
const tipping: Pose = { ...sternum, ...near };
/** Keeled over: the upper legs still folded as they gave way. */
const keeled: Pose = { ...flank(-1), ...each(['FR', 'BR'], { a: 0.75, b: -1.4 }), ...near };

const deaths: Record<string, readonly (readonly [number, Pose])[]> = {
  // Front knees give way, the rump follows, then over onto the right flank.
  die: [
    [0, { seat: 0 }],
    [0.14, { seat: 0.4, nz: 0.2, hz: 0.15, pitch: 0.06, jaw: -0.3 }],
    [0.34, { seat: 1, pitch: -0.3, ...folded(0.6, -2.0, 0.1, -0.1), nz: 0, jaw: -0.2 }],
    [0.51, { seat: 1, pitch: -0.05, fall: 0.35, ...folded(0.75, -1.95, 0.7, -1.4), nz: -0.25 }],
    ...land(1, 0.83),
  ],
  // Hind legs fold first: sits back, then topples left.
  'death-back': [
    [0, { seat: 0 }],
    [0.14, { seat: 0.5, x: -0.08, nz: 0.3, hz: 0.25, jaw: -0.32 }],
    [0.37, { seat: 1, x: -0.12, pitch: 0.36, ...folded(0.25, -0.35, 0.72, -1.5), nz: 0.15, hz: 0.1, tz: 0.2 }],
    [0.54, { seat: 1, x: -0.12, pitch: 0.16, fall: -0.5, ...folded(0.65, -1.3, 0.7, -1.4), nz: -0.1 }],
    ...land(-1, 0.85),
  ],
  // Legs cross and it goes straight over sideways, legs thrown out.
  'death-side': [
    [0, { seat: 0 }],
    [0.16, { seat: 0.6, z: -0.07, roll: -0.16, ...each(['FL', 'BL'], { s: -0.2 }), ny: -0.25, nz: 0.2, jaw: -0.25 }],
    [0.38, { seat: 1, fall: 0.5, ...folded(0.15, -0.9, 0.35, -0.6), ny: -0.3, nz: 0.1 }],
    [0.72, { ...flank(1), fall: 1.55, ...each(front, { a: 0.75, b: -0.1 }), ...each(hind, { a: -0.3, b: -0.15 }), nz: -0.15 }],
    [0.86, { ...flank(1), fall: 1.42, ...each(front, { a: 0.7, b: -0.5 }), ...each(hind, { a: -0.25, b: -0.3 }), nz: -0.7 }],
    [1, { ...flank(1), ...each(front, { a: 0.65, b: -0.25 }), ...each(hind, { a: -0.25, b: -0.3 }) }],
  ],
  // Drops in its own tracks onto the chest; the head sinks last.
  'death-crumple': [
    [0, { seat: 0 }],
    [0.14, { seat: 0.5, nz: -0.12, pitch: -0.04, jaw: -0.15 }],
    [0.32, { seat: 1, ...folded(0.5, -1.1, 0.45, -0.95), nz: 0.04, hz: 0.1, jaw: -0.25 }],
    [0.48, { ...tipping, fall: -0.12, nz: -0.15 }],
    [0.61, { ...tipping, fall: -0.48, nz: -0.3, nx: -0.1 }],
    [0.77, { ...keeled, ...each(['FL', 'BL'], { s: 0.12 }), fall: -1.22, nz: -0.38 }],
    [0.86, { ...keeled, fall: -1.51, nz: -0.46, hz: 0.04 }],
    [0.94, { ...keeled, fall: -1.46, nz: -0.66, hz: 0.16 }],
    [1, keeled],
  ],
  knockdown: [
    [0, { seat: 0 }],
    [0.2, { seat: 0.8, pitch: 0.14, x: -0.08, ...folded(0.7, -1.2, 0.2, -0.35), nz: 0.18, jaw: -0.25 }],
    [0.46, { seat: 1, fall: 0.62, ...folded(0.8, -0.8, 0.55, -0.8), nz: 0 }],
    ...land(1, 0.83),
  ],
  // Onto the chest, forelegs out, a heave of the rump, a shake of the head.
  'get-up': [
    [0, flank(1)],
    [0.1, { ...flank(1), nz: 0.1, hz: -0.1 }],
    [0.3, { ...sternum, fall: 0.14, nz: -0.1, hz: 0.1 }],
    [0.47, { seat: 1, pitch: 0.26, ...folded(0.5, -0.45, 0.7, -1.5), nz: -0.35, hz: 0.1 }],
    [0.62, { seat: 1, pitch: -0.1, ...folded(0.25, -0.15, 0.4, -0.65), nz: 0.05 }],
    [0.76, { seat: 0.3, y: -0.08, nz: -0.35, ny: -0.3, nx: -0.25 }],
    [0.85, { y: -0.02, nz: -0.15, ny: 0.3, nx: 0.25, jaw: -0.2 }],
    [0.93, { ny: -0.15, nx: -0.1 }],
    [1, stand],
  ],
  flung: [
    [0, { seat: 0 }],
    [0.22, { seat: 1, air: 0.22, pitch: 0.18, fall: 0.22, ...folded(0.7, -1.0, -0.35, -0.5), nz: 0.2, jaw: -0.3, tz: -0.8 }],
    [0.46, { seat: 1, air: 0.42, pitch: 0.1, fall: 0.8, ...folded(0.4, -0.5, 0.35, -0.9), nz: 0.12, tz: -0.6 }],
    [0.7, { seat: 1, air: 0.3, fall: 1.25, ...folded(0.75, -0.4, -0.15, -0.5), nz: -0.1 }],
    [0.86, { ...flank(1), air: 0.1, fall: 1.55, nz: -0.25 }],
    [1, flank(1)],
  ],
  // Gathers, drives forward on the forehand and bites at the victim's height.
  swing: [
    [0, stand],
    [0.12, { x: -0.06, y: -0.04, nz: 0.12, hz: -0.04, jaw: -0.24, FRy: 0.14, FRx: 0.05, FRt: -0.6 }],
    [0.36, { x: 0.3, y: -0.1, pitch: -0.05, nz: -0.44, hz: 0.38, jaw: -0.24, FRx: 0.46, FLx: 0.1, BLx: -0.04 }],
    [0.47, { x: 0.34, y: -0.11, pitch: -0.07, nz: -0.52, hz: 0.45, jaw: 0.16, FRx: 0.46, FLx: 0.1 }],
    [0.6, { x: 0.28, y: -0.09, nz: -0.35, ny: 0.18, nx: 0.16, hz: 0.3, jaw: 0.16, FRx: 0.46, FLx: 0.1 }],
    [0.75, { x: 0.12, y: -0.04, nz: -0.1, ny: -0.14, hz: 0.1, FRx: 0.2, FRy: 0.1, FLx: 0.04 }],
    [1, stand],
  ],
  hurt: [
    [0, stand],
    [0.4, { x: -0.09, y: -0.06, pitch: 0.03, nz: 0.04, ny: 0.16, hz: -0.05, jaw: -0.22, tz: -0.35 }],
    [0.68, { x: -0.05, y: -0.04, nz: -0.14, ny: -0.08, jaw: -0.05 }],
    [1, stand],
  ],
  // Head low, a forehoof raking the road, then the gallop takes over at the same pose family.
  tell: [
    [0, stand],
    [0.16, { x: -0.06, y: -0.05, nz: -0.45, hz: 0.25, FRx: 0.34, FRy: 0.22, FRt: -0.5, tz: -0.5 }],
    [0.3, { x: -0.08, y: -0.07, nz: -0.55, hz: 0.3, FRx: -0.18, FRy: 0, jaw: -0.25, tz: -0.8, ty: 0.3 }],
    [0.45, { x: -0.06, y: -0.05, nz: -0.5, hz: 0.3, FRx: 0.34, FRy: 0.22, FRt: -0.5, jaw: -0.2, tz: -0.7, ty: -0.3 }],
    [0.6, { x: -0.1, y: -0.12, nz: -0.6, ny: 0.15, hz: 0.35, FRx: -0.18, jaw: -0.3, tz: -0.9, ty: 0.3 }],
    [0.78, { x: -0.1, y: -0.14, pitch: 0.1, nz: -0.6, hz: 0.4, jaw: -0.3, tz: -1 }],
    [1, stand],
  ],
  // Weight onto the forehand, rump up, both hind hooves shot back from the hip.
  'zebra-rear-kick': [
    [0, stand],
    [0.17, { x: 0.08, y: -0.04, pitch: -0.08, nz: -0.45, hz: 0.1, ny: 0.5, tz: -0.4 }],
    [0.34, { x: 0.12, y: -0.08, pitch: -0.05, nz: -0.6, hz: 0.1, ny: 0.55, ...each(hind, { x: 0.2 }), tz: -0.6 }],
    [0.44, { x: 0.14, y: 0.16, pitch: -0.36, nz: -0.3, hz: 0.3, ny: 0.4, ...each(hind, { k: 1, a: 0.5, b: -1.2, t: -0.8 }), jaw: -0.2, tz: -0.9 }],
    [0.53, { x: 0.16, y: 0.3, pitch: -0.52, nz: -0.15, hz: 0.4, ny: 0.3, ...each(hind, { k: 1, a: -0.42, b: -0.8, t: -0.9 }), jaw: -0.32, tz: -1.3 }],
    [0.63, { x: 0.13, y: 0.25, pitch: -0.5, nz: -0.44, hz: 0.24, ny: 0.2, ...each(hind, { k: 1, a: -0.44, b: -0.95, t: -1 }), jaw: -0.25, tz: -1.2 }],
    [0.73, { x: 0.12, y: 0.12, pitch: -0.2, nz: -0.35, hz: 0.25, ...each(hind, { k: 1, a: 0.1, b: -0.9, t: -0.6 }), tz: -0.7 }],
    [0.83, { x: 0.02, y: -0.1, pitch: 0.03, nz: -0.15, hz: 0.1, tz: -0.2 }],
    [0.92, { y: -0.02, nz: 0.04 }],
    [1, stand],
  ],
  'infection-stagger': [
    [0, stand],
    [0.2, { z: 0.1, roll: 0.14, y: -0.07, nz: -0.3, ny: 0.35, nx: 0.3, FRy: 0.14, FRs: -0.22, jaw: -0.15 }],
    [0.38, { z: -0.09, roll: -0.13, y: -0.12, nz: 0, ny: -0.22, nx: -0.22, FRs: -0.2, BLy: 0.12, BLs: 0.2, jaw: -0.3 }],
    [0.58, { x: -0.1, y: -0.18, pitch: -0.08, nz: -0.42, ny: 0.15, BLs: 0.18, FLy: 0.16, FLx: 0.2 }],
    [0.78, { x: 0.05, z: 0.08, roll: 0.12, y: -0.09, nz: 0, ny: -0.2, nx: -0.22, FLx: 0.2, FRy: 0.1, jaw: -0.25 }],
    [1, stand],
  ],
  'infection-collapse': [
    [0, stand],
    [0.2, { seat: 0.4, z: 0.09, roll: 0.16, y: -0.1, nz: 0.3, nx: 0.3, jaw: -0.35, FRs: -0.2 }],
    [0.42, { seat: 1, pitch: -0.28, ...folded(0.6, -1.95, 0.15, -0.15), nz: -0.05, ny: -0.2 }],
    [0.62, { ...sternum, nz: -0.15, ny: -0.1 }],
    [0.86, { ...slumped, nz: -0.72 }],
    [1, slumped],
  ],
  'infection-rise': [
    [0, slumped],
    [0.12, { ...slumped, nz: -0.52, hz: 0.2, ny: 0.4, nx: 0.25, jaw: -0.2 }],
    [0.24, { ...sternum, nz: -0.45, hz: 0.2, ny: -0.2 }],
    [0.42, { seat: 1, pitch: 0.26, ...folded(0.5, -0.45, 0.7, -1.5), nz: -0.05, ny: -0.2, jaw: -0.25 }],
    [0.6, { seat: 1, pitch: -0.1, ...folded(0.25, -0.15, 0.4, -0.65), nz: -0.4, ny: 0.2 }],
    [0.76, { seat: 0.3, y: -0.1, roll: 0.14, z: 0.08, nz: 0.15, ny: -0.35, nx: -0.3, jaw: -0.28, FRs: -0.2 }],
    [0.88, { y: -0.04, roll: -0.08, nz: -0.2, ny: 0.25, nx: 0.2, jaw: -0.2 }],
    [1, stand],
  ],
};
for (const side of [-1, 1]) {
  // Knocked sideways: the near legs cross-step under the body and catch it.
  deaths[side < 0 ? 'stagger-left' : 'stagger-right'] = [
    [0, stand],
    [0.3, { z: side * 0.14, roll: side * 0.17, y: -0.08, nz: 0.12, ny: -side * 0.3, nx: -side * 0.25, jaw: -0.25, FLs: side * 0.13, FRs: side * 0.13, FRy: 0.15, BLs: side * 0.11, BLy: 0.1, tz: -0.4 }],
    [0.55, { z: side * 0.17, roll: side * 0.08, y: -0.11, nz: -0.3, ny: side * 0.1, FLs: side * 0.14, FRs: -side * 0.06, BLs: side * 0.06, BRs: side * 0.12, FLy: 0.11 }],
    [0.8, { z: side * 0.07, roll: -side * 0.03, y: -0.03, nz: -0.05 }],
    [1, stand],
  ];
}

/** Rows whose standing pose from the shared animal layer stays; only the mouth is closed. */
const kept = /^(idle|infected-idle|infected-search|windup|civ-startle|civ-grabbed)$/;

function poseOf(name: string, t: number): Pose | undefined {
  if (gallops[name] && name !== 'zebra-stampede') return gallop(t, gallops[name]);
  // The game plays 0..0.5 of this row as the warning and loops the gallop over the third after it.
  if (name === 'zebra-stampede')
    // The row's frames do not fall on 0.5, so the last one before it is already the gallop: the loop must not blend into the warning.
    return t < 0.47 ? keyed(deaths.tell, clamp(t / 0.435)) : gallop(wrap((t - 0.5) * 3), gallops['zebra-stampede']);
  if (name === 'walk' || name === 'npc-walk' || name === 'npc-walk-relaxed') return walk(t, 0.25);
  if (name === 'shamble') return walk(t, 1);
  if (name === 'civ-flee') return gallop(t, gallops.run);
  if (name === 'crawl') return crawl(t);
  if (deaths[name]) return keyed(deaths[name], t);
  return undefined;
}

/** A foreleg thrown higher than this folds into a lump on the shoulder: eases the elbow down and folds the shin more, so the hoof keeps
 * its height. `lifted` 0..1 fades it in with the hoof. Turns `shin` and returns the new raise of the upper leg. */
function lowerElbow(shin: Vector3, elbow: Vector3, raise: number, rest: number, lifted: number): number {
  const upper = elbow.length(),
    lower = shin.length(),
    reached = Math.atan2(shin.y, shin.x);
  const eased = raise + (0.7 + 0.35 * Math.tanh((raise - 0.7) / 0.35) - raise) * lifted;
  const drop = clamp(elbow.y + shin.y - Math.sin(eased + rest) * upper, -lower, lower);
  // A shin that still reaches forward swings under before it folds back; set at once, the hoof jumps.
  const back = Math.atan2(drop, -Math.sqrt(lower * lower - drop * drop)),
    turned = lifted * smooth(clamp((raise - 0.7) / 0.35)),
    along = reached + (wrap((back - reached) / tau + 0.5) - 0.5) * tau * turned;
  shin.set(Math.cos(along) * lower, Math.sin(along) * lower, 0);
  return eased;
}

/** How low a hoof reaches under its ankle at a tilt: a tilted one is raised until its lowest edge has the asked clearance. */
function hoofFloor(geometry: BufferGeometry, index: (name: string) => number, at: (name: string) => Vector3): (leg: Leg, tilt: number) => number {
  const packed = geometry.getAttribute('_parts') ?? geometry.getAttribute('_part_index'),
    corners = geometry.getAttribute('position');
  const hooves = Object.fromEntries(
    legs.map(leg => {
      const joints = [index(legChains[leg][3]), index(legChains[leg][4])],
        ankle = at(legChains[leg][3]);
      const points: [number, number][] = [];
      for (let i = 0; i < corners.count; i++)
        if (joints.includes(packed.getX(i)) && corners.getY(i) < ankle.y + 0.05) points.push([corners.getX(i) - ankle.x, corners.getY(i) - ankle.y]);
      return [leg, points];
    }),
  ) as Record<Leg, [number, number][]>;
  return (leg: Leg, tilt: number) => {
    let low = 0;
    for (const [px, py] of hooves[leg]) low = Math.min(low, Math.sin(tilt) * px + Math.cos(tilt) * py);
    return low;
  };
}

const angle = (v: Vector3) => Math.atan2(v.y, v.x);
/** The angles that upper leg `u` and shin `l` turn by to take the hoof to `reach` from the hip, or the pose's own folded ones by `k`. */
function foldLeg(reach: Vector3, u: Vector3, l: Vector3, k: number, v: (f: Field) => number, leg: Leg, fore: boolean): { a: number; b: number } {
  const l1 = u.length(),
    l2 = l.length();
  const d = clamp(reach.length(), Math.abs(l1 - l2) + 0.12, l1 + l2 - 0.002);
  const bend = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const a0 = angle(reach) + bend;
  const end = reach.setLength(d),
    elbow = new Vector3(Math.cos(a0) * l1, Math.sin(a0) * l1, 0);
  let raise = a0 - angle(u);
  const shin = end.sub(elbow);
  if (v('low') && fore && raise > 0.7) raise = lowerElbow(shin, elbow, raise, angle(u), clamp(v(`${leg}y`) / v('low')) ** 2);
  const a = raise * (1 - k) + v(`${leg}a`) * k;
  const b = (angle(shin) - angle(l)) * (1 - k) + (v(`${leg}a`) + v(`${leg}b`)) * k;
  return { a, b };
}

/** Closes the infected one's jaw in a row from the shared animal layer; the roar (`roar` 0..1) opens the mouth wide, not out of its hinge. */
function closeMouth(matrices: Float32Array, jaw: number, roar: number): void {
  const close = new Matrix4().makeRotationZ(zebraJawRest + 0.2 * Math.sin(Math.PI * roar));
  new Matrix4().fromArray(matrices, jaw).multiply(close).toArray(matrices, jaw);
}

export function zebraPerformance<T extends CrowdClip>(clip: T, matrices: Float32Array, geometry: BufferGeometry, healthy = false): T {
  const { parts, binds } = clip,
    // The infected one's jaw hangs open at rest.
    jawRest = healthy ? 0 : zebraJawRest;
  if (!binds) return { ...clip, matrices };
  const width = parts.length * 16,
    index = (name: string) => parts.indexOf(name);
  const rest = parts.map((_, i) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(binds as ArrayLike<number> as number[], i * 16).invert()));
  const at = (name: string) => rest[index(name)];
  const lowest = hoofFloor(geometry, index, at);
  const skin = new Float32Array(width),
    frame = new Matrix4(),
    body = new Matrix4(),
    inverse = new Matrix4(),
    matrix = new Matrix4(),
    euler = new Euler(),
    one = new Vector3(1, 1, 1),
    z = new Vector3(0, 0, 1),
    x = new Vector3(1, 0, 0);
  const pivot = new Vector3(-0.1, at('torso').y, 0);
  const turn = (rz: number, ry = 0, rx = 0) => new Quaternion().setFromEuler(euler.set(rx, ry, rz, 'YZX'));
  const write = (row: number, name: string, position: Vector3, rotation: Quaternion) => {
    const i = index(name);
    if (i >= 0) matrix.compose(position, rotation, one).premultiply(body).toArray(matrices, row + i * 16);
  };
  const pose = (row: number, p: Pose) => {
    const v = (f: Field) => p[f] ?? 0;
    body
      .makeTranslation(pivot.x, pivot.y, 0)
      .multiply(frame.makeRotationX(v('fall')))
      .multiply(frame.makeTranslation(v('x'), v('y'), v('z')))
      .multiply(frame.makeRotationFromEuler(euler.set(v('roll'), v('yaw'), v('pitch'), 'YZX')))
      .multiply(frame.makeTranslation(-pivot.x, -pivot.y, 0));
    // Hoof targets are on the road; a falling body carries them with it.
    inverse.copy(body).invert();
    const level = turn(0);
    for (const name of ['root', 'hip', 'torso', 'body']) if (index(name) >= 0) write(row, name, at(name), level);
    for (const leg of legs) {
      const [joint, upper, lower, ankle, paw] = legChains[leg];
      const hip = at(upper),
        knee = at(lower),
        hoof = at(ankle);
      const u = knee.clone().sub(hip).setZ(0),
        l = hoof.clone().sub(knee).setZ(0);
      const splay = v(`${leg}s`);
      const tilt = v(`${leg}t`);
      const target = new Vector3(hoof.x + v(`${leg}x`), hoof.y + v(`${leg}y`) + lowest(leg, 0) - lowest(leg, tilt), hoof.z).applyMatrix4(
        inverse,
      );
      const reach = target.sub(hip);
      const k = clamp(v(`${leg}k`)),
        stands = (1 - k) * (1 - clamp(v('seat'))),
        sideways = swingAside(reach, hoof.z - hip.z, stands);
      const { a, b } = foldLeg(reach, u, l, k, v, leg, hip.x > 0);
      // Splay swings the whole leg out from its root about the forward axis.
      const roll = new Quaternion().setFromAxisAngle(x, -splay - sideways);
      const qa = roll.clone().multiply(new Quaternion().setFromAxisAngle(z, a)),
        qb = roll.clone().multiply(new Quaternion().setFromAxisAngle(z, b));
      const kneeAt = knee.clone().sub(hip).applyQuaternion(qa).add(hip);
      const hoofAt = hoof.clone().sub(knee).applyQuaternion(qb).add(kneeAt);
      // Planted and stepping hooves stay level with the road; folded ones follow the shin.
      const toe = tilt - v('pitch') * (1 - k) + k * b * 0.8;
      const qt = new Quaternion().setFromAxisAngle(x, -splay - stands * v('roll')).multiply(new Quaternion().setFromAxisAngle(z, toe));
      write(row, joint, hip, qa);
      write(row, upper, hip, qa);
      write(row, lower, kneeAt, qb);
      write(row, ankle, hoofAt, qt);
      write(row, paw, hoofAt, qt);
    }
    const neck = turn(v('nz'), v('ny'), v('nx'));
    const headAt = at('head').clone().sub(at('neck')).applyQuaternion(neck).add(at('neck'));
    const head = neck.clone().multiply(turn(v('hz'), v('hy')));
    write(row, 'neck', at('neck'), neck);
    write(row, 'head', headAt, head);
    write(
      row,
      'jaw',
      at('jaw').clone().sub(at('head')).applyQuaternion(head).add(headAt),
      head.clone().multiply(turn(jawRest + v('jaw') * (healthy ? 0.4 : 1))),
    );
    write(row, 'tail', at('tail'), turn(v('tz'), 0, v('ty')));
    const seat = clamp(v('seat'));
    if (seat || v('air')) {
      premultiplyRow(matrices, skin, binds, row, parts.length, 0);
      const lift = v('air') - (seat ? supportHeight(geometry, skin, true) * seat : 0);
      for (let j = 13; j < width; j += 16) matrices[row + j] += lift;
    }
  };
  const jaw = index('jaw');
  for (let f = 0; f < clip.frames; f++) {
    const name = infectedClips[Math.floor(f / framesPerClip)];
    if (!name) continue;
    const row = f * width;
    if (kept.test(name)) {
      if (healthy) continue;
      if (jaw >= 0) closeMouth(matrices, row + jaw * 16, name === 'windup' ? (f % framesPerClip) / (framesPerClip - 1) : 0);
      continue;
    }
    const t = (f % framesPerClip) / (framesPerClip - 1),
      p = healthy && name === 'walk' ? walk(t, 0) : poseOf(name, t);
    if (p) pose(row, p);
  }
  return { ...clip, matrices };
}
