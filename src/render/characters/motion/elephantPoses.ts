import { type BufferGeometry } from 'three';
import { type CrowdClip } from '../../assets/crowd';
import { ease, tau } from './pose';
import { clamp, each, folded, front, hind, keyed, left, legs, poseQuadruped, right, wrap, type Keys, type Leg, type Pose } from './quadruped';

/**
 * The infected elephant's authored rows, posed joint by joint from its standing idle pose (+x forward, +y up,
 * +z right; positive pitch = nose up / foot forward). Gaits plant the feet at the travel speed of their row and
 * solve the knees; attacks and falls move the whole body. Presentation only; row timings are the game's.
 */

/** Cycles per second of the gaits: a slow, heavy amble instead of the corgi trot the other quadrupeds borrow. The rows plant
 * the feet themselves, so a cycle covers the same ground at every speed: only the beat follows. */
export const elephantCadence = (speed: number, healthy = false) => speed / (healthy ? (speed < 2 ? 1.25 : 2.6) : speed < 2 ? 1.54 : 3.4);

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
  /** How much of the lift the stiffer hind legs share. */
  rear?: number;
  /** The healthy one's shorter steps, and how far (rad) each foot rolls over its toes before it leaves the road. */
  roll?: number;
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
    travel = (g.speed * g.duty) / elephantCadence(g.speed, g.roll !== undefined);
  const offsets: Record<Leg, number> = { BL: 0, FL: 0.25, BR: 0.5, FR: 0.75 };
  for (const leg of legs) {
    const p = wrap(t - offsets[leg]),
      weak = (leg === g.limp ? 0.72 : 1) * (leg.startsWith('B') ? (g.rear ?? 1) : 1);
    if (p < g.duty) {
      pose[`${leg}x`] = travel * (0.5 - p / g.duty);
      if (g.roll) pose[`${leg}t`] = -g.roll * ease(0.72, 1, p / g.duty);
    }
    else {
      const u = (p - g.duty) / (1 - g.duty),
        u2 = u * u,
        u3 = u2 * u;
      const tangent = (-travel / g.duty) * (1 - g.duty) * 0.3;
      pose[`${leg}x`] = (2 * u3 - 3 * u2 + 1) * (-travel / 2) + (u3 - 2 * u2 + u) * tangent + (3 * u2 - 2 * u3) * (travel / 2) + (u3 - u2) * tangent;
      pose[`${leg}y`] = g.lift * weak * Math.sin(Math.PI * Math.pow(u, 0.85));
      // The toes hang from a well lifted foot only, or they would drag along the road.
      pose[`${leg}t`] = g.roll !== undefined ? -g.roll * (1 - ease(0.15, 0.85, u)) : -0.7 * clamp((g.lift * weak) / 0.42 - 0.2) * Math.sin(Math.PI * clamp(u / 0.8));
    }
  }
  // The body drops onto each forefoot; a bad leg makes it drop much further on that side.
  const bad = g.limp ? Math.pow(Math.max(0, Math.cos(tau * (t - offsets[g.limp] - g.duty / 2))), 2) : 0;
  const side = g.limp?.endsWith('L') ? -1 : 1;
  pose.low = 1;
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
/** Dead weight: neck and head hang to one side over the folded forelegs, the near legs lie further under, the trunk is limp. */
const slumped: Pose = { ...sternum, np: -0.4, ny: 0.2, hp: -0.16, hy: 0.1, fall: 0, yaw: 0.08, tp: -1.2, ty: 0.3, cp: -0.7, cy: 0.5, jaw: -0.3, fold: 0.15, FLa: 1.25, FLb: -2.4, FLs: -0.2, BLa: 1.0, BLb: -2.1, BLs: -0.24 };
/** Tipping over its left side from the chest: the near legs tuck in under the belly, or they would lever it up. */
const near: Pose = { FLa: 1.0, FLb: -2.3, FLs: 0.45, BLa: 0.9, BLb: -2.0, BLs: 0.45 };
const tipping: Pose = { ...sternum, ...near, fold: 0.4 };
/** Keeled over: the upper legs stay folded as they gave way, the neck is slack and the trunk lies along the road. */
const keeled: Pose = { ...flank(-1), ...near, FRa: 0.75, FRb: -1.6, FRs: -0.24, BRa: 0.6, BRb: -1.4, BRs: -0.24, np: -0.26, hp: -0.08, tp: -0.6, cp: -0.75, wy: 0.42 };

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
    [0.14, { seat: 0.5, np: 0.1, pitch: 0.04, jaw: -0.3, tp: 0.12, cp: -0.2, ear: 0.4 }],
    [0.34, { seat: 1, ...folded(0.7, -1.4, 0.55, -1.15), np: 0.04, tp: -0.05, jaw: -0.3 }],
    [0.48, { ...tipping, pitch: -0.07, fall: -0.14, np: -0.03, tp: -0.14, cp: 0.05 }],
    [0.61, { ...tipping, fall: -0.48, np: -0.1, tp: -0.32 }],
    [0.75, { ...keeled, fall: -1.18, np: -0.12, tp: -0.42, cp: -0.4 }],
    [0.86, { ...keeled, fall: -1.48, np: -0.18, tp: -0.5, cp: -0.55 }],
    [0.94, { ...keeled, fall: -1.42, np: -0.28, tp: -0.63, cp: -0.72 }],
    [1, keeled],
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
    // The chest strikes the road: the belly flattens and spreads the elbows, head and trunk are thrown down after it and come back.
    [0.58, { ...sternum, ...folded(1.15, -2.45, 1.0, -2.2), ...each(left, { s: -0.26 }), ...each(right, { s: 0.26 }), pitch: -0.09, np: 0.08, ny: -0.12, tp: 0.05, ear: 0.5 }],
    [0.7, { ...sternum, air: 0.05, pitch: 0.03, np: -0.42, hp: -0.12, ny: -0.04, tp: -0.9, cp: -0.3, ear: -0.2 }],
    [0.84, { ...slumped, np: -0.24, tp: -0.8, cp: -0.35 }],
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

/** At rest on one flank: the upper legs sink across the lower ones, which give way, or the broad feet prop the barrel up. */
const resting = (side: number): Pose => ({
  ...flank(side),
  ...each(side > 0 ? left : right, { k: 1, a: 0.32, b: -0.5, s: side * 0.24 }),
  ...each(side > 0 ? right : left, { k: 1, a: 0.12, b: -0.35, s: -side * 0.15 }),
  np: -0.12,
  // The limp tail sinks to the road.
  wy: -side * 0.42,
});
/** Down on the chest with the forelegs folded wide of the chin, so no knee meets the cheek, and the feet
 * bent back under the shins, or the toes would prop the body up. */
const wide: Pose = { ...each(front, { k: 1, a: 0.72, b: -2.05, t: -0.6 }), ...each(hind, { t: -0.35 }), FLs: -0.36, FRs: 0.36 };
const kneeling: Pose = { ...sternum, ...wide },
  sunk: Pose = { ...slumped, ...wide, np: -0.34, ny: 0.08, hp: -0.12 };
/** The healthy one's own rows: a stiff-legged run, falls that gather weight and rebound, a trunk that follows slowly. */
const healthyRun: Gait = { ...gaits.run, duty: 0.36, lift: 0.18, rear: 0.85, low: 0.045, bob: 0.035, roll: 0.3 };
const healthyWalk: Gait = { ...gaits.walk, lift: 0.13, rear: 0.9, low: 0.045, bob: 0.008, roll: 0.24 };
const healthyRows: Record<string, Keys> = {
  die: [
    [0, { seat: 0 }],
    [0.1, { seat: 0.5, np: 0.1, hp: 0.04, pitch: -0.03, fall: 0.09, jaw: -0.3, tp: 0.06, cp: -0.08, ear: 0.35 }],
    [0.24, { seat: 1, pitch: -0.12, fall: 0.32, ...folded(0.6, -1.3, 0.2, -0.4), np: 0.04, tp: -0.04, jaw: -0.28 }],
    [0.4, { seat: 1, pitch: -0.08, fall: 0.68, ...folded(0.7, -1.4, 0.45, -0.9), np: 0.04, tp: -0.1 }],
    [0.55, { seat: 1, pitch: -0.03, fall: 1.05, ...folded(0.6, -1.15, 0.42, -0.8), np: 0.07, tp: -0.12, fold: 0.4 }],
    [0.68, { ...resting(1), fall: 1.36, FLs: 0.12, BLs: 0.12, np: 0.09, tp: -0.16, cp: -0.06, fold: 0.8 }],
    [0.77, { ...resting(1), fall: 1.5, FLs: 0.15, BLs: 0.15, np: 0.02, tp: -0.28, cp: -0.16 }],
    [0.87, { ...resting(1), fall: 1.38, FLs: 0.26, BLs: 0.26, np: -0.08, tp: -0.4, cp: -0.32 }],
    [1, resting(1)],
  ],
  'death-side': [
    [0, { seat: 0 }],
    [0.12, { seat: 0.6, z: -0.06, roll: -0.04, fall: 0.09, FRy: 0.12, ny: -0.12, np: 0.07, jaw: -0.3, tp: 0.05, ty: -0.1 }],
    [0.26, { seat: 1, fall: 0.36, ...folded(0.18, -0.6, 0.2, -0.4), ny: -0.18, tp: 0, ty: -0.18 }],
    [0.41, { seat: 1, fall: 0.72, ...folded(0.32, -0.6, 0.08, -0.45), ny: -0.18, tp: 0, ty: -0.2, fold: 0.3 }],
    [0.55, { seat: 1, fall: 1.07, ...folded(0.42, -0.45, -0.1, -0.3), ny: -0.12, tp: 0.02, ty: -0.15, fold: 0.5 }],
    [0.68, { ...stiff, fall: 1.37, ...each(left, { s: 0.1 }), np: 0.12, tp: 0.05, cp: 0.1 }],
    [0.77, { ...stiff, fall: 1.52, ...each(left, { s: 0.16 }), np: 0.08, tp: 0, cp: 0.08 }],
    [0.87, { ...stiff, fall: 1.38, ...each(front, { a: 0.6, b: -0.4 }), ...each(left, { s: 0.28 }), np: 0, tp: -0.08, cp: 0 }],
    [1, { ...stiff, ...each(left, { s: 0.28 }), ...each(right, { s: -0.15 }), FLb: -0.35, BLb: -0.3, tp: -0.05, cp: 0.12, wy: -0.42 }],
  ],
  'death-back': [
    ...rows['death-back'].slice(0, 2),
    [0.3, { seat: 1, x: -0.13, pitch: 0.28, fall: -0.24, ...folded(0.4, -0.6, 0.8, -1.5), np: 0.1, tp: 0.12, jaw: -0.3 }],
    [0.44, { seat: 1, x: -0.15, pitch: 0.2, fall: -0.62, ...folded(0.6, -1.0, 0.75, -1.4), np: 0.03, tp: 0.02 }],
    [0.57, { seat: 1, x: -0.15, pitch: 0.09, fall: -1.03, ...folded(0.5, -0.8, 0.5, -0.9), np: 0.05, tp: -0.08, fold: 0.5 }],
    [0.69, { ...resting(-1), fall: -1.36, FRs: -0.12, BRs: -0.12, np: 0.06, tp: -0.13, cp: -0.08, fold: 0.8 }],
    [0.78, { ...resting(-1), fall: -1.5, FRs: -0.15, BRs: -0.15, np: 0, tp: -0.2, cp: -0.18 }],
    [0.88, { ...resting(-1), fall: -1.38, FRs: -0.26, BRs: -0.26, np: -0.08, tp: -0.32, cp: -0.36 }],
    [1, { ...resting(-1), tp: -0.4, cp: -0.55 }],
  ],
  // It reels from side to side on straight legs: a bent one under that weight would fold up to the chin.
  // The ears stay spread, clear of the shoulder the head turns towards.
  'infection-stagger': [
    [0, stand],
    [0.2, { z: 0.13, roll: 0.075, y: -0.03, np: -0.06, ny: 0.24, hy: 0.12, nr: 0.08, jaw: -0.2, tp: -0.08, ty: 0.12, cy: 0.15, FRy: 0.13, FRs: -0.1, ear: 0.45 }],
    [0.4, { z: -0.13, roll: -0.08, y: -0.035, np: 0.1, ny: -0.2, nr: -0.1, jaw: -0.35, tp: 0.12, ty: -0.12, cy: -0.2, BLy: 0.1, BLs: 0.08, ear: 0.6 }],
    [0.6, { x: -0.12, y: -0.07, pitch: -0.05, np: -0.18, ny: 0.1, tp: -0.14, cp: 0.1, FLy: 0.15, FLx: 0.2, ear: 0.6 }],
    [0.8, { x: 0.05, z: 0.1, roll: 0.06, y: -0.03, np: 0.05, ny: -0.12, hy: -0.06, ty: 0.12, cy: 0.12, FLx: 0.16, FRy: 0.1, jaw: -0.3, ear: 0.85 }],
    [1, stand],
  ],
  'infection-collapse': [
    [0, stand],
    [0.2, { seat: 0.4, z: 0.12, roll: 0.14, y: -0.14, np: 0.16, nr: 0.08, jaw: -0.35, tp: 0.02, FRs: -0.16, ear: 0.9 }],
    [0.42, { seat: 1, pitch: -0.2, ...folded(0.8, -1.8, 0.2, -0.3), np: -0.02, ny: -0.08, tp: -0.18, ear: 0.95 }],
    [0.62, { ...kneeling, ear: 0.6, np: -0.1, ny: -0.06, tp: -0.5, cp: 0 }],
    [0.82, { ...sunk, np: -0.32, tp: -0.92, cp: -0.35, cy: 0.25 }],
    [1, sunk],
  ],
  'infection-rise': [
    [0, sunk],
    [0.16, { ...sunk, np: -0.3, ny: 0.3, hy: 0.14, tp: -1.08, cp: -0.6, jaw: -0.3, fold: 0 }],
    [0.32, { ...kneeling, np: -0.08, ny: -0.08, tp: -0.75, ty: 0.15, cp: -0.35, cy: 0.25 }],
    [0.48, { seat: 1, pitch: 0.22, ...folded(0.5, -0.45, 0.75, -1.55), np: -0.12, ny: -0.14, tp: -0.5, cp: -0.15, jaw: -0.25 }],
    [0.64, { seat: 1, pitch: -0.08, ...folded(0.25, -0.2, 0.45, -0.7), np: -0.1, ny: 0.14, tp: -0.28 }],
    [0.78, { seat: 0.3, y: -0.12, roll: 0.1, z: 0.08, np: 0.14, ny: -0.2, jaw: -0.35, tp: -0.06, cp: 0.08, ear: 0.4, FRs: -0.14 }],
    [0.9, { y: -0.04, roll: -0.05, np: 0.06, ny: 0.1, jaw: -0.2, tp: 0.05, cp: 0.05, ear: 0.25 }],
    [1, stand],
  ],
};

/** The healthy one stands on straight legs, carries its trunk high and moves it about with mild interest. */
function content(t: number): Pose {
  const wave = (k: number, lag: number) => Math.sin(tau * (k * t - lag));
  return { ...loiter('idle', t), z: 0.05 * wave(1, 0), y: 0.004 * wave(2, 0.25), roll: 0.01 * wave(1, 0), hp: 0.03 * wave(2, 0.1), ear: 0.16 + 0.2 * wave(2, 0.1), np: 0.02 + 0.045 * wave(1, 0.2), tp: 0.02 + 0.05 * wave(1, 0.3), ty: 0.1 * wave(1, 0.3), cp: 0.02 + 0.09 * wave(2, 0.45), cy: 0.14 * wave(1, 0.42) };
}

function poseOf(name: string, t: number): Pose | undefined {
  if (gaits[name]) return amble(t, gaits[name]);
  if (name === 'npc-walk' || name === 'npc-walk-relaxed') return amble(t, gaits.walk);
  if (name === 'civ-flee') return amble(t, gaits.run);
  if (name === 'crawl') return crawl(t);
  if (rows[name]) return keyed(rows[name], t);
  return loiter(name, t);
}

function healthyPose(name: string, t: number): Pose | undefined {
  if (name === 'idle') return content(t);
  if (name === 'run' || name === 'civ-flee') return amble(t, healthyRun);
  if (name === 'walk' || name === 'npc-walk' || name === 'npc-walk-relaxed') return amble(t, healthyWalk);
  if (gaits[name]) return amble(t, { ...gaits[name], roll: 0.2 });
  return healthyRows[name] ? keyed(healthyRows[name], t) : poseOf(name, t);
}

export function elephantPerformance<T extends CrowdClip>(clip: T, matrices: Float32Array, geometry: BufferGeometry, healthy = false): T {
  return poseQuadruped(clip, matrices, geometry, healthy ? { poseOf: healthyPose, girdle: 0.1 } : { poseOf });
}
