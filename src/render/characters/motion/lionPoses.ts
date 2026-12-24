import { BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { type CrowdClip } from '../../assets/crowd';
import { infectedSpecialRecoveryTicks, infectedTraits } from '../../../data/infected';
import type { EntitySnapshot } from '../../../sim/world/types';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { ease, tau } from './pose';
import { clamp, each, folded, front, hind, keyed, left, legs, poseQuadruped, right, wrap, type Keys, type Leg, type Pose } from './quadruped';

/**
 * The infected lion's authored rows (+x forward, +y up, +z right; positive pitch = nose up / foot forward): a low
 * four-beat prowl, a gallop with a working back, paw strikes, falls with folding legs. Its signature moves and the
 * pin play whole on rows no other lion motion uses, so nothing pops between their stages. Presentation only; the
 * row timings are the game's.
 */

const prowl = 0.8,
  bound = 2.4;
/** The cats these rows drive. */
export const lionRows = new Set(['inf.lion', 'inf.lioness', 'amb.lion', 'amb.lioness']);
/** Cycles per second: one stride length per gait, so a planted paw stays put at every speed. */
/** None while they stand: a rate of zero divided the gait phase away, and a lion that had stood still vanished. */
export const lionCadence = (speed: number): number | undefined => (speed > 0.01 ? speed / (speed < 2.6 ? prowl : bound) : undefined);

type Row = (typeof infectedClips)[number];
const moveRows = {
  'lion.pounce': 'dog-lunge-bite',
  'lion.flank': 'dog-gallop',
  'lion.swipe': 'zebra-rear-kick',
  'lion.roar': 'civ-startle',
} as const satisfies Record<string, Row>;
const pinRow: Row = 'civ-grabbed';

/** Row and phase of a signature move or the pin; telegraph, strike and recovery run through one row. */
export function lionMove(e: EntitySnapshot, tick: number): { clip: Row; phase: number } | undefined {
  const b = e.infected;
  if (!infectedTraits(e.archetype)?.view?.ownRows || !b || b.state === 'dead' || e.health.current <= 0) return undefined;
  if (b.grabUntil > tick) return { clip: pinRow, phase: (tick / 96) % 1 };
  const a = b.specialAttack,
    clip = a && moveRows[a.move as keyof typeof moveRows];
  if (!a || !clip) return undefined;
  const wind = clamp((tick - a.startTick) / Math.max(1, a.activeTick - a.startTick));
  if (a.stage === 'telegraph') return { clip, phase: 0.36 * wind };
  if (clip === moveRows['lion.swipe'] || clip === moveRows['lion.roar']) {
    // The rake is over in a tenth of a second; it gets the most frames of the row.
    const since = Math.max(0, tick - a.activeTick);
    return { clip, phase: 0.36 + 0.34 * clamp(since / 13) + 0.3 * clamp((since - 13) / (infectedSpecialRecoveryTicks - 12)) };
  }
  if (a.stage === 'active') {
    const to = a.destination,
      far = to ? Math.max(0.5, Math.hypot(to.x - a.area.x, to.z - a.area.z)) : 1;
    return { clip, phase: 0.36 + 0.34 * clamp(Math.hypot(e.transform.x - a.area.x, e.transform.z - a.area.z) / far) };
  }
  return { clip, phase: 0.7 + 0.3 * clamp(1 - (a.recoveryUntil - tick) / infectedSpecialRecoveryTicks) };
}

type Gait = {
  offsets: Record<Leg, number>;
  stride: number;
  duty: number;
  lift: number;
  low: number;
  bob: number;
  sway: number;
  arch: number;
  rock: number;
  head: number;
  jaw: number;
  limp?: Leg;
  /** How much the body gives over the bad leg (1 = a slight limp). */
  hitch?: number;
  /** How far the forepaws' sweep sits from their standing spot. */
  fore?: number;
  /** How closely a paw follows the ground as it lands and leaves (1 = the full running speed). */
  follow?: number;
  /** Carries a swinging forepaw low and out to the side, clear of the mane on the chest. */
  clear?: number;
};
const walkBeat = { BL: 0, FL: 0.25, BR: 0.5, FR: 0.75 },
  gallopBeat = { BL: 0, BR: 0.11, FR: 0.46, FL: 0.59 };
const walking = { offsets: walkBeat, stride: prowl, duty: 0.66, lift: 0.12, low: 0.045, bob: 0.012, sway: 0.03, arch: 0.02, rock: 0.012, head: -0.1, jaw: -0.2 };
const galloping = { offsets: gallopBeat, stride: bound, duty: 0.25, lift: 0.17, low: 0.1, bob: 0.045, sway: 0.02, arch: 0.17, rock: 0.09, head: -0.1, jaw: -0.24 };
const bounding = { ...galloping, low: 0.055, lift: 0.12, clear: 0.16 };
/** Spent: a flat canter with the paws long on the ground and the head hanging. */
const failing = { offsets: { BL: 0, BR: 0.2, FR: 0.32, FL: 0.58 }, duty: 0.32, lift: 0.09, bob: 0.018, arch: 0.07, rock: 0.045, sway: 0.07, head: -0.36, jaw: -0.2, limp: 'BR', hitch: 1.6 } as const;
/** Throws itself off both hind legs and falls onto the bad foreleg. */
const lurching = { offsets: { BL: 0.03, BR: 0, FR: 0.42, FL: 0.6 }, bob: 0.065, arch: 0.18, rock: 0.13, sway: 0.1, head: -0.04, jaw: -0.42, limp: 'FL', hitch: 2.4 } as const;
const gaits: Record<string, Gait> = {
  walk: walking,
  shamble: { ...walking, duty: 0.7, lift: 0.1, low: 0.075, bob: 0.02, sway: 0.06, head: -0.2, jaw: -0.3, limp: 'FR' },
  crawl: { ...walking, duty: 0.74, lift: 0.07, low: 0.2, bob: 0.012, sway: 0.085, head: -0.02, jaw: -0.34 },
  run: bounding,
  'infected-run': { ...bounding, low: 0.085, sway: 0.035, head: -0.16, jaw: -0.32 },
  'infected-frail': { ...bounding, ...failing, low: 0.1 },
  'infected-lurch': { ...bounding, ...lurching, low: 0.09 },
  'infected-sprint': { ...bounding, low: 0.095, lift: 0.16, arch: 0.21, rock: 0.1, head: -0.12, jaw: -0.42 },
};

function stride(t: number, g: Gait): Pose {
  const pose: Pose = {},
    travel = g.stride * g.duty,
    fast = g.stride > 2;
  for (const leg of legs) {
    const p = wrap(t - g.offsets[leg]),
      weak = leg === g.limp ? 0.6 : 1,
      fore = leg.startsWith('F'),
      heel = g.follow ? 0.2 : 0.35;
    // A forepaw lands well ahead of the shoulder's hang; the hind paws push far behind.
    const centre = fast ? (fore ? (g.fore ?? 0.02) : 0.05) : fore ? (g.fore ?? -0.05) : 0.02;
    if (p < g.duty) {
      pose[`${leg}x`] = centre + travel * (0.5 - p / g.duty);
      // The heel peels off at the end of the push.
      pose[`${leg}t`] = -heel * ease(0.72, 1, p / g.duty);
      continue;
    }
    const u = (p - g.duty) / (1 - g.duty),
      u2 = u * u,
      u3 = u2 * u,
      tangent = (-travel / g.duty) * (1 - g.duty) * (g.follow ?? (fast ? 0.12 : 0.3));
    pose[`${leg}x`] = centre + (2 * u3 - 3 * u2 + 1) * (-travel / 2) + (u3 - 2 * u2 + u) * tangent + (3 * u2 - 2 * u3) * (travel / 2) + (u3 - u2) * tangent;
    if (fore && g.clear) pose[`${leg}s`] = (leg === 'FL' ? -1 : 1) * g.clear * Math.sin(Math.PI * u) ** 2;
    pose[`${leg}y`] = g.lift * (fore && g.clear ? 0.75 : 1) * weak * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), g.follow ? 0.75 : 1.2);
    pose[`${leg}t`] = -heel * (1 - ease(0, 0.25, u)) - (g.follow ? Math.min(fore ? 0.9 : 0.6, 5 * g.lift) : fore ? 0.9 : 0.6) * weak * Math.sin(Math.PI * clamp(u / 0.8));
  }
  const wave = (k: number, lag: number) => Math.sin(tau * (k * t - lag));
  const bad = g.limp ? (g.hitch ?? 1) * Math.pow(Math.max(0, Math.cos(tau * (t - g.offsets[g.limp] - g.duty / 2))), 2) : 0,
    side = g.limp?.endsWith('L') ? -1 : 1;
  // At a gallop the push leaves the road sooner instead of pulling the body down out of its leap.
  pose.low = fast ? 0.2 : 1;
  pose.roll = g.sway * wave(1, 0.1) + bad * 0.05 * side;
  if (fast) {
    // Rounded with the hind paws under the chest as they land, hollow as they leave the ground.
    const reach = Math.cos(tau * (t - 0.4));
    pose.arch = g.arch * reach;
    pose.pitch = g.rock * Math.cos(tau * (t - 0.24)) - bad * 0.03;
    pose.y = -g.low + g.bob * Math.cos(tau * 2 * (t - 0.42)) - bad * 0.03;
    pose.np = g.head * 0.6 - 0.75 * (pose.arch + pose.pitch) + 0.04 * wave(1, 0.1) + (g.hitch ? 0.08 * bad : 0);
    pose.hp = g.head * 0.4;
    pose.wp = 0.5 + 0.25 * wave(1, 0.55);
    pose.wy = 0.16 * wave(1, 0.3);
  } else {
    // The shoulders roll over the planted paw while the head stays level and swings to it.
    pose.pitch = g.rock * wave(2, 0.1);
    pose.y = -g.low + g.bob * wave(2, 0.02) - bad * 0.03;
    pose.twist = 0.05 * wave(1, 0.05);
    pose.np = g.head * 0.6 + 0.03 * wave(2, 0.25) - bad * 0.08;
    pose.hp = g.head * 0.4;
    pose.ny = 0.09 * wave(1, 0.2);
    pose.wp = 0.1 + 0.06 * wave(2, 0.4);
    pose.wy = 0.3 * wave(1, 0.35);
  }
  pose.jaw = g.jaw - 0.06 * wave(2, 0.3);
  return pose;
}

function loiter(name: string, t: number): Pose | undefined {
  const wave = (k: number, lag: number) => Math.sin(tau * (k * t - lag));
  if (name === 'idle')
    return { z: 0.015 * wave(1, 0), y: -0.012 + 0.008 * wave(2, 0.2), np: 0.02 + 0.02 * wave(2, 0.3), ny: 0.12 * wave(1, 0.1), hy: 0.08 * wave(1, 0.18), jaw: -0.2 - 0.05 * wave(2, 0.1), wp: 0.08, wy: 0.4 * wave(2, 0.2) };
  if (name === 'infected-idle') {
    // Heaving breath, and one ugly jerk of the head.
    const jerk = Math.exp(-Math.pow((t - 0.62) / 0.05, 2)) - 0.5 * Math.exp(-Math.pow((t - 0.72) / 0.06, 2));
    return { z: 0.025 * wave(1, 0), roll: 0.018 * wave(1, 0), y: -0.02 + 0.012 * wave(3, 0.2), arch: 0.012 * wave(3, 0.1), np: 0.02 * wave(3, 0.3) + 0.05 * jerk, ny: 0.07 * wave(1, 0.2) - 0.12 * jerk, nr: 0.05 * wave(1, 0.1) + 0.08 * jerk, jaw: -0.3 - 0.06 * wave(3, 0.25) - 0.1 * jerk, wp: 0.05, wy: 0.3 * wave(1, 0.3) + 0.1 * wave(3, 0) };
  }
  if (name === 'infected-search')
    return { z: -0.03 * wave(1, 0.05), x: 0.03, y: -0.05, twist: 0.05 * wave(1, 0.02), np: -0.14 + 0.05 * wave(2, 0.15), ny: 0.3 * wave(1, 0), hy: 0.14 * wave(1, 0.06), hp: 0.03 * wave(4, 0), jaw: -0.18, wp: 0.12, wy: 0.35 * wave(2, 0.1) };
  return undefined;
}

const stand: Pose = { jaw: -0.2, y: -0.012 };
/** Lying on one flank (+1 the right), relaxed: the upper legs hang over the lower ones, the head lies on the mane. */
const flank = (side: number): Pose => ({
  fall: side * 1.42,
  yaw: side * -0.06,
  seat: 1,
  ...each(side > 0 ? left : right, { k: 1, s: side * 0.6 }),
  ...each(side > 0 ? right : left, { k: 1, s: side * -0.04 }),
  [side > 0 ? 'FLa' : 'FRa']: 0.35, [side > 0 ? 'FLb' : 'FRb']: -1.0, [side > 0 ? 'FRa' : 'FLa']: 0.7, [side > 0 ? 'FRb' : 'FLb']: -0.55,
  [side > 0 ? 'BLa' : 'BRa']: 0.5, [side > 0 ? 'BLb' : 'BRb']: -0.8, [side > 0 ? 'BRa' : 'BLa']: 0.1, [side > 0 ? 'BRb' : 'BLb']: -0.45,
  np: -0.12,
  ny: side * 0.08,
  jaw: -0.3,
  wp: -0.2,
  wy: side * 0.3,
});
/** Head thrown back, forelegs reaching, hind legs trailing. */
const stretched: Pose = { ...flank(1), FLa: 0.9, FLb: -0.35, FRa: 1.15, FRb: -0.2, BLa: -0.35, BLb: -0.25, BRa: -0.1, BRb: -0.5, np: 0.18, hp: 0.1, jaw: -0.5, arch: 0.08, wp: 0.3 };
/** Over on the back of the flank, every leg its own way. */
const sprawled: Pose = { ...flank(1), fall: 1.75, FLa: 1.0, FLb: -1.3, FRa: 0.2, FRb: -0.9, BLa: 0.9, BLb: -1.3, BRa: -0.25, BRb: -0.7, ...each(left, { k: 1, s: 0.6 }), np: 0.08, ny: -0.16, jaw: -0.45, wy: -0.4 };
/** Down on the belly like a resting lion: forelegs out in front, haunches folded. */
const couched: Pose = { seat: 1, ...folded(1.15, -0.3, 1.05, -1.5), ...each(left, { s: -0.12 }), ...each(right, { s: 0.12 }), ...each(front, { t: -0.6 }), ...each(hind, { t: 0.3 }), np: 0.02, jaw: -0.28 };
const slumped: Pose = { ...couched, FLa: 1.3, FLb: -0.4, FRa: 1.0, FRb: -0.1, fall: 0.12, np: -0.3, hp: -0.1, ny: 0.2, nr: 0.16, jaw: -0.35, wy: 0.3 };
/** Knocked down but alive: on one hip, forelegs already under the chest. */
const propped: Pose = { ...flank(1), fall: 1.0, FLa: 0.7, FLb: -0.6, FRa: 0.9, FRb: -0.7, np: 0.04, nr: -0.25, jaw: -0.4 };

/** Off the ground in a leap: `f` 0 taking off, 1 reaching for the landing. */
const leap = (air: number, pitch: number, arch: number, foreX: number, foreY: number, hindX: number, hindY: number): Pose => ({
  air, pitch, arch, np: -0.6 * pitch, jaw: -0.55, wp: 0.6,
  ...each(front, { x: foreX, y: foreY + air, t: 0.25 }),
  ...each(hind, { x: hindX, y: hindY + air, t: -0.9 }),
});
const coil: Pose = { y: -0.17, x: -0.12, pitch: -0.07, arch: -0.07, np: 0.02, hp: 0.06, jaw: -0.12, wp: 0.3 };

const rows: Record<string, Keys> = {
  // Weight back on the haunches, the left paw drawn up and out.
  windup: [
    [0, stand],
    [0.35, { x: -0.07, y: -0.07, pitch: 0.05, np: 0.06, jaw: -0.3, twist: -0.1, FLy: 0.1, FLx: -0.04, FLt: -0.5, FLs: -0.1, wp: 0.2 }],
    [0.8, { x: -0.12, y: -0.09, pitch: 0.13, np: 0.06, hp: 0.05, jaw: -0.48, twist: -0.2, ny: 0.1, roll: 0.06, FLy: 0.38, FLx: 0.1, FLt: -0.2, FLs: -0.5, wp: 0.3, wy: 0.2 }],
    [1, { x: -0.13, y: -0.1, pitch: 0.14, np: 0.07, hp: 0.05, jaw: -0.52, twist: -0.23, ny: 0.12, roll: 0.07, FLy: 0.42, FLx: 0.12, FLt: -0.15, FLs: -0.56, wp: 0.3, wy: 0.24 }],
  ],
  // The paw rakes across while the body falls in behind it with a bite.
  swing: [
    [0, { x: -0.13, y: -0.1, pitch: 0.14, np: 0.07, hp: 0.05, jaw: -0.52, twist: -0.23, ny: 0.12, roll: 0.07, FLy: 0.42, FLx: 0.12, FLt: -0.15, FLs: -0.56, wp: 0.3, wy: 0.24 }],
    [0.17, { x: 0.12, y: -0.07, pitch: 0.06, np: -0.05, jaw: -0.55, twist: 0, FLy: 0.3, FLx: 0.34, FLt: 0.1, FLs: -0.05, wp: 0.2 }],
    [0.34, { x: 0.16, y: -0.11, pitch: -0.05, np: -0.12, jaw: -0.35, twist: 0.2, ny: -0.1, roll: -0.05, FLy: 0.1, FLx: 0.26, FLt: -0.2, FLs: 0.42, wy: -0.25 }],
    [0.5, { x: 0.12, y: -0.12, pitch: -0.07, np: -0.1, jaw: -0.08, twist: 0.15, ny: -0.06, FLx: 0.18, FLs: 0.24, wy: -0.2 }],
    [0.75, { x: 0.05, y: -0.05, np: -0.03, jaw: -0.16, twist: 0.04, FLx: 0.07, FLy: 0.06, FLs: 0.08 }],
    [1, stand],
  ],
  hurt: [
    [0, stand],
    [0.3, { x: -0.09, y: -0.08, roll: 0.05, arch: -0.05, np: 0.03, ny: 0.12, nr: 0.12, jaw: -0.42, FRy: 0.1, FRx: -0.06, FRt: -0.4, wp: 0.3 }],
    [0.65, { x: -0.05, y: -0.05, np: -0.05, ny: -0.04, jaw: -0.3, wp: 0.1 }],
    [1, stand],
  ],
  // The forelegs give way under the run, then over onto the right flank with one bounce.
  die: [
    [0, { ...stand, seat: 0 }],
    [0.14, { seat: 0.5, pitch: 0.05, np: 0.12, jaw: -0.5, ...each(front, { k: 0.3, a: 0.4, b: -0.8 }) }],
    [0.34, { seat: 1, pitch: -0.22, fall: 0.15, ...folded(0.7, -1.7, 0.05, -0.2), np: 0.1, jaw: -0.45 }],
    [0.52, { seat: 1, pitch: -0.1, fall: 0.6, ...folded(0.6, -1.5, 0.5, -1.0), np: 0, jaw: -0.35 }],
    [0.7, { ...flank(1), fall: 1.35, np: 0.12, jaw: -0.45 }],
    [0.8, { ...flank(1), fall: 1.3, air: 0.025, np: -0.02 }],
    [0.9, { ...flank(1), np: -0.16, jaw: -0.26 }],
    [1, flank(1)],
  ],
  // Rears from the blow, sits, and topples over to the left.
  'death-back': [
    [0, { ...stand, seat: 0 }],
    [0.18, { seat: 0.6, x: -0.12, pitch: 0.3, np: 0.1, hp: 0.06, jaw: -0.55, ...each(front, { k: 0.8, a: 0.9, b: -1.1 }), ...each(hind, { k: 0.6, a: 0.5, b: -0.8 }) }],
    [0.38, { seat: 1, x: -0.2, pitch: 0.42, fall: -0.2, ...folded(0.8, -1.2, 0.9, -1.6), np: 0.05, jaw: -0.45 }],
    [0.58, { seat: 1, x: -0.2, pitch: 0.2, fall: -0.9, ...folded(0.75, -1.0, 0.7, -1.3), np: 0.1 }],
    [0.74, { ...flank(-1), x: -0.2, fall: -1.4, np: 0.14, jaw: -0.5 }],
    [0.84, { ...flank(-1), x: -0.2, fall: -1.34, air: 0.02, np: -0.04 }],
    [1, { ...flank(-1), x: -0.2, np: -0.16, ny: -0.12, BRa: 0.75, BRb: -1.4 }],
  ],
  // Thrown sideways with the legs out; it stretches and lies still.
  'death-side': [
    [0, { ...stand, seat: 0 }],
    [0.16, { seat: 0.4, z: 0.1, roll: 0.16, ...each(left, { y: 0.07 }), ny: -0.12, nr: 0.1, jaw: -0.5 }],
    [0.38, { seat: 1, z: 0.14, fall: 0.7, ...folded(0.5, -0.7, 0.1, -0.5), ny: -0.12, jaw: -0.5 }],
    [0.6, { ...stretched, fall: 1.38, np: 0.05 }],
    [0.72, { ...stretched, fall: 1.3, air: 0.03, FLa: 1.05, BLa: -0.15 }],
    [0.86, { ...stretched, np: 0.24 }],
    [1, stretched],
  ],
  // Drops in its tracks onto the belly; the head sinks last.
  'death-crumple': [
    [0, { ...stand, seat: 0 }],
    [0.18, { seat: 0.6, np: 0.1, jaw: -0.45, ...each(legs, { k: 0.4, a: 0.4, b: -0.8 }) }],
    [0.42, { ...couched, ...folded(0.95, -0.9, 0.85, -1.6), pitch: -0.05, np: 0.1, jaw: -0.42 }],
    [0.58, { ...couched, np: 0.05, air: 0.015 }],
    [0.78, { ...slumped, np: -0.36, hp: -0.12 }],
    [0.88, { ...slumped, np: -0.26 }],
    [1, slumped],
  ],
  knockdown: [
    [0, { ...stand, seat: 0 }],
    [0.2, { seat: 0.8, pitch: 0.12, x: -0.08, roll: 0.1, ...folded(0.7, -1.2, 0.3, -0.6), np: 0.1, jaw: -0.5 }],
    [0.45, { seat: 1, fall: 0.6, x: -0.14, ...folded(0.8, -1.3, 0.6, -1.1), np: 0.05, jaw: -0.5 }],
    [0.66, { ...propped, fall: 1.25, x: -0.18, np: 0.1 }],
    [0.78, { ...propped, fall: 1.1, x: -0.18, air: 0.02, np: -0.06 }],
    [1, { ...propped, x: -0.18 }],
  ],
  // Rolls onto the belly, sets the forepaws, pushes the chest up, then the haunches, and shakes its mane.
  'get-up': [
    [0, { ...propped, x: -0.18 }],
    [0.14, { ...propped, x: -0.18, np: 0.12, jaw: -0.45, fall: 0.85 }],
    [0.32, { ...couched, x: -0.14, fall: 0.12, ...folded(0.75, -1.1, 1.05, -1.5), np: 0.04 }],
    [0.48, { seat: 1, x: -0.1, pitch: 0.3, ...folded(-0.1, 0.15, 1.05, -1.5), np: -0.12 }],
    [0.64, { seat: 0.6, x: -0.03, pitch: 0.12, y: -0.12, ...each(hind, { k: 0.5, a: 0.6, b: -1.1 }), np: -0.12 }],
    [0.75, { y: -0.07, np: -0.08, ny: -0.16, nr: -0.28, jaw: -0.3 }],
    [0.84, { y: -0.03, np: -0.04, ny: 0.14, nr: 0.28, jaw: -0.3 }],
    [0.92, { y: -0.02, nr: -0.12, ny: -0.05, jaw: -0.24 }],
    [1, stand],
  ],
  // Lifted off its paws and slammed down on its side.
  flung: [
    [0, { ...stand, seat: 0 }],
    [0.24, { seat: 1, air: 0.3, x: -0.1, pitch: 0.25, fall: 0.35, ...folded(0.9, -1.2, -0.3, -0.6), np: 0.12, jaw: -0.55 }],
    [0.48, { seat: 1, air: 0.42, x: -0.22, pitch: 0.12, fall: 0.95, ...folded(0.6, -0.9, 0.3, -1.1), np: 0.14, jaw: -0.55 }],
    [0.7, { ...sprawled, air: 0, x: -0.32, fall: 1.7, np: 0.15 }],
    [0.82, { ...sprawled, air: 0.06, x: -0.35, fall: 1.55, np: -0.05 }],
    [1, { ...sprawled, x: -0.36 }],
  ],
  'infection-stagger': [
    [0, stand],
    [0.2, { z: 0.09, roll: 0.13, y: -0.07, np: -0.08, ny: 0.2, nr: 0.15, jaw: -0.3, FRy: 0.12, FRs: 0.18, FRt: -0.4 }],
    [0.4, { z: -0.09, roll: -0.12, y: -0.1, np: 0.08, ny: -0.18, nr: -0.15, jaw: -0.5, FRs: 0.18, BLy: 0.12, BLs: -0.18 }],
    [0.6, { x: -0.06, y: -0.13, pitch: -0.08, arch: -0.09, np: -0.16, ny: 0.1, jaw: -0.35, BLs: -0.12, FLy: 0.14, FLx: 0.1, FLt: -0.5 }],
    [0.8, { x: 0.03, z: 0.05, roll: 0.07, y: -0.07, np: 0.05, ny: -0.12, nr: 0.1, jaw: -0.45, FLx: 0.1, FRy: 0.08 }],
    [1, stand],
  ],
  'infection-collapse': [
    [0, stand],
    [0.2, { seat: 0.3, z: 0.06, roll: 0.13, y: -0.08, np: 0.1, nr: 0.2, jaw: -0.5, FRs: 0.16 }],
    [0.42, { seat: 1, pitch: -0.2, ...folded(0.8, -1.9, 0.1, -0.2), np: 0.05, ny: -0.18, jaw: -0.4 }],
    [0.64, { ...couched, np: -0.05, ny: -0.1 }],
    [0.86, { ...slumped, np: -0.36 }],
    [1, slumped],
  ],
  'infection-rise': [
    [0, slumped],
    [0.15, { ...slumped, np: -0.12, ny: -0.25, nr: -0.2, jaw: -0.5 }],
    [0.3, { ...couched, ...folded(0.75, -1.1, 1.05, -1.5), np: 0.1, ny: 0.12, jaw: -0.35 }],
    [0.47, { seat: 1, pitch: 0.3, ...folded(-0.1, 0.15, 1.05, -1.5), np: -0.1, ny: -0.12, jaw: -0.4 }],
    [0.64, { seat: 0.6, pitch: 0.1, y: -0.12, ...each(hind, { k: 0.5, a: 0.6, b: -1.1 }), np: -0.2, ny: 0.15, jaw: -0.3 }],
    [0.8, { y: -0.06, roll: 0.08, np: 0.12, hp: 0.06, ny: -0.2, nr: 0.2, jaw: -0.58 }],
    [0.91, { y: -0.03, roll: -0.03, np: 0.04, ny: 0.1, jaw: -0.35 }],
    [1, stand],
  ],
  // Coils with a wriggle of the haunches, springs at full stretch, rounds the back to draw the hind legs in, lands on the forelegs and gathers.
  'dog-lunge-bite': [
    [0, stand],
    [0.12, { ...coil, y: -0.12 }],
    [0.2, { ...coil, roll: 0.05, z: 0.02 }],
    [0.26, { ...coil, roll: -0.05, z: -0.02 }],
    [0.31, { ...coil, roll: 0.04, x: -0.15 }],
    [0.36, { ...coil, x: -0.16, jaw: -0.35 }],
    [0.44, { ...leap(0.16, 0.3, 0.12, 0.3, 0.22, -0.32, -0.12), y: 0 }],
    [0.5, leap(0.28, 0.2, 0.22, 0.44, 0.18, -0.46, 0)],
    [0.565, { ...leap(0.24, 0.03, 0.05, 0.42, 0.08, -0.28, 0.2), jaw: -0.62 }],
    [0.63, { ...leap(0.15, -0.17, -0.18, 0.38, -0.02, 0.1, 0.2), ...each(hind, { x: 0.1, y: 0.35, t: -0.5 }) }],
    [0.7, { y: -0.15, x: 0.04, pitch: -0.2, arch: -0.17, np: 0.06, jaw: -0.35, ...each(front, { x: 0.2 }), ...each(hind, { x: 0.18, y: 0.1, t: -0.2 }) }],
    [0.78, { y: -0.19, x: 0.06, pitch: -0.04, arch: -0.1, np: -0.05, jaw: -0.1, ...each(front, { x: 0.14 }), ...each(hind, { x: 0.12 }) }],
    [0.9, { y: -0.09, x: 0.03, np: -0.08, nr: 0.12, jaw: -0.3, ...each(front, { x: 0.05, y: 0.02 }), ...each(hind, { x: 0.05 }) }],
    [1, stand],
  ],
  // Slinks low with the head turned to its prey, then one long flat bound to the side and a braking turn.
  'dog-gallop': [
    [0, stand],
    [0.14, { y: -0.13, x: -0.04, np: -0.05, ny: 0.3, hy: 0.12, twist: 0.12, jaw: -0.1, FRy: 0.08, FRx: 0.08, FRt: -0.5, wp: 0.2, wy: 0.3 }],
    [0.27, { y: -0.16, x: -0.06, np: -0.02, ny: 0.36, hy: 0.14, twist: 0.16, roll: 0.05, jaw: -0.16, FRx: 0.1, wp: 0.2, wy: 0.4 }],
    [0.36, { y: -0.17, x: -0.13, arch: -0.12, np: 0.02, ny: 0.24, twist: 0.1, roll: 0.08, jaw: -0.3, FRx: 0.1, wp: 0.3 }],
    [0.44, { ...leap(0.07, 0.14, 0.2, 0.36, 0.1, -0.36, -0.06), roll: 0.14, ny: 0.14, wy: -0.3 }],
    [0.52, { ...leap(0.12, -0.05, 0.05, 0.3, 0, -0.1, 0.1), roll: 0.1, ny: 0.1, wy: -0.4 }],
    [0.6, { ...leap(0.05, -0.1, -0.2, -0.16, 0.1, 0.22, 0.03), roll: 0.04, wy: 0 }],
    [0.7, { y: -0.13, roll: -0.12, yaw: 0.2, arch: 0.02, ny: 0.2, np: 0.02, jaw: -0.45, ...each(front, { x: 0.16 }), ...each(hind, { x: 0.05 }), BRs: 0.2, wy: 0.5 }],
    [0.84, { y: -0.1, roll: -0.05, yaw: 0.08, ny: 0.12, jaw: -0.5, np: 0.04, ...each(front, { x: 0.07 }), BRs: 0.08, wy: 0.2 }],
    [1, stand],
  ],
  // The left paw goes up and out, rakes down across the whole front and is set back.
  'zebra-rear-kick': [
    [0, stand],
    [0.14, { x: -0.07, y: -0.06, pitch: 0.06, twist: -0.12, np: 0.05, jaw: -0.3, FLy: 0.14, FLx: 0, FLs: -0.2, FLt: -0.5 }],
    [0.3, { x: -0.11, y: -0.08, pitch: 0.2, twist: -0.26, roll: 0.09, np: 0.02, ny: 0.16, jaw: -0.5, FLy: 0.52, FLx: 0.16, FLs: -0.6, FLt: 0, wp: 0.3, wy: 0.3 }],
    [0.36, { x: -0.11, y: -0.08, pitch: 0.21, twist: -0.28, roll: 0.09, np: 0.02, ny: 0.17, jaw: -0.55, FLy: 0.54, FLx: 0.16, FLs: -0.64, FLt: 0.05, wp: 0.3, wy: 0.3 }],
    [0.46, { x: 0.05, y: -0.06, pitch: 0.1, twist: -0.02, np: -0.04, ny: 0.04, jaw: -0.58, FLy: 0.36, FLx: 0.36, FLs: -0.1, FLt: 0.15 }],
    [0.58, { x: 0.12, y: -0.1, pitch: -0.02, twist: 0.26, roll: -0.08, np: -0.08, ny: -0.14, jaw: -0.45, FLy: 0.16, FLx: 0.28, FLs: 0.55, FLt: -0.1, wy: -0.35 }],
    [0.7, { x: 0.09, y: -0.12, pitch: -0.05, twist: 0.22, roll: -0.06, np: -0.06, ny: -0.12, jaw: -0.3, FLx: 0.16, FLs: 0.36, wy: -0.3 }],
    [0.86, { x: 0.03, y: -0.05, twist: 0.06, np: -0.02, jaw: -0.24, FLy: 0.08, FLx: 0.05, FLs: 0.12, FLt: -0.4 }],
    [1, stand],
  ],
  // Breathes in low, then throws the head up with the whole chest behind it and shakes.
  'civ-startle': [
    [0, stand],
    [0.18, { y: -0.13, x: -0.09, pitch: -0.05, arch: -0.13, np: -0.16, hp: -0.06, jaw: -0.06, wp: 0.1 }],
    [0.36, { y: -0.05, x: 0.05, pitch: 0.13, arch: 0.12, np: 0.08, hp: 0.08, jaw: -0.62, wp: 0.5 }],
    [0.45, { y: -0.07, x: 0.07, pitch: 0.12, arch: 0.13, np: 0.1, hp: 0.1, ny: 0.05, nr: 0.06, roll: 0.03, jaw: -0.7, wp: 0.5 }],
    [0.54, { y: -0.09, x: 0.05, pitch: 0.1, arch: 0.08, np: 0.11, hp: 0.11, ny: -0.05, nr: -0.06, roll: -0.03, jaw: -0.66, wp: 0.5 }],
    [0.63, { y: -0.07, x: 0.06, pitch: 0.11, arch: 0.1, np: 0.11, hp: 0.11, ny: 0.05, nr: 0.05, roll: 0.02, jaw: -0.7, wp: 0.5 }],
    [0.76, { y: -0.08, x: 0.02, pitch: 0.03, arch: -0.02, np: 0.06, hp: 0.06, ny: -0.03, nr: -0.03, jaw: -0.6, wp: 0.4 }],
    [1, stand],
  ],
};
/** Rearing over the courier: hind paws planted, one forepaw then the other pressing down, tearing with the jaws. */
function pin(t: number): Pose {
  const wave = (k: number, lag: number) => Math.sin(tau * (k * t - lag));
  const tear = Math.max(0, wave(2, 0.05));
  return {
    x: 0.08 + 0.03 * wave(2, 0), y: -0.05, pitch: 0.17 + 0.03 * wave(2, 0.1), arch: 0.05 * wave(2, 0), roll: 0.05 * wave(1, 0), twist: 0.08 * wave(1, 0.1),
    np: -0.3 + 0.16 * tear, hp: -0.06, ny: 0.14 * wave(1, 0.15), nr: 0.2 * wave(1, 0.2), jaw: -0.32 - 0.24 * wave(2, 0.3), wp: 0.4, wy: 0.35 * wave(2, 0.1),
    FLx: 0.3, FLy: 0.2 + 0.1 * Math.max(0, wave(1, 0)), FLs: 0.12, FLt: 0.1, FRx: 0.26, FRy: 0.2 + 0.1 * Math.max(0, -wave(1, 0)), FRs: -0.12, FRt: 0.1,
    ...each(hind, { x: 0.02 }), BLs: -0.1, BRs: 0.1,
  };
}
for (const side of [-1, 1]) {
  const near = side < 0 ? 'L' : 'R',
    off = side < 0 ? 'R' : 'L';
  // Knocked sideways: the near legs step out and catch it, the far ones follow.
  rows[side < 0 ? 'stagger-left' : 'stagger-right'] = [
    [0, stand],
    [0.28, { z: side * 0.12, roll: side * 0.13, y: -0.07, np: 0.02, ny: -side * 0.2, nr: side * 0.2, jaw: -0.5, [`F${near}y`]: 0.13, [`F${near}s`]: side * 0.2, [`F${near}t`]: -0.4, [`B${near}y`]: 0.08, [`B${near}s`]: side * 0.14 }],
    [0.52, { z: side * 0.15, roll: side * 0.06, y: -0.12, np: -0.08, ny: -side * 0.06, jaw: -0.35, [`F${near}s`]: side * 0.2, [`B${near}s`]: side * 0.14, [`F${off}y`]: 0.08 }],
    [0.78, { z: side * 0.05, y: -0.05, np: -0.04, ny: side * 0.05, nr: -side * 0.06, jaw: -0.28, [`F${near}y`]: 0.05, [`F${near}s`]: side * 0.07, [`B${near}s`]: side * 0.05 }],
    [1, stand],
  ];
}

function acted(name: string, t: number): Pose | undefined {
  if (gaits[name]) return stride(t, gaits[name]);
  if (name === pinRow) return pin(t);
  return rows[name] ? keyed(rows[name], t) : loiter(name, t);
}

/** His heavier head takes a blow slower than hers. */
const flinch: Keys = [
  [0, stand],
  [0.46, { x: -0.08, y: -0.07, roll: 0.045, arch: -0.045, np: 0.02, ny: 0.1, nr: 0.1, jaw: -0.36, FRy: 0.07, FRx: -0.05, FRt: -0.3, wp: 0.3 }],
  [1, stand],
];

/** `wp` above lifts the tail; its short root tears from the rump beyond a small angle. */
function poseOf(name: string, t: number): Pose | undefined {
  const pose = name === 'hurt' ? keyed(flinch, t) : acted(name, t);
  return pose && { ...pose, wp: -0.45 * (pose.wp ?? 0) };
}

const loping = { ...galloping, low: 0.045, lift: 0.1, bob: 0.035, rock: 0.07, fore: 0, follow: 0.55 };
/** Her own gaits: the forepaws sweep back under the chest and push off, high enough that the elbow never folds shut. */
const lionessGaits: Record<string, Gait> = {
  walk: { ...walking, follow: 0.7 },
  shamble: { ...walking, duty: 0.7, lift: 0.1, low: 0.085, bob: 0.024, sway: 0.1, rock: 0.024, head: -0.42, jaw: -0.36, limp: 'FR', hitch: 1.7, follow: 0.7 },
  crawl: { ...walking, follow: 0.8, duty: 0.76, lift: 0.06, low: 0.215, fore: 0.1, bob: 0.015, sway: 0.13, rock: 0.02, head: 0.06, jaw: -0.34, limp: 'BR' },
  // Her back rounds and stretches with every bound.
  run: { ...loping, arch: 0.24, rock: 0.085, bob: 0.042 },
  // Half a bound: the hind paws strike almost together, the head hangs.
  'infected-run': { ...loping, offsets: { BL: 0, BR: 0.05, FR: 0.5, FL: 0.57 }, low: 0.06, bob: 0.04, arch: 0.235, rock: 0.1, sway: 0.03, head: -0.26, jaw: -0.36 },
  'infected-frail': { ...loping, ...failing, low: 0.065 },
  'infected-lurch': { ...loping, ...lurching, low: 0.065, bob: 0.04, rock: 0.09 },
  'infected-sprint': { ...loping, low: 0.055, lift: 0.11, arch: 0.22, rock: 0.08, head: -0.12, jaw: -0.42 },
};
/** Down on the belly, the forepaws shot out ahead; and the chest pushed up from there. */
// The angles take no hold here (no `k`), but the way on to `slumped` starts from them instead of from straight legs.
const lying: Pose = { seat: 1, y: -0.37, ...each(front, { x: 0.6, a: 1.15, b: -0.3 }), ...each(hind, { x: 0.12, a: 1.05, b: -1.5 }), jaw: -0.3 };
/** Dead on her belly: she sags over one shoulder, a foreleg flung wide and the other bent under the cheek. */
const limp: Pose = { ...slumped, fall: 0.16, np: -0.3, hp: -0.1, ny: 0.28, nr: 0.35, FLs: -0.3, FLb: -0.4 };
const propping: Pose = { seat: 1, y: -0.24, pitch: 0.17, ...each(front, { x: 0.1 }), ...each(hind, { x: 0.12 }), np: -0.12, jaw: -0.3 };
/** Her falls take the whole row: the legs give, the body goes over, bounces once and settles. */
const lionessRows: Record<string, Keys> = {
  die: [
    [0, { ...stand, seat: 0 }],
    [0.16, { seat: 0.3, y: -0.1, pitch: -0.05, np: 0.12, jaw: -0.5 }],
    [0.34, { seat: 0.7, y: -0.24, pitch: -0.2, np: 0.14, fall: 0.06, jaw: -0.48 }],
    [0.52, { seat: 1, y: -0.34, pitch: -0.12, fall: 0.4, ...each(front, { x: 0.2 }), ...each(hind, { x: 0.1 }), np: 0.08, jaw: -0.4 }],
    [0.7, { ...flank(1), fall: 1.05, np: 0.12, jaw: -0.42 }],
    [0.82, { ...flank(1), fall: 1.44, np: 0.1, jaw: -0.5 }],
    [0.89, { ...flank(1), fall: 1.36, air: 0.012, np: -0.04 }],
    [1, flank(1)],
  ],
  'death-back': [
    [0, { ...stand, seat: 0 }],
    [0.2, { seat: 0.4, x: -0.1, y: -0.06, pitch: 0.22, np: 0.1, hp: 0.06, jaw: -0.55, ...each(front, { y: 0.16, t: -0.4 }) }],
    [0.42, { seat: 1, x: -0.16, pitch: 0.4, fall: -0.1, ...folded(0.8, -1.2, 0.9, -1.6), np: 0.05, jaw: -0.45 }],
    [0.62, { seat: 1, x: -0.18, pitch: 0.24, fall: -0.6, ...folded(0.75, -1.0, 0.75, -1.4), np: 0.1 }],
    [0.8, { ...flank(-1), x: -0.2, fall: -1.44, np: 0.14, jaw: -0.5 }],
    [0.88, { ...flank(-1), x: -0.2, fall: -1.36, air: 0.012, np: -0.04 }],
    [1, { ...flank(-1), x: -0.2, np: -0.16, ny: -0.12, BRa: 0.75, BRb: -1.4 }],
  ],
  'death-side': [
    [0, { ...stand, seat: 0 }],
    [0.18, { seat: 0.3, z: 0.08, roll: 0.16, y: -0.05, ...each(left, { y: 0.05 }), ny: -0.12, nr: 0.1, jaw: -0.5 }],
    [0.42, { seat: 1, z: 0.12, fall: 0.45, y: -0.24, ...each(front, { x: 0.18 }), ny: -0.12, jaw: -0.5 }],
    [0.68, { ...stretched, fall: 1.2, np: 0.05 }],
    [0.8, { ...stretched, fall: 1.46, FLa: 1.02, BLa: -0.2 }],
    [0.88, { ...stretched, fall: 1.36, air: 0.012, np: 0.24 }],
    [1, stretched],
  ],
  knockdown: [
    [0, { ...stand, seat: 0 }],
    [0.2, { seat: 0.4, pitch: 0.08, x: -0.05, y: -0.1, roll: 0.12, np: 0.1, jaw: -0.5 }],
    [0.45, { seat: 1, fall: 0.45, x: -0.08, y: -0.27, ...each(front, { x: 0.18 }), ...each(hind, { x: 0.08 }), np: 0.08, jaw: -0.5 }],
    [0.7, { ...propped, fall: 1.12, x: -0.1, np: 0.1 }],
    [0.82, { ...propped, fall: 1.04, x: -0.1, np: -0.04 }],
    [1, { ...propped, x: -0.1 }],
  ],
  'get-up': [
    [0, { ...propped, x: -0.1 }],
    [0.14, { ...propped, x: -0.1, np: 0.12, jaw: -0.45, fall: 0.85 }],
    [0.32, { ...lying, x: -0.09, fall: 0.1, np: 0.04 }],
    [0.48, { ...propping, x: -0.07 }],
    ...rows['get-up'].slice(4),
  ],
  // Drops in her tracks: the elbows fold, the chest lands on them, the head sinks last.
  'death-crumple': [
    [0, { ...stand, seat: 0 }],
    [0.2, { seat: 0.4, y: -0.12, np: 0.06, jaw: -0.45 }],
    [0.4, { seat: 1, y: -0.32, pitch: -0.04, ...each(front, { x: 0.18 }), ...each(hind, { x: 0.08 }), np: 0, jaw: -0.42 }],
    // The neck is slack as the chest lands: the head follows it down at once and rolls onto its cheek.
    [0.54, { ...lying, np: -0.2, hp: -0.06, nr: 0.08, ny: 0.06 }],
    [0.7, { ...limp, np: -0.46, hp: -0.16 }],
    [0.82, { ...limp, np: -0.36 }],
    [1, limp],
  ],
  'infection-rise': [
    [0, slumped],
    [0.15, { ...slumped, np: -0.12, ny: -0.25, nr: -0.2, jaw: -0.5 }],
    [0.32, { ...lying, np: 0.1, ny: 0.12, jaw: -0.35 }],
    [0.48, { ...propping, ny: -0.12, jaw: -0.4 }],
    ...rows['infection-rise'].slice(4),
  ],
  flung: [
    [0, { ...stand, seat: 0 }],
    [0.2, { seat: 1, air: 0.2, x: -0.08, pitch: 0.22, fall: 0.25, ...folded(0.8, -1.1, -0.2, -0.6), np: 0.12, jaw: -0.55 }],
    [0.4, { seat: 1, air: 0.3, x: -0.18, pitch: 0.12, fall: 0.75, ...folded(0.6, -0.9, 0.3, -1.1), np: 0.14, jaw: -0.55 }],
    [0.58, { ...sprawled, air: 0.19, x: -0.26, fall: 1.25, np: 0.15 }],
    [0.76, { ...sprawled, air: 0, x: -0.33, fall: 1.7, np: 0.12 }],
    [0.86, { ...sprawled, air: 0.035, x: -0.35, fall: 1.62, np: -0.03 }],
    [1, { ...sprawled, x: -0.36 }],
  ],
  // The forelegs buckle over planted paws, the chest goes down on them, then the haunches.
  'infection-collapse': [
    [0, stand],
    [0.2, { seat: 0.3, z: 0.05, roll: 0.13, y: -0.09, np: 0.1, nr: 0.2, jaw: -0.5 }],
    [0.42, { seat: 0.6, y: -0.24, pitch: -0.18, np: 0.08, ny: -0.18, jaw: -0.4, ...each(front, { x: 0.1 }) }],
    [0.66, { ...lying, np: -0.05, ny: -0.1 }],
    [0.86, { ...slumped, np: -0.36 }],
    [1, slumped],
  ],
};
/** She stands on upright legs, higher than the rig's crouched rest. */
const upright: Pose = { y: 0.035, ...each(front, { x: -0.16 }), FRx: -0.21, ...each(hind, { x: 0.07 }) };

/** Lying, her slim trunk hung on the big paws under it: the legs she lies on fold up out of the way, and she comes down on the road. */
function settle(name: string, pose: Pose): void {
  const fall = pose.fall ?? 0,
    add = (field: keyof Pose, by: number) => (pose[field] = (pose[field] ?? 0) + by);
  if (/crumple|infection-(collapse|rise)/.test(name)) {
    const down = Math.min(1, fall / 0.12);
    for (const side of ['BL', 'BR'] as const) {
      add(`${side}a`, 0.25 * down);
      add(`${side}b`, -0.4 * down);
    }
    add('FRa', 0.12 * down);
    add('FRs', 0.2 * down);
  } else if (Math.abs(fall) > 0.5) {
    const lower = fall > 0 ? 'R' : 'L';
    for (const leg of [`F${lower}s`, `B${lower}s`] as (keyof Pose)[]) add(leg, -0.3 * Math.sign(fall) * Math.min(1, (Math.abs(fall) - 0.5) / 0.5));
  }
}

/** Folds a leg further while the body rolls over it, so its paw is not raked across the road. */
function tuck(pose: Pose, leg: Leg, by: number): void {
  pose[`${leg}a`] = (pose[`${leg}a`] ?? 0) + 0.5 * by;
  pose[`${leg}b`] = (pose[`${leg}b`] ?? 0) - by;
}
/** 0 at `from` and `to`, 1 halfway. */
const swell = (from: number, to: number, t: number) => ease(from, (from + to) / 2, t) * (1 - ease((from + to) / 2, to, t));

/** Infected, he drops on his belly as the lioness does. Flung on his side the wide mane bears him, and the haunches sink to the road behind it. */
function lionPose(name: string, t: number): Pose | undefined {
  const pose = poseOf(name, t);
  if (!pose) return pose;
  if (/crumple|infection-(collapse|rise)/.test(name)) settle(name, pose);
  if (name === 'flung') pose.yaw = (pose.yaw ?? 0) + 0.14 * ease(0.6, 1.4, pose.fall ?? 0);
  return pose;
}

/** The sculpted lioness stands with her mouth already open and turns her head aside while she waits. */
function lionessPose(name: string, t: number): Pose | undefined {
  const own = lionessGaits[name] ? stride(t, lionessGaits[name]) : lionessRows[name] ? keyed(lionessRows[name], t) : acted(name, t);
  if (!own) return own;
  const waiting = name === 'idle' || name === 'infected-idle';
  const pose: Pose = { ...own, wp: -0.45 * (own.wp ?? 0) };
  for (const [field, by] of Object.entries(upright) as [keyof Pose, number][]) pose[field] = (pose[field] ?? 0) + by;
  pose.jaw = Math.min(0.06, (pose.jaw ?? 0) + 0.1);
  settle(name, pose);
  if (name === 'get-up') tuck(pose, 'BR', swell(0.05, 0.5, t));
  if (name === 'death-back') for (const leg of left) tuck(pose, leg, 0.6 * swell(0.2, 0.8, t));
  if (!waiting) return pose;
  // Waiting, she leans from one side to the other, resettles the freed forepaw, breathes and looks about.
  const slow = Math.sin(tau * t),
    breath = Math.sin(tau * (2 * t + 0.2));
  const step = (at: number) => Math.pow(Math.max(0, Math.cos(tau * (t - at))), 12);
  const add = (field: keyof Pose, by: number) => (pose[field] = (pose[field] ?? 0) + by);
  add('jaw', -0.24 + 0.05 * breath);
  add('hp', 0.14);
  add('ny', 0.16 + 0.16 * slow);
  add('z', 0.042 * slow);
  add('roll', 0.035 * slow);
  add('y', 0.009 * breath - 0.012 * Math.abs(slow));
  add('np', 0.045 * breath);
  add('FLy', 0.055 * step(0.25));
  add('FLt', -0.35 * step(0.25));
  add('BRy', 0.035 * step(0.75));
  add('BRt', -0.3 * step(0.75));
  return pose;
}

/** A healthy cat stands as the shared animal layer has it. It runs and falls like the infected one, with its mouth nearly closed. */
function calm(name: string, pose?: Pose): Pose | undefined {
  if (!pose || /idle|search/.test(name)) return undefined;
  return { ...pose, jaw: 0.2 * (pose.jaw ?? 0) };
}

/** The healthy lioness's own gaits: the forepaws work under the chest, within reach, so the body travels level. */
const tameGaits: Record<string, Gait> = {
  walk: { ...walking, duty: 0.64, low: 0.05, bob: 0.008, lift: 0.1, follow: 0.7 },
  run: { ...loping, low: 0.06 },
};
const tameStance: Pose = { FLx: -0.12, FRx: -0.18, BLx: 0.05, BRx: 0.05 };
/** Legs tucked under her as she goes over, so they never lever the body back up. */
const tucked: Pose = { FLa: 1.1, FLb: -0.5, FRa: 1.25, FRb: -0.3, BLa: 1.05, BLb: -1.5, BRa: 1.1, BRb: -1.6 };
/** The legs she lies on stay out in front instead of being dragged back under her. */
const rested: Pose = { FRa: 1.1, FRb: -0.4, BRa: 0.6, BRb: -1.1 };
/** Down on her belly with the shins flat under the thighs, so neither knee gapes. */
const tuckedHind = { ...each(hind, { a: 1.1, b: -1.85, t: 0.6 }) };
/** Up on all four paws as they stood when she pushed herself up. */
const risen: Pose = { ...each(front, { x: 0.1 }), ...each(hind, { x: 0.12 }) };
const tameRows: Record<string, Keys> = {
  ...lionessRows,
  ...Object.fromEntries(
    ['death-crumple', 'infection-collapse'].map(row => [
      row,
      // The forepaws are thrown out ahead, clear of the road.
      lionessRows[row].map(([t, pose]) => [t, pose.BLk ? { ...pose, ...tuckedHind } : t > 0.4 && t < 0.5 ? { ...pose, FLy: 0.06, FRy: 0.06, BLx: 0, BRx: 0 } : pose] as const),
    ]),
  ),
  // The forepaws step back under the chest one after the other before they push it up.
  'infection-rise': [
    [0, { ...slumped, ...tuckedHind }],
    [0.15, { ...slumped, ...tuckedHind, np: -0.12, ny: -0.25, nr: -0.2, jaw: -0.5 }],
    [0.28, { ...lying, np: 0.1, ny: 0.12, jaw: -0.35, FRx: 0.5, FRy: 0.08, BLy: 0.07, BRk: 1, BRa: 1.1, BRb: -1.85, BRt: 0.6 }],
    [0.35, { ...lying, y: -0.33, pitch: 0.05, np: 0.04, ny: 0.06, jaw: -0.36, FRx: 0.1, FLx: 0.5, FLy: 0.08, BRy: 0.07 }],
    [0.42, { ...propping, y: -0.29, pitch: 0.1, ny: -0.04, jaw: -0.38, FLx: 0.15, FLy: 0.06 }],
    [0.48, { ...propping, ny: -0.12, jaw: -0.4 }],
    // The haunches come up over planted paws, which then step under her one after the other.
    [0.62, { ...risen, seat: 0.6, pitch: 0.1, y: -0.14, np: -0.2, ny: 0.15, jaw: -0.3 }],
    [0.7, { ...risen, seat: 0.2, pitch: 0.04, y: -0.09, BLx: 0.06, BLy: 0.07, jaw: -0.4 }],
    [0.78, { ...risen, y: -0.06, roll: 0.05, BLx: 0, FRx: 0.05, FRy: 0.07, np: 0.12, hp: 0.06, ny: -0.2, nr: 0.2, jaw: -0.58 }],
    [0.86, { y: -0.045, roll: 0.01, BRx: 0.06, BRy: 0.07, FLx: 0.1, np: 0.07, ny: -0.03, jaw: -0.45 }],
    [0.93, { y: -0.03, roll: -0.03, FLx: 0.05, FLy: 0.07, np: 0.04, ny: 0.1, jaw: -0.35 }],
    [1, stand],
  ],
  // Rolls over the near legs, which fold up clear of the road instead of being raked across it.
  'death-back': lionessRows['death-back'].map(([t, pose]) => [t, t > 0.3 ? { ...pose, ...(t < 0.7 ? { BLa: 1.2, BLb: -2.3 } : {}), FLa: 1.1, FLb: -0.4 } : pose] as const),
  // Sinks on planted paws, leans over the folded right legs, and settles without a bounce.
  die: [
    [0, { ...stand, seat: 0, ...tucked }],
    [0.2, { ...tucked, seat: 0.3, y: -0.1, pitch: -0.04, np: 0.08, jaw: -0.5 }],
    [0.42, { ...tucked, seat: 1, y: -0.27, pitch: -0.08, fall: 0.12, ...each(front, { x: 0.05 }), np: 0.08, jaw: -0.45 }],
    [0.62, { ...flank(1), ...tucked, fall: 0.6, np: 0.1, jaw: -0.4 }],
    [0.8, { ...flank(1), fall: 1.2, ...rested, np: 0.06, jaw: -0.4 }],
    [0.92, { ...flank(1), ...rested, fall: 1.44, np: -0.06 }],
    [1, { ...flank(1), ...rested }],
  ],
  'death-side': [
    [0, { ...stand, seat: 0, ...tucked }],
    [0.18, { ...tucked, seat: 0.3, z: 0.08, roll: 0.14, y: -0.07, ny: -0.12, nr: 0.1, jaw: -0.5 }],
    [0.4, { ...tucked, seat: 1, z: 0.1, y: -0.26, fall: 0.2, ...each(front, { x: 0.05 }), ny: -0.12, jaw: -0.5 }],
    [0.6, { ...stretched, ...tucked, z: 0.1, fall: 0.7, np: 0.05 }],
    [0.8, { ...stretched, fall: 1.25, BRa: 0.4, BRb: -0.9, FLa: 1.02, BLa: 0.1, np: 0.16 }],
    [0.92, { ...stretched, fall: 1.44, BRa: 0.3, BRb: -0.8, np: 0.2 }],
    [1, { ...stretched, BRa: 0.3, BRb: -0.8 }],
  ],
};
function tamePose(name: string, t: number): Pose | undefined {
  const own = tameGaits[name] ? stride(t, tameGaits[name]) : tameRows[name] ? keyed(tameRows[name], t) : acted(name, t);
  if (!own) return own;
  const pose: Pose = { ...own, wp: -0.45 * (own.wp ?? 0) };
  // At a run the hind toes swing forward clear of the road.
  if (name === 'run')
    for (const leg of hind) {
      const up = ease(0, 0.06, pose[`${leg}y`] ?? 0);
      pose[`${leg}t`] = (pose[`${leg}t`] ?? 0) * (1 - 0.5 * up);
    }
  if (tameGaits[name]) for (const [field, by] of Object.entries(tameStance) as [keyof Pose, number][]) pose[field] = (pose[field] ?? 0) + by;
  return pose;
}

/** Her closed lids wait inside the skull on the jaw joint, which moves nothing else (skin.amb.lioness/sculpt.py): one slow blink per idle. */
const lidDepth = 0.08,
  blinks = [9, 10];
/** Rows that end with her down: her eyes fall shut and the tail comes to lie on the road. The way back up starts like that. */
const downed: Partial<Record<Row, (t: number) => number>> = {
  ...Object.fromEntries((['die', 'death-back', 'death-side', 'death-crumple', 'flung', 'infection-collapse'] as const).map(row => [row, (t: number) => ease(0.5, 0.92, t)])),
  'infection-rise': t => 1 - ease(0.04, 0.35, t),
  knockdown: () => 0,
  'get-up': () => 0,
};
/** Her body without the tail, which must not hold her up when she lies down. */
function untailed(geometry: BufferGeometry, tail: number): BufferGeometry {
  const packed = geometry.attributes._parts,
    owner = packed ?? geometry.attributes._part_index,
    mark = (packed ?? geometry.attributes._vein)?.clone();
  if (!mark) return geometry;
  for (let i = 0; i < mark.count; i++) {
    if (owner.getX(i) !== tail) continue;
    if (packed) mark.setW(i, 1024);
    else mark.setX(i, 1024);
  }
  const body = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) body.setAttribute(name, attribute);
  return body.setAttribute(packed ? '_parts' : '_vein', mark);
}
function layTail<T extends CrowdClip>(clip: T, geometry: BufferGeometry): T {
  const { parts, binds, matrices } = clip,
    tail = parts.indexOf('tail'),
    { position } = geometry.attributes,
    owner = geometry.attributes._parts ?? geometry.attributes._part_index;
  if (!binds) return clip;
  const bind = new Matrix4().fromArray(binds, tail * 16),
    points = Array.from({ length: position.count }, (_, i) => i)
      .filter(i => owner.getX(i) === tail)
      .map(i => new Vector3().fromBufferAttribute(position, i).applyMatrix4(bind));
  const world = new Matrix4(),
    root = new Vector3(),
    away = new Vector3(),
    at = new Vector3(),
    turn = new Quaternion();
  for (const [name, share] of Object.entries(downed))
    for (let k = 0; k < framesPerClip; k++) {
      const row = ((infectedClips.indexOf(name as Row) * framesPerClip + k) * parts.length + tail) * 16;
      world.fromArray(matrices, row);
      root.setFromMatrixPosition(world);
      const hanging = points.map(p => p.clone().applyMatrix4(world).sub(root));
      away.set(0, 0, 0);
      for (const p of hanging) away.add(p);
      const axis = new Vector3(away.z, 0, -away.x).normalize();
      const lowest = (angle: number) => {
        turn.setFromAxisAngle(axis, angle);
        return root.y + Math.min(...hanging.map(p => at.copy(p).applyQuaternion(turn).y));
      };
      // Positive angles let it sink: the steepest one that keeps it on the road.
      let up = -1.3,
        down = 0.9;
      for (let i = 0; i < 12; i++) {
        const middle = (up + down) / 2;
        if (lowest(middle) > 0.012) up = middle;
        else down = middle;
      }
      // A tail under the road comes up at once.
      turn.setFromAxisAngle(axis, up < 0 ? up : up * share!(k / (framesPerClip - 1)));
      world.premultiply(new Matrix4().makeRotationFromQuaternion(turn)).setPosition(root).toArray(matrices, row);
    }
  return clip;
}
function blink<T extends CrowdClip>(clip: T): T {
  const { parts, binds, matrices } = clip,
    head = parts.indexOf('head') * 16,
    jaw = parts.indexOf('jaw') * 16;
  if (!binds) return clip;
  const back = new Matrix4().fromArray(binds, jaw).invert(),
    bind = new Matrix4().fromArray(binds, head),
    lids = new Matrix4(),
    idle = infectedClips.indexOf('idle') * framesPerClip;
  const shut = (f: number) => blinks.includes(f - idle) || (downed[infectedClips[Math.floor(f / framesPerClip)]]?.((f % framesPerClip) / (framesPerClip - 1)) ?? 0) > 0.93;
  for (let f = 0; f < clip.frames; f++) {
    const row = f * parts.length * 16;
    lids.fromArray(matrices, row + head).multiply(bind);
    if (shut(f)) lids.multiply(new Matrix4().makeTranslation(lidDepth, 0, 0));
    lids.multiply(back).toArray(matrices, row + jaw);
  }
  return clip;
}

export function lionPerformance<T extends CrowdClip>(clip: T, matrices: Float32Array, geometry: BufferGeometry, lioness = false, healthy = false): T {
  const own = !lioness ? (healthy ? poseOf : lionPose) : healthy ? tamePose : lionessPose;
  const posed = poseQuadruped(clip, matrices, lioness && healthy ? untailed(geometry, clip.parts.indexOf('tail')) : geometry, { poseOf: healthy ? (name, t) => calm(name, own(name, t)) : own, knees: { FL: -1, FR: -1, BL: 1, BR: 1 }, slack: lioness ? 0.04 : 0.12 });
  return lioness && healthy ? blink(layTail(posed, geometry)) : posed;
}
