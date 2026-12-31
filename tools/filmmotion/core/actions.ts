// Blows, shots, shoves, bites: whole-body poses along a line of time whose middle is the moment of contact. The game says when
// that is and where; everything before is stretched to fit, and the hand, the weapon or the mouth is led to the very place.
//
// Hands are written around the shoulders like the hands of a clock seen from above: `az` 0 in front, + to the left; `rad` and `h`
// in arm lengths; so a swing is an arc and not a line. Hip shifts are shares of the leg.
import { atMost, clamp, follow, cross, ease, qaxis, qbasis, qbetween, qconj, qmul, qrel, qrot, unit, wrap, type Vec } from './math';
import { A, bendOf, P, Solved, swingTwist, type Pose } from './pose';
import { B, limits, parentOf, type Skeleton } from './skeleton';
import type { Gait, Intent } from './gait';
import type { Weapon } from './weapons';
import { assaults, mirrored } from './assaults';

import { advance, boxing, kickLeg } from './boxing';

export type Hand = { az: number; rad: number; h: number; dir?: [number, number]; pole?: [number, number]; w?: number };
export type Key = {
  /** 0 start, 1 contact, above 1: share of the time after it, 2 being the end. */
  at: number;
  hip?: [number, number, number]; yaw?: number; pitch?: number; roll?: number;
  /** Back: forward, side, turn; head: turn, nod, tilt. */
  back?: [number, number, number]; head?: [number, number, number];
  r?: Hand; l?: Hand | 'two';
};
/** How a hand is turned: around a stick, flat with fingers up, fingers ahead with the palm down, along a barrel, closed. */
type Grip = 'stick' | 'palm' | 'claw' | 'gun' | 'fist';
export type ActionName = keyof typeof actions;
export type Action = {
  lead?: 0 | 1; keys: Key[]; grip: Grip; after: number;
  /** What meets the target. */
  tip: 'tool' | 'hands' | 'mouth' | 'none';
  /** Feet: how far each stands ahead (left, right), and wider. */
  fore: [number, number]; wide?: number;
  /** Stays at the contact pose until it is let go. */
  held?: boolean; curl?: number;
  /** How hard the contact shakes the body, and how far the face stays on the target while the trunk turns (0 to 1). */
  jolt?: number; stare?: number;
  /** How far the shoulders go up with hands that are raised over them, radians. */
  shrug?: number;
  /** The left hand is the one that strikes. */
  left?: boolean;
  /** Seconds that hands and mouth stay on what they have hit, and go with it. */
  cling?: number;
};
const both = (h: Hand): { r: Hand; l: Hand } => ({ r: { ...h, az: -h.az, dir: h.dir && [-h.dir[0], h.dir[1]], pole: h.pole && [-h.pole[0], h.pole[1]] }, l: h });
const own = {
  ...boxing,
  /** Two hands, from the right shoulder round to the left: coils up, waits there, the hip goes first and the bat comes last. */
  forehand: {
    grip: 'stick', tip: 'tool', after: 0.7, fore: [0.16, -0.12], wide: 1.25, jolt: 0.5, keys: [
      { at: 0.42, hip: [-0.07, -0.06, -0.09], yaw: -0.6, pitch: 0.04, roll: 0.08, back: [0.04, 0.09, -0.82], r: { az: -1.72, rad: 0.6, h: 0.2, dir: [-2.85, 1.05], pole: [-1.7, 0] }, l: 'two' },
      { at: 0.68, hip: [-0.05, -0.1, -0.05], yaw: -0.38, pitch: 0.06, roll: 0.06, back: [0.08, 0.09, -0.98], r: { az: -1.74, rad: 0.6, h: 0.14, dir: [-2.95, 0.95], pole: [-1.7, 0] }, l: 'two' },
      { at: 0.85, hip: [0.01, -0.1, 0.04], yaw: 0.14, pitch: 0.08, back: [0.1, 0.05, -0.86], r: { az: -1.3, rad: 0.62, h: 0, dir: [-2.55, 0.42], pole: [-1.6, -0.4] }, l: 'two' },
      { at: 1, hip: [0.04, -0.06, 0.09], yaw: 0.5, pitch: 0.1, roll: -0.06, back: [0.14, -0.08, 0.08], r: { az: 0.62, rad: 0.66, h: -0.25, dir: [0, 0], pole: [-1.4, -1.2] }, l: 'two' },
      { at: 1.15, hip: [0.05, -0.05, 0.1], yaw: 0.68, pitch: 0.12, roll: -0.08, back: [0.17, -0.12, 0.72], r: { az: 1.3, rad: 0.72, h: -0.08, dir: [1.95, 0.1], pole: [-0.7, -1] }, l: 'two' },
      { at: 1.36, hip: [0.05, -0.04, 0.09], yaw: 0.7, pitch: 0.1, roll: -0.07, back: [0.12, -0.1, 0.98], r: { az: 1.68, rad: 0.6, h: 0.22, dir: [2.95, 0.65], pole: [-0.4, -0.8] }, l: 'two' },
      { at: 1.52, hip: [0.04, -0.03, 0.06], yaw: 0.58, pitch: 0.07, roll: -0.04, back: [0.08, -0.07, 0.8], r: { az: 1.6, rad: 0.6, h: 0.08, dir: [2.7, 0.55], pole: [-0.4, -0.8] }, l: 'two' },
      // Back past the face with an arm's length of room, the bat leading away from it.
      { at: 1.76, hip: [0.02, -0.02, 0.02], yaw: 0.25, pitch: 0.03, back: [0.04, -0.02, 0.3], r: { az: 0.45, rad: 0.72, h: -0.42, dir: [0.7, 1.25], pole: [-1, -1] } },
      { at: 2 },
    ],
  },
  /** Back again from the left. */
  backhand: {
    grip: 'stick', tip: 'tool', after: 0.56, fore: [-0.1, 0.16], wide: 1.25, jolt: 0.5, keys: [
      { at: 0.2, hip: [0.03, -0.04, -0.03], yaw: 0.2, pitch: 0.03, back: [0.04, -0.03, 0.3], r: { az: 0.3, rad: 0.72, h: -0.36, dir: [0.4, 1.2], pole: [-1, -0.9] } },
      { at: 0.42, hip: [0.07, -0.06, -0.07], yaw: 0.56, pitch: 0.05, roll: -0.06, back: [0.08, -0.08, 0.8], r: { az: 1.42, rad: 0.6, h: 0.18, dir: [2.75, 0.85], pole: [-0.5, -0.7] }, l: 'two' },
      { at: 0.68, hip: [0.05, -0.1, -0.03], yaw: 0.36, pitch: 0.07, roll: -0.04, back: [0.1, -0.08, 0.94], r: { az: 1.44, rad: 0.6, h: 0.12, dir: [2.8, 0.75], pole: [-0.5, -0.7] }, l: 'two' },
      { at: 0.85, hip: [0, -0.1, 0.04], yaw: -0.08, pitch: 0.08, back: [0.1, -0.05, 0.82], r: { az: 1.1, rad: 0.64, h: 0, dir: [2.4, 0.33], pole: [-0.6, -0.8] }, l: 'two' },
      { at: 1, hip: [-0.04, -0.06, 0.09], yaw: -0.42, pitch: 0.1, back: [0.12, 0.08, -0.06], r: { az: -0.68, rad: 0.76, h: -0.2, dir: [0, 0], pole: [-1.2, -1.2] }, l: 'two' },
      { at: 1.15, hip: [-0.05, -0.05, 0.08], yaw: -0.62, pitch: 0.1, roll: 0.06, back: [0.12, 0.1, -0.68], r: { az: -1.25, rad: 0.78, h: -0.05, dir: [-1.95, 0.15], pole: [-1.8, -0.8] }, l: 'two' },
      { at: 1.36, hip: [-0.05, -0.04, 0.06], yaw: -0.62, pitch: 0.07, roll: 0.06, back: [0.07, 0.08, -0.86], r: { az: -1.66, rad: 0.7, h: 0.2, dir: [-2.75, 0.62], pole: [-2, -0.4] }, l: 'two' },
      { at: 1.58, hip: [-0.04, -0.03, 0.04], yaw: -0.52, pitch: 0.05, roll: 0.04, back: [0.05, 0.05, -0.78], r: { az: -1.64, rad: 0.68, h: 0.2, dir: [-2.8, 0.7], pole: [-2, -0.4] }, l: 'two' },
      { at: 2 },
    ],
  },
  /** High behind the head, up on the toes, down with the whole trunk. */
  overhead: {
    grip: 'stick', tip: 'tool', after: 0.7, fore: [0.18, -0.12], wide: 1.2, jolt: 1, keys: [
      { at: 0.3, hip: [0, -0.08, -0.03], yaw: -0.1, pitch: 0.06, back: [0.15, 0, -0.1], r: { az: -0.62, rad: 0.72, h: 0.2, dir: [-0.5, 1.25], pole: [-1.1, -0.6] }, l: 'two' },
      { at: 0.6, hip: [0, 0.03, -0.07], yaw: -0.2, pitch: -0.14, back: [-0.4, 0, -0.12], r: { az: -0.8, rad: 0.55, h: 1, dir: [-0.4, 2], pole: [-1.1, 0.5] }, l: 'two' },
      { at: 0.76, hip: [0, 0.03, -0.03], yaw: -0.08, pitch: -0.12, back: [-0.42, 0, -0.08], r: { az: -0.62, rad: 0.48, h: 1.02, dir: [-0.2, 2.35], pole: [-1.1, 0.5] }, l: 'two' },
      { at: 0.88, hip: [0, -0.02, 0.05], yaw: 0.04, pitch: 0.04, back: [-0.14, 0, 0], r: { az: -0.36, rad: 0.66, h: 0.92, dir: [-0.1, 1.75], pole: [-1.1, 0.2] }, l: 'two' },
      { at: 1, hip: [0, -0.07, 0.1], yaw: 0.1, pitch: 0.14, back: [0.16, 0, 0.06], r: { az: -0.02, rad: 0.85, h: 0.1, dir: [0, 0.1], pole: [-1.4, -1.35] }, l: 'two' },
      { at: 1.14, hip: [0, -0.17, 0.1], yaw: 0.14, pitch: 0.36, back: [0.66, 0, 0.12], r: { az: 0.05, rad: 0.78, h: -0.45, dir: [0, -0.35], pole: [-1.4, -1.3] }, l: 'two' },
      { at: 1.4, hip: [0, -0.16, 0.09], yaw: 0.14, pitch: 0.34, back: [0.6, 0, 0.12], r: { az: 0.05, rad: 0.75, h: -0.48, dir: [0, -0.4], pole: [-1.4, -1.3] }, l: 'two' },
      { at: 1.68, hip: [0, -0.06, 0.03], yaw: 0.05, pitch: 0.1, back: [0.24, 0, 0.04], r: { az: -0.4, rad: 0.6, h: -0.62, dir: [-0.7, -0.5], pole: [-1.4, -1.2] }, l: 'two' },
      { at: 2 },
    ],
  },
  /** Both hands on the pistol, arms almost straight. */
  aim: {
    grip: 'gun', tip: 'tool', after: 0.3, held: true, fore: [0.1, -0.08], wide: 1.2, curl: 0.75, keys: [
      { at: 0.5, hip: [0, -0.02, 0], back: [0.06, 0, -0.06], r: { az: -0.1, rad: 0.6, h: -0.05, dir: [0, -0.25], pole: [-1.3, -1] }, l: 'two' },
      { at: 1, hip: [0, -0.035, 0.02], yaw: -0.12, pitch: 0.05, back: [0.1, 0, -0.08], r: { az: -0.03, rad: 0.92, h: 0.16, dir: [0, 0], pole: [-1.2, -1] }, l: 'two' },
      { at: 2 },
    ],
  },
  /** Both palms from the chest, the weight behind them: sinks back, drives from the rear leg, arms last. */
  shove: {
    grip: 'palm', tip: 'hands', after: 0.6, fore: [0.24, -0.2], wide: 1.1, curl: 0, jolt: 0.6, keys: [
      { at: 0.45, hip: [0, -0.08, -0.12], pitch: -0.06, back: [0.06, 0, 0], ...both({ az: 0.6, rad: 0.42, h: -0.1, dir: [0.1, 0.1], pole: [1.9, -0.8] }) },
      { at: 0.7, hip: [0, -0.11, -0.05], pitch: 0.06, back: [0.12, 0, 0], ...both({ az: 0.6, rad: 0.4, h: -0.12, dir: [0.1, 0.1], pole: [1.9, -0.8] }) },
      { at: 1, hip: [0, -0.07, 0.12], pitch: 0.24, back: [0.2, 0, 0], ...both({ az: 0.26, rad: 0.97, h: 0, dir: [0, 0], pole: [1.4, -1] }) },
      { at: 1.2, hip: [0, -0.07, 0.14], pitch: 0.3, back: [0.24, 0, 0], ...both({ az: 0.3, rad: 0.98, h: 0.02, dir: [0, 0], pole: [1.4, -1] }) },
      { at: 1.42, hip: [0, -0.06, 0.12], pitch: 0.24, back: [0.2, 0, 0], ...both({ az: 0.34, rad: 0.93, h: 0, dir: [0, 0], pole: [1.4, -1] }) },
      { at: 2 },
    ],
  },
  /** Calls people over: the free left hand reaches up and out, and is drawn to the chest. */
  beckon: {
    grip: 'palm', tip: 'none', after: 0.6, fore: [0.12, -0.06], wide: 1.1, curl: 0.15, stare: 0.8, keys: [
      { at: 0.55, hip: [0.02, 0, 0.02], yaw: 0.1, back: [-0.02, -0.04, 0.24], l: { az: 0.75, rad: 0.92, h: 0.62, dir: [0.2, 0.4], pole: [1.9, -0.4] } },
      { at: 1, hip: [-0.02, -0.02, 0], yaw: -0.05, back: [0.03, 0.02, -0.16], l: { az: 0.42, rad: 0.5, h: 0.04, dir: [2.2, 0.5], pole: [1.8, -0.8] } },
      { at: 1.7, hip: [0.02, 0, 0.02], yaw: 0.08, back: [-0.02, -0.03, 0.18], l: { az: 0.72, rad: 0.85, h: 0.55, dir: [0.3, 0.4], pole: [1.9, -0.4] } },
      { at: 2 },
    ],
  },
  /** Both open hands high over the head on long arms, twice, and up on the toes; the cheerful ones leave the ground with the first (`hops`). */
  cheer: {
    grip: 'palm', tip: 'none', after: 0.9, fore: [0.06, -0.04], wide: 1.25, curl: 0.1, stare: 0.4, shrug: 0.6, keys: [
      { at: 0.45, hip: [0, -0.13, 0], back: [0.18, 0, 0], ...both({ az: 0.75, rad: 0.6, h: -0.25, dir: [0.2, 1.1], pole: [1.7, -0.9] }) },
      { at: 1, hip: [0, 0.03, 0], back: [-0.12, 0, 0], ...both({ az: 1.45, rad: 0.5, h: 1.15, dir: [0.2, 1.45], pole: [1.9, 0] }) },
      { at: 1.3, hip: [0, -0.06, 0], back: [-0.02, 0, 0], ...both({ az: 1.45, rad: 0.55, h: 0.95, dir: [0.2, 1.4], pole: [1.9, 0] }) },
      { at: 1.6, hip: [0, 0.03, 0], back: [-0.12, 0, 0], ...both({ az: 1.45, rad: 0.5, h: 1.15, dir: [0.2, 1.45], pole: [1.9, 0] }) },
      { at: 2 },
    ],
  },
  /** Both hands on a bar in a door, one boot ahead, the back in it; the hands go where the bar goes. */
  pry: {
    grip: 'fist', tip: 'hands', after: 0.4, held: true, fore: [0.3, -0.26], wide: 1.25, curl: 1, keys: [
      { at: 1, hip: [0, -0.12, -0.02], pitch: 0.1, back: [0.24, 0, 0], ...both({ az: 0.2, rad: 0.62, h: -0.3, dir: [0, 0], pole: [1.7, -1] }) },
      { at: 2 },
    ],
  },
  /** Keeps people back: the left palm out to the side, the right arm low. */
  halt: {
    grip: 'palm', tip: 'none', after: 0.4, held: true, fore: [0.14, -0.1], wide: 1.25, curl: 0, stare: 0.6, keys: [
      { at: 1, hip: [0, -0.03, 0.02], yaw: 0.12, back: [0.06, 0, 0.14], l: { az: 0.62, rad: 0.92, h: 0.1, dir: [0.4, 0.2], pole: [1.8, -0.8] } },
      { at: 2 },
    ],
  },
  /** The pistol close to the chest, muzzle up and ahead, while the other hand gets a new magazine from the belt and pushes it in: that is the contact. */
  load: {
    grip: 'gun', tip: 'none', after: 0.35, fore: [0.05, -0.05], curl: 0.6, keys: [
      { at: 0.2, back: [0.04, 0, 0.05], head: [0.1, 0.25, 0], r: { az: -0.35, rad: 0.62, h: -0.22, dir: [0.35, 0.35], pole: [-1.3, -1.2] }, l: { az: 0.5, rad: 0.5, h: -0.6, dir: [0, -0.6], pole: [1.8, -0.6] } },
      { at: 0.45, back: [0.05, 0.03, 0.02], head: [0.12, 0.3, 0], r: { az: -0.35, rad: 0.6, h: -0.2, dir: [0.4, 0.4], pole: [-1.3, -1.2] }, l: { az: 1.1, rad: 0.42, h: -0.85, dir: [0.2, -1.1], pole: [2.4, -0.3] } },
      { at: 0.6, back: [0.05, 0.03, 0.02], head: [0.12, 0.3, 0], r: { az: -0.35, rad: 0.6, h: -0.2, dir: [0.4, 0.4], pole: [-1.3, -1.2] }, l: { az: 1.05, rad: 0.42, h: -0.83, dir: [0.2, -1.1], pole: [2.4, -0.3] } },
      { at: 1, back: [0.04, 0, 0.08], head: [0.1, 0.28, 0], r: { az: -0.33, rad: 0.62, h: -0.2, dir: [0.4, 0.4], pole: [-1.3, -1.2] }, l: { az: 0.02, rad: 0.56, h: -0.36, dir: [-0.5, 0.6], pole: [1.6, -1] } },
      { at: 1.4, back: [0.03, 0, 0.05], head: [0.05, 0.15, 0], r: { az: -0.33, rad: 0.62, h: -0.26, dir: [0.3, 0.2], pole: [-1.3, -1.2] }, l: { az: 0.15, rad: 0.54, h: -0.42, dir: [-0.4, 0.3], pole: [1.6, -1] } },
      { at: 2 },
    ],
  },
  /** Overarm: weight back on the rear leg, the other hand points, the elbow leads, the hand comes last and all of it follows. */
  throw: {
    grip: 'fist', tip: 'none', after: 0.7, fore: [0.3, -0.16], wide: 1.1, keys: [
      { at: 0.42, hip: [-0.06, -0.07, -0.13], yaw: -0.75, pitch: -0.08, roll: 0.1, back: [-0.14, 0.14, -0.72], r: { az: -2.1, rad: 0.92, h: 0.1, dir: [0.3, 2.5], pole: [-2, 0.3] }, l: { az: 0.15, rad: 0.86, h: 0.25, dir: [0, 0.4], pole: [1.6, -1] } },
      { at: 0.66, hip: [-0.03, -0.09, -0.06], yaw: -0.5, pitch: -0.1, roll: 0.08, back: [-0.2, 0.14, -0.85], r: { az: -2.1, rad: 0.86, h: 0.3, dir: [0.2, 2.4], pole: [-2, 0.3] }, l: { az: 0.25, rad: 0.84, h: 0.2, dir: [0, 0.3], pole: [1.6, -1] } },
      { at: 0.85, hip: [0.01, -0.06, 0.06], yaw: 0.2, pitch: 0, back: [-0.18, 0.06, -0.6], r: { az: -1.55, rad: 0.62, h: 0.6, dir: [0.1, 2], pole: [-1.1, 0.35] }, l: { az: 0.8, rad: 0.62, h: -0.05, dir: [0, 0], pole: [2.2, -0.9] } },
      { at: 1, hip: [0.03, -0.03, 0.12], yaw: 0.5, pitch: 0.16, back: [0.14, -0.12, 0.2], r: { az: -0.26, rad: 0.93, h: 0.5, dir: [0, 0.35], pole: [-1.2, 0.1] }, l: { az: 1.3, rad: 0.48, h: -0.35, dir: [0.5, 0], pole: [2.8, -0.8] } },
      { at: 1.14, hip: [0.04, -0.06, 0.13], yaw: 0.68, pitch: 0.28, back: [0.36, -0.16, 0.5], r: { az: 0.3, rad: 1, h: -0.12, dir: [0.4, -0.5], pole: [-1, -0.4] }, l: { az: 1.6, rad: 0.45, h: -0.45, dir: [0.8, 0], pole: [3, -0.7] } },
      { at: 1.36, hip: [0.04, -0.08, 0.13], yaw: 0.72, pitch: 0.32, roll: -0.05, back: [0.5, -0.14, 0.62], r: { az: 0.85, rad: 0.8, h: -0.68, dir: [0.9, -0.9], pole: [-1, -0.4] }, l: { az: 1.75, rad: 0.5, h: -0.4, dir: [0.9, 0.1], pole: [3, -0.7] } },
      { at: 1.6, hip: [0.03, -0.06, 0.08], yaw: 0.5, pitch: 0.2, back: [0.34, -0.08, 0.42], r: { az: 0.8, rad: 0.75, h: -0.7, dir: [0.8, -0.9], pole: [-1, -0.4] }, l: { az: 1.5, rad: 0.48, h: -0.5, dir: [0.8, 0], pole: [3, -0.7] } },
      { at: 2 },
    ],
  },
  /** Rears up, the neck already stretched at the victim, then one wide claw that drags the whole body round after it. */
  claw: {
    grip: 'claw', tip: 'hands', after: 0.8, fore: [-0.12, 0.24], wide: 1.25, curl: 0.25, jolt: 0.4, stare: 0.5, keys: [
      { at: 0.4, hip: [-0.06, 0.01, -0.11], yaw: -0.5, pitch: -0.18, roll: 0.06, back: [-0.28, 0.2, -0.7], head: [0.1, -0.25, -0.3], r: { az: -1.6, rad: 0.98, h: 0.62, dir: [-0.8, 1], pole: [-2, 0.3] }, l: { az: 0.5, rad: 1, h: 0.05, dir: [0, 0.2], pole: [1.7, -0.8] } },
      { at: 0.7, hip: [-0.05, 0, -0.07], yaw: -0.36, pitch: -0.1, roll: 0.06, back: [-0.26, 0.22, -0.85], head: [0.05, -0.4, -0.32], r: { az: -1.68, rad: 0.98, h: 0.68, dir: [-0.9, 1.1], pole: [-2, 0.35] }, l: { az: 0.55, rad: 1, h: 0.02, dir: [0, 0.2], pole: [1.7, -0.8] } },
      { at: 1, hip: [0, -0.08, 0.13], yaw: 0.4, pitch: 0.18, back: [0.08, -0.06, 0.38], head: [0, -0.62, 0.12], r: { az: -0.1, rad: 1, h: 0.05, dir: [0.2, -0.1], pole: [-1.2, -0.3] }, l: { az: 1.1, rad: 0.85, h: -0.15, dir: [0.4, 0.2], pole: [2, -0.7] } },
      { at: 1.13, hip: [0.02, -0.12, 0.15], yaw: 0.66, pitch: 0.26, roll: -0.06, back: [0.2, -0.16, 0.75], head: [0, -0.62, 0.25], r: { az: 0.85, rad: 0.98, h: -0.45, dir: [1.2, -0.6], pole: [-0.8, -0.5] }, l: { az: 1.7, rad: 0.85, h: -0.3, dir: [1, 0], pole: [2.4, -0.7] } },
      { at: 1.4, hip: [0.04, -0.14, 0.13], yaw: 0.76, pitch: 0.28, roll: -0.1, back: [0.32, -0.24, 0.9], head: [0, -0.5, 0.35], r: { az: 1.15, rad: 0.86, h: -0.75, dir: [1.4, -0.9], pole: [-0.8, -0.5] }, l: { az: 2, rad: 0.8, h: -0.2, dir: [1.3, 0.1], pole: [2.6, -0.6] } },
      { at: 1.68, hip: [0, -0.08, 0.06], yaw: 0.34, pitch: 0.14, back: [0.24, 0.02, 0.36], head: [0, -0.15, 0.1], r: { az: 0.7, rad: 0.7, h: -0.9, dir: [0.8, -1.1], pole: [-1, -0.6] }, l: { az: 1.5, rad: 0.6, h: -0.6, dir: [0.8, -0.4], pole: [2.2, -0.8] } },
      { at: 2 },
    ],
  },
  /** Grabs low and wide of the face; head thrown back, mouth open; then neck first and the whole weight after it; tears, twice. */
  bite: {
    grip: 'claw', tip: 'mouth', after: 1, fore: [0.32, -0.2], curl: 0.35, jolt: 0.3, stare: 0, keys: [
      { at: 0.4, hip: [0, 0.01, -0.12], pitch: -0.14, back: [-0.3, 0.08, 0.12], head: [0, -0.5, 0.25], ...both({ az: 0.74, rad: 0.98, h: -0.22, dir: [0.1, 0.25], pole: [1.6, -1] }) },
      { at: 0.68, hip: [0, -0.01, -0.09], pitch: -0.14, back: [-0.38, 0.1, 0.16], head: [0, -0.72, 0.32], ...both({ az: 0.72, rad: 0.98, h: -0.26, dir: [-0.1, 0.1], pole: [1.6, -1] }) },
      { at: 1, hip: [0, 0.02, 0.14], pitch: 0, back: [-0.14, 0, 0], head: [0.1, -0.8, 0.34], ...both({ az: 0.84, rad: 0.9, h: -0.36, dir: [-0.5, 0], pole: [1.8, -0.9] }) },
      { at: 1.12, hip: [0, -0.07, 0.12], pitch: 0.12, back: [0.04, 0.04, 0.2], head: [-0.45, -0.35, 0.3], ...both({ az: 0.84, rad: 0.86, h: -0.38, dir: [-0.5, 0], pole: [1.8, -0.9] }) },
      { at: 1.25, hip: [0, -0.07, 0.11], pitch: 0.14, back: [0.08, -0.06, -0.26], head: [0.5, -0.3, -0.3], ...both({ az: 0.84, rad: 0.86, h: -0.38, dir: [-0.5, 0], pole: [1.8, -0.9] }) },
      { at: 1.38, hip: [0, -0.06, 0.09], pitch: 0.18, back: [0.1, 0.05, 0.22], head: [-0.42, -0.3, 0.25], ...both({ az: 0.84, rad: 0.88, h: -0.38, dir: [-0.5, 0], pole: [1.8, -0.9] }) },
      { at: 1.56, hip: [0, -0.02, -0.06], pitch: -0.08, back: [-0.26, 0, 0], head: [0.1, -0.6, -0.1], ...both({ az: 0.92, rad: 0.84, h: -0.40, dir: [-0.2, 0.1], pole: [1.8, -0.9] }) },
      { at: 2 },
    ],
  },
  /** Gathers low, rises to its full height, hangs there, and all of it comes down; then it has to find its breath again. */
  slam: {
    grip: 'fist', tip: 'hands', after: 1.5, fore: [0.08, -0.06], wide: 1.3, curl: 1, jolt: 2.2, stare: 0, keys: [
      { at: 0.26, hip: [0, -0.15, -0.05], pitch: 0.18, back: [0.4, 0, 0], head: [0, -0.2, 0], ...both({ az: 0.95, rad: 0.62, h: -0.55, dir: [0, 0], pole: [2, -0.5] }) },
      { at: 0.62, hip: [0, 0.03, -0.1], pitch: -0.15, back: [-0.42, 0, 0], head: [0, -0.25, 0], ...both({ az: 0.6, rad: 0.42, h: 0.9, dir: [0, 1.2], pole: [1.3, 0.5] }) },
      { at: 0.86, hip: [0, 0.05, -0.05], pitch: -0.14, back: [-0.48, 0, 0], head: [0, -0.1, 0], ...both({ az: 0.5, rad: 0.3, h: 1.05, dir: [0, 1.5], pole: [1.3, 0.5] }) },
      { at: 1, hip: [0, -0.26, 0.1], pitch: 0.64, back: [0.74, 0, 0], head: [0, -0.35, 0], ...both({ az: 0.3, rad: 0.72, h: -0.7, dir: [0, -1.2], pole: [1.7, -0.2] }) },
      { at: 1.06, hip: [0, -0.33, 0.1], pitch: 0.7, back: [0.82, 0, 0], head: [0, -0.1, 0], ...both({ az: 0.36, rad: 0.72, h: -0.66, dir: [0, -1.2], pole: [1.9, 0] }) },
      { at: 1.2, hip: [0, -0.24, 0.09], pitch: 0.64, back: [0.74, 0, 0], head: [0, -0.45, 0], ...both({ az: 0.32, rad: 0.74, h: -0.72, dir: [0, -1.2], pole: [1.8, -0.1] }) },
      { at: 1.36, hip: [0.02, -0.2, 0.08], pitch: 0.5, back: [0.62, 0.06, 0.1], head: [0.1, -0.2, 0.1], ...both({ az: 0.34, rad: 0.74, h: -0.74, dir: [0, -1.2], pole: [1.8, -0.1] }) },
      { at: 1.54, hip: [0.04, -0.1, 0.03], pitch: 0.24, back: [0.32, 0.12, 0.16], head: [0, 0, 0.12], r: { az: -0.35, rad: 0.7, h: -0.8, dir: [0, -1.2], pole: [-1.8, -0.3] }, l: { az: 0.6, rad: 0.5, h: -0.75, dir: [0, -1], pole: [2, -0.5] } },
      { at: 1.76, hip: [-0.02, -0.02, -0.04], pitch: -0.04, back: [-0.12, -0.08, -0.12], head: [0, -0.3, 0], ...both({ az: 0.9, rad: 0.5, h: -0.75, dir: [0, -1], pole: [2, -0.6] }) },
      { at: 2 },
    ],
  },
  /** Winds up low, then the whole trunk throws it out: arms wide and back, face forward and up, shaking. */
  roar: {
    grip: 'claw', tip: 'none', after: 1.2, fore: [0.24, -0.2], wide: 1.5, curl: 0.5, keys: [
      { at: 0.35, hip: [0, -0.2, -0.08], pitch: 0.28, back: [0.6, 0, 0.12], head: [0, 0.4, 0], ...both({ az: 0.3, rad: 0.55, h: -0.4, dir: [0, -0.4], pole: [2, -0.5] }) },
      { at: 0.75, hip: [0, 0.02, -0.13], pitch: -0.24, back: [-0.5, 0, -0.12], head: [0, -0.05, 0], ...both({ az: 1.55, rad: 0.85, h: 0.42, dir: [1.2, 0.9], pole: [2.2, -0.2] }) },
      { at: 1, hip: [0, -0.17, 0.18], pitch: 0.42, back: [0.22, 0, 0.12], head: [0.14, -0.72, 0.06], ...both({ az: 1.5, rad: 0.86, h: -0.42, dir: [1.1, -0.3], pole: [2.6, 0.1] }) },
      { at: 1.12, hip: [0.02, -0.19, 0.19], pitch: 0.46, back: [0.26, 0.06, -0.16], head: [-0.26, -0.7, -0.1], ...both({ az: 1.58, rad: 0.88, h: -0.38, dir: [1.2, -0.2], pole: [2.6, 0.1] }) },
      { at: 1.24, hip: [-0.02, -0.18, 0.19], pitch: 0.44, back: [0.24, -0.06, 0.16], head: [0.26, -0.74, 0.1], ...both({ az: 1.48, rad: 0.86, h: -0.44, dir: [1.1, -0.3], pole: [2.6, 0.1] }) },
      { at: 1.36, hip: [0.02, -0.18, 0.18], pitch: 0.44, back: [0.24, 0.06, -0.14], head: [-0.22, -0.7, -0.08], ...both({ az: 1.56, rad: 0.88, h: -0.38, dir: [1.2, -0.2], pole: [2.6, 0.1] }) },
      { at: 1.5, hip: [0, -0.16, 0.16], pitch: 0.38, back: [0.2, -0.03, 0.08], head: [0.1, -0.6, 0.04], ...both({ az: 1.4, rad: 0.8, h: -0.5, dir: [1, -0.4], pole: [2.6, 0] }) },
      { at: 1.72, hip: [0, -0.06, 0.02], pitch: 0.16, back: [0.25, 0, 0], head: [0, -0.1, 0], ...both({ az: 0.9, rad: 0.62, h: -0.75, dir: [0.4, -0.8], pole: [2.2, -0.5] }) },
      { at: 2 },
    ],
  },
} satisfies Record<string, Action>;
export const actions = { ...own, ...assaults, clawL: mirrored(own.claw) };

/** After the hit, for whoever carries it low in both hands: down before the body and on to its place. Back over the shoulder an axe would stay in the hair. */
const lowered: Partial<Record<ActionName, Key[]>> = {
  forehand: [
    { at: 1.15, hip: [0.05, -0.05, 0.1], yaw: 0.62, pitch: 0.12, roll: -0.07, back: [0.17, -0.12, 0.5], r: { az: 0.6, rad: 0.84, h: -0.5, dir: [0.85, -0.4], pole: [-0.9, -1] }, l: 'two' },
    { at: 1.32, hip: [0.05, -0.05, 0.09], yaw: 0.55, pitch: 0.12, roll: -0.06, back: [0.16, -0.08, 0.4], r: { az: 0.3, rad: 0.76, h: -0.8, dir: [0.6, -0.6], pole: [-1.1, -0.9] }, l: 'two' },
    { at: 1.7, hip: [0.02, -0.03, 0.03], yaw: 0.2, pitch: 0.06, back: [0.08, -0.03, 0.12], r: { az: 0, rad: 0.74, h: -0.82, dir: [0.05, -0.55], pole: [-1.3, -0.9] }, l: 'two' },
    { at: 2 },
  ],
  overhead: [
    { at: 1.4, hip: [0, -0.14, 0.09], yaw: 0.14, pitch: 0.28, back: [0.5, 0, 0.1], r: { az: -0.05, rad: 0.76, h: -0.7, dir: [-0.05, -0.55], pole: [-1.4, -1.2] }, l: 'two' },
    { at: 1.68, hip: [0, -0.06, 0.03], yaw: 0.05, pitch: 0.1, back: [0.22, 0, 0.04], r: { az: -0.2, rad: 0.74, h: -0.8, dir: [-0.4, -0.55], pole: [-1.4, -1] }, l: 'two' },
    { at: 2 },
  ],
  backhand: [
    { at: 1.15, hip: [-0.05, -0.05, 0.08], yaw: -0.6, pitch: 0.1, roll: 0.06, back: [0.12, 0.1, -0.55], r: { az: -1, rad: 0.78, h: -0.45, dir: [-1.4, -0.3], pole: [-1.8, -0.8] }, l: 'two' },
    { at: 1.32, hip: [-0.05, -0.05, 0.06], yaw: -0.5, pitch: 0.1, roll: 0.05, back: [0.12, 0.06, -0.42], r: { az: -0.8, rad: 0.74, h: -0.75, dir: [-1.25, -0.5], pole: [-1.8, -0.8] }, l: 'two' },
    { at: 1.65, hip: [-0.03, -0.03, 0.03], yaw: -0.25, pitch: 0.06, roll: 0.02, back: [0.08, 0.02, -0.18], r: { az: -0.4, rad: 0.74, h: -0.82, dir: [-0.9, -0.5], pole: [-1.6, -0.9] }, l: 'two' },
    { at: 2 },
  ],
};
/** The same with one hand, for those who are too stiff or too big for two: the arm stays outside the head all the way. */
const solo: Partial<Record<ActionName, Action>> = {
  forehand: {
    grip: 'stick', tip: 'tool', after: 0.62, fore: [0.18, -0.12], wide: 1.25, jolt: 0.5, keys: [
      { at: 0.42, hip: [-0.07, -0.05, -0.09], yaw: -0.55, pitch: -0.04, roll: 0.08, back: [-0.06, 0.08, -0.62], r: { az: -2.15, rad: 0.85, h: -0.45, dir: [-2.7, -0.2], pole: [-2.1, -0.6] } },
      { at: 0.68, hip: [-0.05, -0.08, -0.05], yaw: -0.4, pitch: 0, roll: 0.06, back: [-0.04, 0.08, -0.75], r: { az: -2.05, rad: 0.92, h: -0.18, dir: [-2.9, 0.2], pole: [-2.1, -0.6] } },
      { at: 0.85, hip: [0.01, -0.09, 0.04], yaw: 0.1, pitch: 0.06, back: [0.04, 0.03, -0.55], r: { az: -1.4, rad: 0.95, h: -0.05, dir: [-2.2, 0.3], pole: [-1.8, -0.8] } },
      { at: 1, hip: [0.04, -0.06, 0.09], yaw: 0.5, pitch: 0.12, roll: -0.06, back: [0.12, -0.08, 0.15], r: { az: -0.2, rad: 0.92, h: -0.18, dir: [0, 0], pole: [-1.4, -1.1] } },
      { at: 1.15, hip: [0.05, -0.07, 0.1], yaw: 0.7, pitch: 0.18, roll: -0.08, back: [0.2, -0.12, 0.6], r: { az: 0.6, rad: 0.85, h: -0.42, dir: [1.2, -0.35], pole: [-0.9, -1] } },
      { at: 1.36, hip: [0.05, -0.07, 0.09], yaw: 0.72, pitch: 0.18, roll: -0.07, back: [0.2, -0.1, 0.72], r: { az: 0.85, rad: 0.72, h: -0.6, dir: [1.7, -0.55], pole: [-0.7, -0.9] } },
      { at: 1.6, hip: [0.03, -0.04, 0.05], yaw: 0.45, pitch: 0.1, roll: -0.03, back: [0.12, -0.05, 0.4], r: { az: 0.3, rad: 0.62, h: -0.78, dir: [0.9, -0.7], pole: [-1.2, -0.8] } },
      { at: 2 },
    ],
  },
  backhand: {
    grip: 'stick', tip: 'tool', after: 0.62, fore: [-0.1, 0.18], wide: 1.25, jolt: 0.5, keys: [
      { at: 0.42, hip: [0.07, -0.07, -0.07], yaw: 0.5, pitch: 0.08, roll: -0.06, back: [0.12, -0.06, 0.55], r: { az: 0.72, rad: 0.66, h: -0.5, dir: [1.9, -0.25], pole: [-0.9, -0.8] } },
      { at: 0.68, hip: [0.05, -0.1, -0.03], yaw: 0.36, pitch: 0.1, roll: -0.04, back: [0.14, -0.06, 0.7], r: { az: 0.8, rad: 0.64, h: -0.48, dir: [2.2, -0.2], pole: [-0.9, -0.8] } },
      { at: 0.85, hip: [0, -0.09, 0.04], yaw: 0, pitch: 0.08, back: [0.1, -0.03, 0.5], r: { az: 0.42, rad: 0.78, h: -0.38, dir: [1.6, -0.1], pole: [-1.1, -0.9] } },
      { at: 1, hip: [-0.04, -0.06, 0.09], yaw: -0.4, pitch: 0.06, back: [0.06, 0.06, -0.1], r: { az: -0.5, rad: 0.94, h: -0.16, dir: [0, 0], pole: [-1.5, -1.1] } },
      { at: 1.15, hip: [-0.05, -0.04, 0.08], yaw: -0.6, pitch: 0, roll: 0.06, back: [-0.02, 0.1, -0.5], r: { az: -1.3, rad: 0.96, h: 0.02, dir: [-1.4, 0.15], pole: [-1.9, -0.8] } },
      { at: 1.36, hip: [-0.05, -0.03, 0.06], yaw: -0.6, pitch: -0.02, roll: 0.06, back: [-0.04, 0.08, -0.62], r: { az: -1.7, rad: 0.92, h: 0.06, dir: [-2.1, 0.3], pole: [-2.1, -0.6] } },
      { at: 1.6, hip: [-0.03, -0.03, 0.03], yaw: -0.35, pitch: 0.02, roll: 0.03, back: [0, 0.04, -0.35], r: { az: -1.3, rad: 0.8, h: -0.4, dir: [-1.4, -0.3], pole: [-2, -0.8] } },
      { at: 2 },
    ],
  },
  overhead: {
    grip: 'stick', tip: 'tool', after: 0.8, fore: [0.2, -0.12], wide: 1.25, jolt: 1, keys: [
      { at: 0.3, hip: [0, -0.08, -0.03], yaw: -0.2, pitch: 0.06, back: [0.12, 0, -0.2], r: { az: -1.35, rad: 0.9, h: 0, dir: [-1.3, 0.5], pole: [-1.9, -0.8] } },
      { at: 0.6, hip: [-0.03, 0.03, -0.07], yaw: -0.35, pitch: -0.14, roll: 0.02, back: [-0.32, 0.02, -0.35], r: { az: -1.65, rad: 0.88, h: 0.5, dir: [-1.65, 0.75], pole: [-1.8, 0.1] } },
      { at: 0.76, hip: [-0.03, 0.03, -0.03], yaw: -0.25, pitch: -0.12, roll: 0.02, back: [-0.34, 0.02, -0.35], r: { az: -1.6, rad: 0.82, h: 0.62, dir: [-1.75, 0.9], pole: [-1.8, 0.15] } },
      { at: 0.9, hip: [0, -0.02, 0.05], yaw: 0.02, pitch: 0.04, back: [-0.12, 0.04, -0.12], r: { az: -1.25, rad: 0.95, h: 0.45, dir: [-0.7, 0.75], pole: [-1.7, -0.1] } },
      { at: 1, hip: [0, -0.07, 0.1], yaw: 0.25, pitch: 0.14, back: [0.16, 0, 0.1], r: { az: -0.35, rad: 0.95, h: 0.05, dir: [0, 0.1], pole: [-1.5, -1.1] } },
      { at: 1.14, hip: [0, -0.16, 0.1], yaw: 0.35, pitch: 0.32, back: [0.55, 0, 0.2], r: { az: -0.1, rad: 0.85, h: -0.5, dir: [0.1, -0.35], pole: [-1.4, -1.2] } },
      { at: 1.4, hip: [0, -0.16, 0.09], yaw: 0.35, pitch: 0.3, back: [0.5, 0, 0.2], r: { az: -0.4, rad: 0.74, h: -0.66, dir: [-0.5, -0.7], pole: [-1.4, -1.2] } },
      { at: 1.68, hip: [0, -0.06, 0.03], yaw: 0.12, pitch: 0.1, back: [0.2, 0, 0.06], r: { az: -0.7, rad: 0.65, h: -0.78, dir: [-0.7, -0.75], pole: [-1.5, -1.1] } },
      { at: 2 },
    ],
  },
  /** At arm's length, side on: the head stays out of the way of the sleeve. */
  aim: {
    grip: 'gun', tip: 'tool', after: 0.3, held: true, fore: [-0.16, 0.14], wide: 1.2, curl: 0.75, keys: [
      { at: 0.5, hip: [0, -0.02, 0], yaw: 0.2, back: [0, 0, 0.15], r: { az: -0.55, rad: 0.7, h: -0.25, dir: [0, -0.35], pole: [-1.8, -0.9] } },
      { at: 1, hip: [0, -0.035, 0.02], yaw: 0.35, pitch: 0, back: [0, 0, 0.3], r: { az: -0.3, rad: 0.98, h: 0.08, dir: [0, 0], pole: [-1.8, -0.9] } },
      { at: 2 },
    ],
  },
};

/** Places in the list of one moment. */
const HIP = 0, TURN = 3, BACK = 6, HEAD = 9, ARM = [12, 21], SIZE = 30, TWO = 8;
const g = [0, 0, 0], d = [0, 0, 0], f = [0, 0, 0], x = [0, 0, 0], y = [0, 0, 0], z = [0, 0, 0], v = [0, 0, 0], q = [0, 0, 0, 1], e = [0, 0, 0], turn = [0, 0, 0, 1];
export type Tool = {
  /** From the grip to what hits: along the tool, and above it. */
  reach: number; rise: number;
  /** How far it goes on behind the fist, below 0. */
  back?: number;
  /** Where the second hand holds, along the tool. */
  second: number;
  /** Is carried like a bat. */
  stick?: boolean;
  /** A long handle: at a target too near for `reach` it lands with what is closer to the hand, instead of folding the arms. This is all of it. */
  long?: number;
};
export const tools = { none: { reach: 0, rise: 0, second: 0 }, bat: { reach: 0.62, rise: 0, second: -0.095, stick: true }, pistol: { reach: 0.258 * 0.7, rise: 0.116 * 0.7, second: 0 } } satisfies Record<string, Tool>;
/** Faster than this, metres per second, the other arm cannot follow a handle round: a blow is struck with one hand, and the free arm runs on. */
const RUNS = 2.5;
/** With less time to the hit, seconds, two hands do not get a stick up over the head and down again: one does, the other lets go. */
const SUDDEN = 0.2;
/** What a blow or a shot has to know of a weapon. */
export const toolOf = (w: Weapon): Tool => ({ reach: w.hit[0] * w.scale, rise: w.hit[1] * w.scale, second: (w.second ?? 0) * w.scale, back: w.back && w.back * w.scale, stick: w.kind === 'one' || w.kind === 'two', long: w.edge && w.hit[0] * w.scale });
/** Solves M y = e for a symmetric 3 by 3 matrix. */
const solve3 = (M: number[][], e: number[]) => {
  const [[a, b, c], [, d, f], [, , g]] = M, A = d * g - f * f, D = c * f - b * g, F = b * f - c * d, k = 1 / (a * A + b * D + c * F);
  return [(A * e[0] + D * e[1] + F * e[2]) * k, (D * e[0] + (a * g - c * c) * e[1] + (b * c - a * f) * e[2]) * k, (F * e[0] + (b * c - a * f) * e[1] + (a * d - b * b) * e[2]) * k];
};
/** The same tool made for a bigger hand. */
export const sized = (t: Tool, k: number): Tool => (k === 1 || t === tools.none ? t : { ...t, reach: t.reach * k, rise: t.rise * k, second: t.second * k, back: t.back && t.back * k, long: t.long && t.long * k });

/** What is held, against the fist: how far it reaches back and on, half its thickness, and what of it stands off that line, as the hand has it. */
type Room = { back: number; long: number; thick: number; bent?: number[][] };
/** Ways out of a body, all round. */
const sides = Array.from({ length: 40 }, (_, i) => { const y = 1 - (2 * i + 1) / 40, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)]; });
/** How far joints are from others, squared; and other beginnings to look for a pose from: the shoulder rolled, the hand straight. */
const apart = (u: number[][], w: number[][]) => u.reduce((l, x, k) => l + x.reduce((l, y, c) => l + (y - w[k][c]) ** 2, 0), 0);
const around = (j: number[][]) => [-1.4, -0.7, 0.7, 1.4].map(r => [[j[0][0] - 0.5, j[0][1], j[0][2] + r], j[1], [0, 0, 0]]);
export class Actor {
  name?: ActionName;
  /** Seconds since the start, and when the blow lands. */
  t = 0;
  hitAt = 0;
  target?: number[];
  tool: Tool = tools.none;
  /** Hands that are at work, 0 to 1. */
  readonly busy = [0, 0];
  /** Is the arm on its way to a place it has to reach in time? */
  get exact() {
    return !!this.name && (this.what!.grip === 'stick' || (!!this.target && !this.what!.held && this.t > this.hitAt - 0.12 && this.t < this.hitAt + 0.03));
  }
  /** Does an arm swing a tool at something, or throw: not aim, bite or shoot? */
  get striking() { const a = this.what; return !!this.name && !a!.held && a!.grip !== 'gun' && (this.meets || this.name === 'throw') && this.hitAt > 0; }
  /** How far a stick is on its way home, to how the arm carries it: 1 from the last key but one. */
  get home() { const n = this.at.length; return this.tool.stick && !this.what?.held && n > 4 ? ease(Math.max(this.hitAt + 0.1, this.at[n - 3]), this.at[n - 2], this.t) : 0; }
  get bareStrike() { return !!this.name && this.what?.lead !== undefined; }
  get punchingHand() { return this.bareStrike && this.what?.tip === 'hands' ? this.what.lead : undefined; }
  /** Has the tool to be at a place at the tick of the hit? */
  get meets() { return this.what?.tip === 'tool' && !!this.target; }
  /** 1 through an action, down to 0 at its end. */
  get through() { return 1 - ease(this.at.at(-1)! - 0.2, this.at.at(-1)!, this.t); }
  /** Seconds to the hit, below 0 after it. */
  get toHit() { return this.hitAt - this.t; }
  /** How far the other hand is on the handle. */
  get second() { return this.what?.grip === 'stick' ? this.now[ARM[1] + TWO] : 0; }
  /** The joints of the striking arm at the hit, and since when they are known. */
  private readonly landing = [[0, 0, 0, 1], [0, 0, 0, 1], [0, 0, 0, 1]];
  /** How fast the figure goes. */
  private readonly speed = [0, 0];
  readonly side = [0, 0, 0, 0];
  private known = -1;
  /**
   * The joints in which the tool will meet the target: those of the trial at first, from then on only turned by as little as that takes. Each
   * blow has many such poses, and looked for anew each tick it is another one from one tick to the next. `now`: the figure itself, which lands.
   */
  lands(now: boolean) {
    const { trial, solved, landing } = this, s = now ? solved : trial, a = B.arm[1], first = this.known < 0 || this.known > this.t;
    this.known = this.t;
    const steady = s.steady, kept = s.arms[1].slice();
    s.steady = true;
    this.side.forEach((x, k) => (s.arms[1][k] = first ? 0 : x));
    for (let k = 0; k < 3; k++) qmul(s.Q[a + k], s.Q[parentOf[a + k]], landing[k]);
    // Until then the figure goes on as fast as now, and the target comes nearer by that.
    const go = now ? 0 : this.toHit;
    const to = [this.target![0] - this.speed[0] * go, this.target![1], this.target![2] - this.speed[1] * go];
    s.bend(a, to, o => this.tip(s, o));
    // Among the poses that meet it, one that leaves head and trunk room; at the hit itself it is decided.
    // (Unless the body has come out so different from the trial that it would land in the head.)
    const heads = now && !!this.space && this.clear([0, 0, 0], s) > 0.02;
    for (let n = 0; n < (now ? 6 : 2) && (!now || heads) && this.duck(0, s); n++) s.bend(a, to, o => this.tip(s, o));
    for (let k = 0; k < 3; k++) qrel(landing[k], s.Q[parentOf[a + k]], s.Q[a + k]);
    s.steady = steady;
    s.numbers(a, landing[0], this.side); this.side[3] = 1;
    kept.forEach((x, k) => (s.arms[1][k] = x));
    return landing;
  }
  /** 0 to 1 around the moment of contact. */
  effort = 0;
  /**
   * Hands laid on somebody (crowd/street/attacks.ts): where the middle of each palm belongs in the world, changed every tick as the other one moves; from the
   * hit on they stay there as long as the action clings. `target` is then the middle of them, or the place for the mouth.
   */
  palms?: (number[] | undefined)[];
  /** Keeps a grip out of the other one's body: moves the place. */
  outside?: (hand: number, at: number[]) => void;
  /** How deep a hand is in the other one's skin with its palm at a place, turned like that (metres, below 0 it is outside); moves `to` so far along its way that they just touch. */
  fits?: (hand: number, at: number[], turn: ArrayLike<number>, to: number[]) => number;
  /** Where the figure will be at the hit, and which way it will look: it may still be on its way there. */
  stands?: number[];
  /** Metres that are missing between the arms at full length and the places of the palms, at the hit; below 0 the arms are bent. */
  short = 0;
  /** Ticks to the hit after this one, if the game decides from tick to tick: the action then goes faster or slower towards it. */
  due?: number;
  /** Still holds on for so many seconds: until then it drags to and fro between the two keys behind the hit. */
  hold = 0;
  private drags = 1;
  /** At which part of the way to the hit the hands are on her: before the teeth. */
  early = 1;
  private get cling() { return this.what?.cling ?? 0; }
  /** 1 while a hand is on what it has hit, eased in on its way there. */
  private clasp() {
    const on = this.hitAt + this.cling;
    return !this.palms || this.free ? 0 : ease(this.hitAt * 0.55 * this.early, this.hitAt * this.early, this.t) * (1 - ease(on, on + 0.14, this.t));
  }
  private readonly now = new Float64Array(SIZE);
  private at: number[] = [];
  private rows: Float64Array[] = [];
  private slope: Float64Array[] = [];
  private what?: Action;
  private free = false;
  private readonly fix = [0, 0, 0];
  /** What the hip adds where arms are too short. */
  private readonly shift = [0, 0, 0];
  /** Kick of a shot: in hand and forearm, what is left of the shot itself, in the shoulders, in the trunk. */
  private readonly kick = [0, 0, 0, 0];
  private readonly grips = [[0, 0, 0], [0, 0, 0]];
  private readonly trial: Solved;
  private readonly arm: number;
  constructor(readonly s: Skeleton, private readonly solved: Solved) {
    this.broad = s.at[B.arm[0]][0] > 0.53 * (s.upper + s.fore);
    this.trial = new Solved(s);
    this.trial.sticks = solved.sticks;
    this.probe = new Solved(s);
    this.arm = s.upper + s.fore + Math.abs(s.grip[1][1]) * 0.9;
    this.weight = ease(1.9, 2.05, (s.upper + s.fore) / s.radius[B.head]);
  }
  /** Starts an action that lands after `hit` seconds; from another one it goes on without a break. */
  start(name: ActionName, hit: number, target?: number[], wide = 1) {
    const a: Action = ((this.single || (name === 'aim' && this.broad) || (name === 'overhead' && hit < SUDDEN) || Math.hypot(...this.speed) > RUNS) && solo[name]) || actions[name], from = this.now.slice(), was = !!this.name;
    this.plant.length = 0;
    this.opponent = false; this.what = a; this.name = name; this.t = 0; this.hitAt = hit; this.target = target; this.free = false;
    this.fix.fill(0); this.shift.fill(0); this.lean = 0; this.gain = 0.8; this.missed.fill(0); this.tried = false;
    this.hops = false; this.known = -1; this.swung = []; this.up = undefined;
    this.palms = this.outside = this.fits = this.due = this.bitten = this.stands = undefined; this.hold = 0; this.drags = this.early = 1;
    if (!was) { this.swivel.fill(0); this.gripped[0] = this.gripped[1] = false; }
    this.fetch = a.grip === 'stick' && (!was || from[ARM[1] + 3] < 0.5);
    // A very short time leaves no room for a long way back.
    const room = clamp(hit / 0.26, 0.4, 1);
    this.at = [0]; this.rows = [from];
    const after = this.inBoth && a === actions[name] ? lowered[name] : undefined, list = after ? [...a.keys.filter(k => k.at < after[0].at), ...after] : a.keys, hitKey = this.row(list.find(k => k.at === 1)!);
    for (const k of list) {
      // Keep the beckoning hand clear in front of any belly depth.
      const call = name === 'beckon' && k.l && k.l !== 'two' ? k.l : undefined;
      const minRad = call ? (this.s.belly[2] + 0.17) / this.arm : 0;
      const r = this.row(call && call.rad < minRad ? { ...k, l: { ...call, rad: Math.min(0.92, minRad) } } : k);
      if (k.at < 1) for (let c = 0; c < SIZE; c++) r[c] = hitKey[c] + (r[c] - hitKey[c]) * room * wide;
      this.at.push(k.at <= 1 ? k.at * hit : hit + (k.at - 1) * a.after);
      this.rows.push(r);
    }
    this.rows.at(-1)!.fill(0);
    this.twoHanded = this.inBoth && a.grip === 'stick' && list.some(k => k.l === 'two');
    if (a.grip === 'stick') {
      // A stick is never let go: back to where it was carried, and only there the arm's own pose takes over.
      this.at.push(this.at.at(-1)! + 0.22); this.rows.push(new Float64Array(SIZE));
      this.settle(from);
      // Carried in both hands it stays in both.
      if (this.twoHanded) for (const r of this.rows) r[ARM[1] + TWO] = 1;
    }
    // Arms that are not in use take their first or last place, only their weight fades.
    for (const o of ARM)
      for (let c = 0; c < 9; c++) {
        if (o === ARM[1] && a.grip === 'stick') break;
        // `TWO` is a weight like the third: a copy of it would throw the second hand onto the handle at once.
        if (c === 3 || c === TWO) continue;
        const own = (r: Float64Array) => r[o + 3] > 0 || (o === ARM[1] && r[ARM[0] + 3] > 0 && r[o + TWO] > 0);
        const first = this.rows.slice(1).find(own), last = [...this.rows].reverse().find(own);
        if (first && !(was && own(from))) from[o + c] = first[o + c];
        if (last) this.rows.at(-1)![o + c] = last[o + c];
      }
    this.slopes();
  }
  /** One hand for everything. */
  single = false;
  /** What it has in hand is carried low in both hands (grip.ts); and whether this action keeps both on it. */
  inBoth = false;
  twoHanded = false;
  /** Shoulders so far apart that the hands of straight arms cannot meet on a pistol. */
  readonly broad: boolean;
  /** Its head is wider than its shoulders. */
  detour = false;
  private readonly aside = [0, 0, 0];
  /** What it holds passes the head by all of the head's width, cap and hair included: how far it reaches out of the fist both ways, and half its thickness. */
  room?: Room;
  /** How far what it holds would have to move, and where to, to be clear of the head in its solved pose. */
  private clear(o: number[], t = this.solved) {
    const { s } = this, { back, long, thick, bent } = this.space!, H = t.Q[B.head], Q = t.Q[B.hand[1]], inv = qconj([0, 0, 0, 1], H), c = s.com[B.head], shell = s.shell[B.head];
    const m = qrot([0, 0, 0], H, c), g = qrot([0, 0, 0], Q, s.grip[1]), u = qrot([0, 0, 0], Q, [0, 0, 1]), l = [0, 1, 2].map(k => t.at[B.head][k] + m[k] - t.at[B.hand[1]][k] - g[k]);
    let most = -1;
    for (const part of [[0, 0, clamp(l[0] * u[0] + l[1] * u[1] + l[2] * u[2], back, long)], ...(bent ?? [])]) {
      const n = qrot([0, 0, 0], Q, part).map((x, k) => x - l[k]), far = Math.hypot(n[0], n[1], n[2]) || 1, d = qrot([0, 0, 0], inv, n.map(x => x / far));
      let wide = 0;
      for (let k = 0; k < shell.length; k += 3) wide = Math.max(wide, (shell[k] - c[0]) * d[0] + (shell[k + 1] - c[1]) * d[1] + (shell[k + 2] - c[2]) * d[2]);
      const need = Math.max(0, wide + thick - far);
      if (need <= most) continue;
      most = need; this.close = part;
      for (let k = 0; k < 3; k++) o[k] = (n[k] / far) * need;
    }
    return most;
  }
  /** A stick that nothing is told of needs the room of its length. */
  private get space(): Room | undefined { const { tool, room } = this; return room ?? (tool.stick || this.meets ? { back: tool.back ?? -0.12, long: tool.reach + 0.1, thick: 0.03 } : undefined); }
  /** The part of what it holds that the head is nearest to, against the fist. */
  private close = [0, 0, 0];
  /** How far the trunk reaches to each of `sides`, hip to chest. */
  private outline?: number[][];
  /** The same for the trunk, which is long and flat: the part of what it holds that is deepest in it, and the short way out. */
  private apart(o: number[], t: Solved) {
    const { s } = this, { back, long, thick, bent = [] } = this.space!, Q = t.Q[B.hand[1]], g = qrot([0, 0, 0], Q, s.grip[1]), parts = [...Array.from({ length: 11 }, (_, i) => [0, 0, back + ((long - back) * i) / 10]), ...bent];
    this.outline ??= [0, B.belly, B.chest].map(b => sides.map(d => { let far = -9; for (let k = 0; k < s.shell[b].length; k += 3) far = Math.max(far, s.shell[b][k] * d[0] + s.shell[b][k + 1] * d[1] + s.shell[b][k + 2] * d[2]); return far; }));
    let most = 0;
    for (const [n, b] of [0, B.belly, B.chest].entries()) {
      const inv = qconj([0, 0, 0, 1], t.Q[b]), from = qrot([0, 0, 0], inv, [0, 1, 2].map(k => t.at[B.hand[1]][k] + g[k] - t.at[b][k])), hand = qmul([0, 0, 0, 1], inv, Q);
      for (const part of parts) {
        const p = qrot([0, 0, 0], hand, part);
        let deep = 9, out = 0;
        for (let m = 0; m < sides.length && deep > most; m++) { const d = sides[m], x = this.outline[n][m] + thick - 0.01 - (from[0] + p[0]) * d[0] - (from[1] + p[1]) * d[1] - (from[2] + p[2]) * d[2]; if (x < deep) { deep = x; out = m; } }
        if (deep > most) { most = deep; this.close = part; qrot(o, t.Q[b], sides[out]); for (let k = 0; k < 3; k++) o[k] *= deep; }
      }
    }
    return most;
  }
  /** The arm leads what it holds round head and trunk, by that part of it that comes nearest; and less so (`sure` to 1) the nearer the hit is. */
  duck(sure: number, t = this.solved) {
    const o = [0, 0, 0], a = B.arm[1], h = B.hand[1], steady = t.steady;
    let moved = false;
    if (!this.space || sure >= 1) return false;
    t.steady = false;
    const other = [0, 0, 0];
    for (let n = 0; n < 6; n++) {
      const head = this.clear(o, t), near = this.close, trunk = this.apart(other, t);
      if (Math.max(head, trunk) <= 0.002) break;
      if (trunk > head && (n < 4 || head <= 0.002)) for (let k = 0; k < 3; k++) o[k] = other[k]; else this.close = near;
      const close = this.close, part = (p: number[]) => { const g = this.s.grip[1]; qrot(p, t.Q[h], g.map((x, k) => x + close[k])); for (let k = 0; k < 3; k++) p[k] += t.at[h][k]; return p; };
      t.bend(a, part([0, 0, 0]).map((x, k) => x + o[k] * (1 - sure)), part);
      moved = true;
    }
    t.steady = steady;
    return moved;
  }
  private fetch = false;
  /** Right hand and stick as they are carried: the same nine numbers as in a key. */
  private readonly rest = new Float64Array(9);
  /** Writes the carried place into the first and the last keys. */
  private settle(from?: Float64Array) {
    const { rows, rest } = this, n = rows.length, o = ARM[1];
    if (!from) rows[0].set(rest.subarray(0, 8), o);
    for (const r of [rows[n - 2], rows[n - 1]]) r.set(rest.subarray(0, 8), o);
    rows[n - 1][o + 3] = 0;
    // The stick goes by the right side, where the shoulder is that carries it: the short way may lead through the head.
    for (const r of from ? [rows[n - 2], rows[n - 1]] : [rows[0], rows[n - 2], rows[n - 1]]) if (r[o + 4] > Math.PI / 4) r[o + 4] -= 2 * Math.PI;
    // Round the short way, from key to key.
    for (const c of [o, o + 6]) for (let i = 1; i < n; i++) if (i === 1 || i >= n - 2) for (const at = rows[i === 1 ? 0 : i], to = rows[i === 1 ? 1 : i - 1]; Math.abs(at[c] - to[c]) > Math.PI; ) at[c] += at[c] < to[c] ? 2 * Math.PI : -2 * Math.PI;
  }
  /** Looks where the hand has the stick right now. */
  private measure(i: Intent) {
    const { solved: t, rest, arm } = this, c = this.centre(i, new Float64Array(SIZE), e), sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), h = B.hand[1];
    const put = (o: number, x: number, y: number, z: number, far: boolean) => {
      const lx = x * cs - z * sn, lz = x * sn + z * cs, flat = Math.hypot(lx, lz);
      rest[o] = Math.atan2(lx, lz);
      if (far) { rest[1] = flat / arm; rest[2] = y / arm; }
      else rest[o + 1] = Math.atan2(y, flat);
    };
    qrot(v, t.Q[h], this.s.grip[1]);
    put(0, v[0] + t.at[h][0] - c[0], v[1] + t.at[h][1] - c[1], v[2] + t.at[h][2] - c[2], true);
    rest[3] = 1;
    qrot(v, t.Q[h], [0, 0, 1]);
    put(4, v[0], v[1], v[2], false);
    const sh = t.at[B.arm[1]], el = t.at[B.fore[1]], wr = t.at[h];
    put(6, el[0] - (sh[0] + wr[0]) / 2, el[1] - (sh[1] + wr[1]) / 2, el[2] - (sh[2] + wr[2]) / 2, false);
    for (let k = 0; k < 4; k++) this.held[1][k] = t.Q[h][k];
    this.gripped[1] = true;
  }
  /** Lets go of a held pose, or ends any action softly from where it is. */
  stop() {
    // The page's copy of a figure that moves in the worker knows the name alone.
    if (!this.name || this.free) return;
    this.free = true;
    const now = this.now.slice(), end = now.slice();
    for (let c = 0; c < 12; c++) end[c] = 0;
    for (const o of ARM) end[o + 3] = 0;
    end[ARM[1] + TWO] = 0;
    this.at = [0, 0.3]; this.rows = [now, end]; this.t = 0; this.hitAt = -1;
    this.slopes();
  }
  cancel() {
    this.name = undefined;
    this.now.fill(0);
    this.busy[0] = this.busy[1] = 0;
    this.effort = 0;
  }
  get recoiling() { return this.what?.grip === 'gun' && this.kick[1] > 0.01; }
  /** Kick of a shot: `up` radians per second, `back` metres per second. */
  recoil(up = 5, back = 1.1) {
    this.kick[1] += 1; this.kickUp = up; this.kickBack = back;
  }
  /** How much of the own weight goes into a swing: none in a child. */
  private readonly weight: number;
  private kickUp = 5;
  private kickBack = 1.1;
  /** Heads that hang low anyway bow less: 1 all the way. */
  bow = 1;
  private row(k: Key) {
    const r = new Float64Array(SIZE);
    r.set(k.hip ?? [0, 0, 0], HIP);
    r[TURN] = k.yaw ?? 0; r[TURN + 1] = k.pitch ?? 0; r[TURN + 2] = k.roll ?? 0;
    r.set(k.back ?? [0, 0, 0], BACK);
    if (this.name === 'slam') for (const c of [TURN + 1, BACK]) if (r[c] > 0) r[c] *= this.bow;
    // A stick is swung with the whole body: the weight goes from the rear foot to the front one, low in the knees between.
    if (this.what!.tip === 'tool' && this.what!.grip === 'stick') {
      // Arms that hardly pass the own head have no room for it.
      const w = this.weight;
      r[HIP] *= 1 + 0.6 * w; r[HIP + 1] *= 1 + 0.35 * w; r[HIP + 2] *= 1 + 0.9 * w; r[TURN + 2] *= 1 + 0.3 * w;
    }
    r.set(k.head ?? [0, 0, 0], HEAD);
    const put = (o: number, h?: Hand) => h && r.set([h.az, h.rad, h.h, h.w ?? 1, h.dir?.[0] ?? 0, h.dir?.[1] ?? 0, h.pole?.[0] ?? 0, h.pole?.[1] ?? -1], o);
    put(ARM[1], k.r);
    if (k.l === 'two') r[ARM[1] + TWO] = 1;
    else put(ARM[0], k.l);
    return r;
  }
  private slopes() {
    this.slope = this.rows.map((r, i) => {
      const o = new Float64Array(SIZE), a = this.rows[i - 1], b = this.rows[i + 1];
      if (a && b)
        for (let c = 0; c < SIZE; c++) {
          const p = (r[c] - a[c]) / (this.at[i] - this.at[i - 1] || 1e-6), n = (b[c] - r[c]) / (this.at[i + 1] - this.at[i] || 1e-6);
          if (p * n > 0) o[c] = (2 * p * n) / (p + n);
        }
      return o;
    });
  }
  private sample(t: number, o: Float64Array) {
    const { at, rows, slope } = this;
    let i = 0;
    while (i < at.length - 2 && t > at[i + 1]) i++;
    const h = Math.max(1e-6, at[i + 1] - at[i]), u = clamp((t - at[i]) / h, 0, 1), u2 = u * u, u3 = u2 * u, w0 = 2 * u3 - 3 * u2 + 1, w1 = 3 * u2 - 2 * u3, d0 = (u3 - 2 * u2 + u) * h, d1 = (u3 - u2) * h;
    for (let c = 0; c < SIZE; c++) o[c] = rows[i][c] * w0 + rows[i + 1][c] * w1 + slope[i][c] * d0 + slope[i + 1][c] * d1;
    return o;
  }
  private readonly atHit = new Float64Array(SIZE);
  /** Ticks left in the picture that presents an actual hit. */
  contactIn = 0;
  /** A full turn driven by the game. The target moves with the sweep. */
  orbit = false;
  /** Leaves the ground a hand's breadth high as the action gets to its height. */
  hops = false;
  private leapt = 0;
  /** Before the feet and the hip are planned. */
  step(dt: number, i: Intent, gait: Gait, base: Pose): void {
    // The kick of a shot runs from the hand through the shoulders into the trunk, each a little later and softer, and swings back by itself.
    const kick = this.kick;
    kick[0] += (kick[1] * 1.3 - kick[0]) * follow(50, dt); kick[2] += (kick[0] - kick[2]) * follow(24, dt); kick[3] += (kick[2] - kick[3]) * follow(14, dt); kick[1] *= Math.exp(-dt * 8);
    gait.minded = !!this.name;
    gait.leap = this.leapt = 0;
    this.speed[0] = i.vx; this.speed[1] = i.vz;
    if (!this.name) {
      gait.more.fill(0); gait.guard[0] = gait.guard[1] = 0; gait.guard[2] = 1;
      this.busy[0] = this.busy[1] = this.effort = 0;
      this.low += (this.ground + this.s.at[0][1] * 0.985 - base[P.hip + 1] - this.low) * 0.2; this.tilt += (base[P.pitch] - this.tilt) * 0.2;
      return;
    }
    const a = this.what!;
    if (this.fetch) { this.fetch = false; this.measure(i); this.settle(); this.slopes(); }
    // Subdivide the remaining wind-up over this picture. The first
    // tick of a pair is never drawn on its own.
    if (this.orbit) this.t = this.hitAt;
    else if (this.contactIn > 0 && this.toHit > 0) this.t += this.toHit / this.contactIn;
    // Until then the clock runs as the game wants it; while it holds on the action waits, and the last of it follows.
    else if (this.due !== undefined && this.t < this.hitAt) this.t = this.due > 0 ? this.t + (this.hitAt - this.t) / (this.due + 1) : this.hitAt;
    else {
      const n = this.at.indexOf(this.hitAt), first = this.at[n + 1], last = this.at[n + 1 + (a.tip === 'mouth' ? 2 : 1)];
      if (this.cling && this.hold > 0 && this.t >= last) this.drags = -1;
      if (this.t <= first || this.hold <= 0) this.drags = 1;
      this.t += dt * this.drags;
    }
    this.contactIn = 0;
    if (a.held && !this.free) this.t = Math.min(this.t, this.hitAt);
    if (this.t >= this.at.at(-1)! - 1e-9) return this.cancel(), this.step(0, i, gait, base);
    if (this.palms && this.target && this.t <= this.hitAt + 1e-9) this.nearer(i, base);
    else if (a.lead === undefined && this.target && this.hitAt >= 0 && (this.t <= this.hitAt + 1e-9 || a.held)) {
      const close = !a.held && this.hitAt - this.t < 0.075;
      if (close && this.hitAt - this.t + dt >= 0.075) { this.gain = 0.8; this.missed.fill(0); }
      for (let n = close ? 3 : 1; n > 0; n--) this.lead(i, base);
    }
    this.sample(this.t, this.now);
    const k = this.now;
    for (let c = 0; c < 6; c++) gait.more[c] = k[c];
    this.toFront(i.yaw, this.shift, this.bell(), gait);
    this.cap(gait.more as never);
    if (this.hops) { const u = clamp((this.t - this.hitAt + 0.08) / 0.3, 0, 1); gait.leap = this.leapt = 0.68 * u * (1 - u); }
    if (a.grip === 'gun') { gait.more[2] -= 0.03 * kick[3] * this.kickBack; gait.more[1] -= 0.012 * kick[3] * this.kickBack; }
    const shake = this.jolt();
    gait.more[1] -= 0.014 * shake; gait.more[4] += this.lean * 0.4 * this.bell() + 0.012 * shake;
    const on = this.free ? 0 : this.t < this.hitAt + a.after * 0.6 ? 1 : 0;
    const long = a.grip === 'stick' ? 1 + 0.5 * this.weight : 1;
    gait.guard[0] = a.fore[0] * on * long; gait.guard[1] = a.fore[1] * on * long; gait.guard[2] = 1 + ((a.wide ?? 1) - 1) * on;
    this.busy[0] = Math.max(k[ARM[0] + 3], k[ARM[1] + TWO]); this.busy[1] = k[ARM[1] + 3];
    this.effort = this.hitAt < 0 || a.held ? 0 : ease(this.hitAt * 0.2, this.hitAt * 0.75, this.t) * (1 - ease(this.hitAt, this.hitAt + a.after * 0.7, this.t));
  }
  /** The game knows the figure to be at its place: the hip leaves it by a hand's breadth, the rest is reach and lean. */
  private cap(h: Float64Array | number[]) {
    const o = Math.hypot(h[0], h[2]), most = this.what!.tip === 'mouth' ? 0.2 * this.lunge : this.what!.grip === 'stick' ? 0.1 + 0.07 * this.weight : 0.1, k = o > 1e-6 ? (most * Math.tanh(o / most)) / o : 1;
    h[0] *= k; h[2] *= k;
  }
  /** Seconds since the blow landed, as a shaking that dies away. */
  private jolt() {
    const t = this.t - this.hitAt, a = this.what!.jolt ?? 0;
    return this.hitAt > 0 && t > 0 && a ? a * Math.exp(-t * 7.5) * Math.sin(t * 46) : 0;
  }
  private lean = 0;
  private lunge = 1;
  private gain = 0.8;
  private readonly missed = [0, 0, 0];
  private toFront(yaw: number, w: number[], k: number, gait: Gait) {
    const c = Math.cos(yaw), s = Math.sin(yaw), l = gait.leg;
    gait.more[0] += ((w[0] * c - w[2] * s) * k) / l; gait.more[1] += (w[1] * k) / l; gait.more[2] += ((w[0] * s + w[2] * c) * k) / l;
  }
  /** 1 at the contact, 0 well before and soon after: how much of the correction counts. */
  private bell() {
    if (this.palms && this.cling) return ease(this.hitAt * 0.35, this.hitAt, this.t) * (1 - ease(this.hitAt + this.cling, this.hitAt + this.cling + 0.3, this.t));
    return this.what!.held ? ease(0, this.hitAt, this.t) : ease(this.hitAt * 0.35, this.hitAt, this.t) * (1 - ease(this.hitAt, this.hitAt + Math.min(0.2, this.what!.after * 0.4), this.t));
  }
  /** Where the mouth will be at the contact with the correction `c`: lean, and the hip's shift to its left, up and ahead. */
  private mouth(i: Intent, base: Pose, c: number[], out: number[]) {
    const p = this.pose, m = this.atHit, leg = this.leg, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), keep = this.lean;
    p.set(base);
    x[0] = m[0] + c[1] / leg; x[2] = m[2] + c[3] / leg;
    this.cap(x);
    p[P.hip] = i.x + (cs * x[0] + sn * x[2]) * leg; p[P.hip + 1] = this.ground + this.s.at[0][1] * 0.985 - this.low + m[1] * leg + c[2]; p[P.hip + 2] = i.z + (cs * x[2] - sn * x[0]) * leg;
    p[P.yaw] = i.yaw + m[3]; p[P.pitch] = this.tilt + m[4] + c[0] * 0.4; p[P.roll] = m[5];
    this.lean = c[0];
    this.trunk(p, m, 1);
    this.lean = keep;
    this.trial.solve(p, true);
    return this.tip(this.trial, out);
  }
  /** Brings the mouth to its target: bends down to the small, stretches to the tall, with as little hip as it takes. */
  private stoop(i: Intent, base: Pose) {
    const { leg, shift } = this, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), to = this.target!, c = [this.lean, shift[0] * cs - shift[2] * sn, shift[1], shift[0] * sn + shift[2] * cs], own = [0.35, 0.05 * leg, 0.09 * leg, 0.05 * leg], step = [0.04, 0.015 * leg, 0.015 * leg, 0.015 * leg], J: number[][] = [], hold = this.t;
    this.sample(this.hitAt, this.atHit);
    this.t = this.hitAt;
    const far = Math.hypot(to[0] - i.x, to[2] - i.z) / this.s.at[3][1];
    // Whoever is short for the distance throws the whole body into it.
    this.lunge = clamp(1 + 4 * (far - 0.47), 1, 1.5);
    const low = [-0.35, -0.16 * leg, -0.42 * leg, -0.16 * leg], high = [1.2, 0.16 * leg, 0.05 * leg, 0.16 * leg * this.lunge];
    for (let n = 0; n < 3; n++) {
      const at = this.mouth(i, base, c, [0, 0, 0]), e = at.map((h, k) => to[k] - h);
      for (let j = 0; j < 4; j++) {
        const d = c.slice();
        d[j] += step[j];
        J[j] = this.mouth(i, base, d, [0, 0, 0]).map((h, k) => ((h - at[k]) / step[j]) * own[j]);
      }
      // Damped least squares: (J J' + d) y = e, then c += J' y. What comes to its end stays there, and the others take over the rest of its way.
      for (let left = 4, open = [1, 1, 1, 1]; left > 0; ) {
        const M = [0, 1, 2].map(r => [0, 1, 2].map(s => J.reduce((o, v, j) => o + open[j] * v[r] * v[s], r === s ? 2e-5 : 0))), y = solve3(M, e), go = J.map((v, j) => open[j] * own[j] * (v[0] * y[0] + v[1] * y[1] + v[2] * y[2]));
        const over = go.findIndex((g, j) => open[j] && (c[j] + g < low[j] - 1e-9 || c[j] + g > high[j] + 1e-9));
        if (over < 0) { for (let j = 0; j < 4; j++) c[j] += go[j]; break; }
        const d = clamp(c[over] + go[over], low[over], high[over]) - c[over];
        c[over] += d; open[over] = 0; left--;
        for (let k = 0; k < 3; k++) e[k] -= (J[over][k] / own[over]) * d;
      }
    }
    this.t = hold;
    // Where two ways lead there, it does not hop from one to the other.
    const free = hold < this.hitAt * 0.35;
    this.lean = free ? c[0] : this.lean + clamp(c[0] - this.lean, -0.12, 0.12);
    const go = [c[1] * cs + c[3] * sn, c[2], c[3] * cs - c[1] * sn].map((v, k) => v - shift[k]);
    if (!free) atMost(go, 0.03 * leg);
    for (let k = 0; k < 3; k++) shift[k] += go[k];
  }
  /** What the pose of today still lacks, a few centimetres at most: the hip brings it in the last moment and takes it back. */
  private snap(plan: Pose) {
    const { nudge } = this, near = ease(this.hitAt - 0.1, this.hitAt - 0.01, this.t) * (1 - ease(this.hitAt + 0.02, this.hitAt + 0.22, this.t)), most = 0.075 * this.leg;
    if (near <= 0 && !this.cling) return;
    if (this.t < this.hitAt + 1e-6) {
      this.solved.solve(plan, true);
      this.tip(this.solved, v);
      for (let k = 0; k < 3; k++) nudge[k] = this.target![k] - v[k];
      atMost(nudge, most);
    }
    // As long as it clings the mouth goes with what it has bitten.
    const stay = this.cling ? ease(this.hitAt - 0.1, this.hitAt - 0.01, this.t) * (1 - ease(this.hitAt + this.cling, this.hitAt + this.cling + 0.2, this.t)) : near;
    if (this.t > this.hitAt + 1e-6 && this.cling && this.bitten) { for (let k = 0; k < 3; k++) nudge[k] += this.target![k] - this.bitten[k]; atMost(nudge, 1.6 * most); }
    this.bitten = this.target!.slice();
    for (let k = 0; k < 3; k++) plan[P.hip + k] += nudge[k] * Math.max(near, stay);
  }
  private readonly nudge = [0, 0, 0];
  private bitten?: number[];
  /** Bends and shifts the whole body until both palms can be where they belong at the hit; the arms do the rest. */
  private nearer(now: Intent, base: Pose) {
    const i = this.stands ? { ...now, x: this.stands[0], z: this.stands[1], yaw: this.stands[2] } : now;
    if (this.what!.tip === 'mouth') return this.stoop(i, base);
    const { trial: t, pose: p, atHit: m, leg, s } = this, hold = this.t, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), arm = 0.96 * (s.upper + s.fore) + Math.abs(s.grip[1][1]) * 0.8;
    this.sample(this.hitAt, m);
    this.t = this.hitAt;
    /** What is missing if it bows by so much, and how far down that lies. */
    const missing = (lean: number) => {
      this.lean = lean;
      p.set(base);
      this.stand(p, i, m, 1);
      this.trunk(p, m, 1);
      t.solve(p, true);
      for (const b of B.arm) t.put(b);
      let far = -9, low = 0;
      for (const k of [0, 1]) {
        const to = this.palms![k], a = t.at[B.arm[k]];
        if (!to) continue;
        const x = to[0] - a[0], y = to[1] - a[1], z = to[2] - a[2], l = Math.hypot(x, y, z);
        if (l - arm > far) { far = l - arm; low = -y / l; }
      }
      return [far, low, Math.max(0, p[P.pitch] + p[P.belly] + p[P.chest] - 0.6 - Math.max(0, low))];
    };
    // Bowing brings a hand nearer only as far as the shoulder does not sink below its place: it bows as little as it can, and no further than that helps. Whoever comes running rights himself: over his own knees no arm goes up to a shoulder.
    const was = this.lean, tries = [was, clamp(was - 0.09, -0.7, 0.5), clamp(was + 0.09, -0.7, 0.5)].map(l => { const [far, low, bow] = missing(l); return { l, far, low, cost: Math.max(0, far + 0.01) + 0.05 * Math.abs(l) + 0.3 * bow }; }), best = tries.reduce((a, b) => (b.cost < a.cost - 1e-5 ? b : a)), more = clamp(best.far + 0.01, -0.03, 0.1);
    this.lean = best.l; this.short = best.far;
    const ahead = clamp(this.shift[0] * sn + this.shift[2] * cs + 0.4 * more, 0, 0.09 * leg);
    this.shift[0] = ahead * sn; this.shift[2] = ahead * cs;
    this.shift[1] = best.low > 0.3 && best.far > -0.02 ? Math.max(this.shift[1] - 0.5 * Math.max(0, more), -0.2 * leg) : this.shift[1] * 0.85;
    this.t = hold;
  }
  /** Of the solved arms: what elbow and wrist would not give the hand on its way to somebody, the whole arm gives. */
  touch(t: Solved, last?: Float64Array) {
    const sure = this.palms ? this.clasp() : 0;
    if (sure > 0.01) for (const n of [0, 1]) {
      if (!this.palms![n]) continue;
      const h = B.hand[n], grip = this.s.grip[n], where = (o: number[]) => { qrot(o, t.Q[h], grip); for (let k = 0; k < 3; k++) o[k] += t.at[h][k]; return o; }, p = where([0, 0, 0]), to = p.map((x, k) => x + (this.grips[n][k] - x) * sure), b = B.arm[n];
      const now = () => [b, b + 1, h].map(j => Array.from(t.Q[j])), miss = () => { const o = where([0, 0, 0]); return Math.hypot(o[0] - to[0], o[1] - to[1], o[2] - to[2]); };
      // In the last ticks the hand itself says how far its palm stays off: it turns with the arm.
      const keep = (best: number[][]) => { best.forEach((q, j) => { for (let k = 0; k < 4; k++) t.Q[j ? (j === 1 ? b + 1 : h) : b][k] = q[k]; }); t.stack(); };
      const fine = () => {
        if (sure < 0.8 || !this.fits) return;
        let least = 9, best = now();
        for (let c = 0; c < 5 && least > 0.004; c++) {
          const deep = this.fits(n, where([0, 0, 0]), t.Q[h], to), off = deep > 0 ? 1.5 * deep : -deep;
          if (off < least) { least = off; best = now(); }
          t.bend(b, to, where, 8);
        }
        keep(best);
      };
      t.bend(b, to, where, 12);
      let least = miss();
      if (least < 0.015) { fine(); continue; }
      // Caught at the end of a joint: from how the arm was a moment ago it gets there, or with the elbow somewhere else.
      let best = now();
      if (last) {
        for (let k = 0; k < 3; k++) qmul(t.Q[b + k], t.Q[k ? b + k - 1 : B.chest], last.subarray((b + k - 4) * 4, (b + k - 3) * 4));
        t.stack();
        t.bend(b, to, where, 16);
        const far = miss();
        if (far < least) { least = far; best = now(); }
      }
      const hand = best[2], back = qrot([0, 0, 0], t.Q[h], grip), wrist = to.map((x, k) => x - back[k]), line = unit(wrist.map((x, k) => x - t.at[b][k])), aside = unit(cross([0, 0, 0], line, Math.abs(line[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), down = cross([0, 0, 0], line, aside);
      for (let c = 0; c < 8 && least > 0.01; c++) {
        const sn = Math.sin(c * 0.785), cs = Math.cos(c * 0.785);
        t.reach(b, wrist, this.s.upper, this.s.fore, [0, 1, 2].map(k => aside[k] * sn + down[k] * cs), true, 1);
        for (let k = 0; k < 4; k++) t.Q[h][k] = hand[k];
        t.bend(b, to, where, 8);
        const far = miss();
        if (far < least - 0.005) { least = far; best = now(); }
      }
      keep(best);
      fine();
    }
  }
  /** Bends the contact key so that the tip meets the target, then measures on a trial pose what is still missing. */
  private lead(i: Intent, base: Pose) {
    if (this.what!.tip === 'mouth') return this.stoop(i, base);
    const a = this.what!, k = this.rows[this.at.indexOf(this.hitAt)] ?? this.rows.at(-2)!, c = this.centre(i, k, e), to = this.target!, arm = this.arm;
    const sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), lx = to[0] - c[0], ly = to[1] - c[1], lz = to[2] - c[2], tx = lx * cs - lz * sn, tz = lx * sn + lz * cs;
    if (a.tip === 'tool') {
      if (this.tool.long) this.tool = { ...this.tool, reach: clamp(Math.hypot(lx, ly, lz) - 0.7 * arm, 0.6 * this.tool.long, this.tool.long) };
      const o = ARM[1], r = this.authored(a, o), far = this.tool.reach, side = Math.atan2(tx, tz);
      // The hand somewhere on its arc, the tool from there to the target.
      let hx = Math.sin(r[0] + side) * r[1] * arm, hy = r[2] * arm, hz = Math.cos(r[0] + side) * r[1] * arm;
      if (!a.held)
        for (let n = 0; n < 8; n++) {
          const wx = hx - tx, wy = hy - ly, wz = hz - tz;
          let l = Math.hypot(wx, wy, wz) || 1;
          hx = tx + (wx / l) * far; hy = ly + (wy / l) * far; hz = tz + (wz / l) * far;
          l = Math.hypot(hx, hy, hz) || 1;
          const m = clamp(l, 0.45 * arm, 0.98 * arm);
          const by = m / l; hx *= by; hy *= by; hz *= by;
        }
      const gx = tx - hx, gy = ly - hy - this.tool.rise, gz = tz - hz;
      k[o] = Math.atan2(hx, hz); k[o + 1] = Math.hypot(hx, hz) / arm; k[o + 2] = hy / arm;
      k[o + 4] = Math.atan2(gx, gz); k[o + 5] = Math.atan2(gy, Math.hypot(gx, gz));
    } else if (a.tip === 'hands') {
      // Both hands around the place, or the one that strikes.
      const side = Math.atan2(tx, tz), l = Math.hypot(tx, tz), two = this.rows[1][ARM[0] + 3] > 0 && a.grip !== 'claw';
      for (const o of two ? ARM : [ARM[a.left ? 0 : 1]]) {
        const w = two ? (o === ARM[0] ? 1 : -1) * Math.min(0.3 * arm, Math.abs(this.s.offset[4][0]) * 0.7) : 0;
        k[o] = side + Math.atan2(w, Math.max(0.2, l)); k[o + 1] = Math.min(1, l / arm); k[o + 2] = ly / arm;
      }
    }
    this.slopes();
    // Trial: the pose of that moment on today's feet.
    const t = this.trial, p = this.pose;
    p.set(base);
    const hold = this.t, keep = this.fix.slice();
    this.sample(this.hitAt, this.atHit);
    const m = this.atHit, leg = this.leg;
    this.stand(p, i, m, 1);
    this.t = this.hitAt;
    // Close to the blow the trial starts from the grip and the elbow as they really are.
    const close = this.hitAt - hold < 0.075 && !a.held, was = close ? [this.swivel.slice(), this.gripped.slice(), this.held.map(h => h.slice())] as const : undefined;
    // The first trial of a blow starts from this figure as it stands, not from where the last blow was tried.
    if (!this.tried) t.solve(p);
    this.tried = true;
    this.write(p, i, m, t, close);
    if (was) { this.swivel[0] = was[0][0]; this.swivel[1] = was[0][1]; this.gripped[0] = was[1][0]; this.gripped[1] = was[1][1]; was[2].forEach((h, n) => h.forEach((x, k) => (this.held[n][k] = x))); }
    this.t = hold;
    t.solve(p);
    this.tip(t, v);
    // The hand makes up for a little, the hip for a little more, bending forward for the rest.
    const most = 0.45 * arm, over = [0, 0, 0], back = this.s.at[4][1] - this.s.at[0][1];
    // Moving the hand also turns what it holds: where the last correction shot past, the next one is gentler. (Not for the sign of a rounding error.)
    let same = 0;
    for (let n = 0; n < 3; n++) same += (to[n] - v[n]) * this.missed[n];
    this.gain = same < -1e-9 ? this.gain * 0.5 : Math.min(0.8, this.gain * 1.15);
    for (let n = 0; n < 3; n++) { this.missed[n] = to[n] - v[n]; this.fix[n] = over[n] = keep[n] + this.missed[n] * this.gain; }
    atMost(this.fix, most);
    for (let n = 0; n < 3; n++) over[n] = (over[n] - this.fix[n]) * 0.5;
    // Aiming is a direction: nobody bends towards a target he only looks at.
    if (a.held) return;
    const ahead = over[0] * sn + over[2] * cs, bent = clamp(this.lean + (ahead * 0.7) / back, -0.3, 0.6);
    this.lean = bent;
    const some = over.some(o => Math.abs(o) > 1e-9), [sx, sy, sz] = this.shift.map((s, n) => s * (some ? 1 : 0.9) + over[n] * 0.5), [ax, az] = atMost([sx, sz], 0.09 * leg);
    this.shift[0] = ax; this.shift[1] = clamp(sy, -0.14 * leg, 0.04 * leg); this.shift[2] = az;
  }
  /** The trial's body as it stands at a moment `m` of the action; `most`: how much of the correction counts then. */
  private stand(p: Pose, i: Intent, m: Float64Array, most: number) {
    const sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), leg = this.leg;
    // Without the action's own share this is how the figure stands by itself: crouched, hunched.
    p[P.hip + 1] = this.ground + this.s.at[0][1] * 0.985 - this.low + m[1] * leg + this.shift[1] * most; p[P.yaw] = i.yaw + m[3]; p[P.pitch] = this.tilt + m[4] + this.lean * 0.4 * most; p[P.roll] = m[5];
    x[0] = m[0] * cs + m[2] * sn + (this.shift[0] * most) / leg; x[1] = 0; x[2] = m[2] * cs - m[0] * sn + (this.shift[2] * most) / leg;
    this.cap(x);
    p[P.hip] = i.x + x[0] * leg; p[P.hip + 2] = i.z + x[2] * leg;
  }
  /** Places on the arc from the hit to the end of the swing, two keys behind it: when, and the joints of the striking arm there. */
  private swung: { t: number; to: number[][] }[] = [];
  /**
   * The joints of the striking arm now, on its way through what it hit. The arc is worked out once, at the hit: at each of its places the arm can hold the
   * tool in several ways, and that row of them is taken that keeps to the arc and turns the arm least. Followed place by place the wrist would come
   * to its limits, and what is held would hang where it hit.
   */
  beyond(i: Intent, base: Pose) {
    const { swung, t, at } = this, m = new Float64Array(SIZE);
    // The way back from key to key, each looked for when the one before is reached, up to where `home` takes over.
    for (let last = swung[swung.length - 1]; t >= last.t; last = swung[swung.length - 1]) {
      const n = at.findIndex(k => k > last.t + 1e-6);
      if (n < 0 || n > at.length - 3) return last.to.map(j => j.slice());
      const when = at[n] - last.t > 0.15 ? (at[n] + last.t) / 2 : at[n], r = P.arm[1];
      // Low in both hands it comes home the way the arm will hold it, or the last of the way would be a turn of the forearm that throws it up.
      const rest = this.inBoth && this.t > this.hitAt ? [[-base[r + A.swing], -base[r + A.out], -base[r + A.twist]], [-base[r + A.elbow], 0, 0], [base[r + A.cock], -base[r + A.wrist], -base[r + A.roll]]] : undefined;
      const cost = (w: { to: number[][]; miss: number }) => w.miss * w.miss + 0.25 * apart(w.to, last.to) + (rest ? 0.25 * apart(w.to, rest) : 0);
      swung.push({ t: when, to: this.ways(i, base, this.sample(when, m), when, [last.to, ...(rest ? [rest] : []), ...around(last.to)]).reduce((u, w) => (cost(w) < cost(u) ? w : u)).to });
    }
    const n = swung.findIndex(w => w.t > t), v = swung[n - 1], w = swung[n], u = (t - v.t) / (w.t - v.t);
    return w.to.map((x, k) => x.map((x, c) => v.to[k][c] + (x - v.to[k][c]) * u));
  }
  private numbers(t: Solved) { const a = B.arm[1]; return [0, 1, 2].map(k => t.numbers(a + k, qrel([0, 0, 0, 1], t.Q[parentOf[a + k]], t.Q[a + k]), [0, 0, 0])); }
  /** The ways in which the arm can hold the tool as the moment `m` of the action asks, tried from the joints `from`, and how far each misses it. */
  private ways(i: Intent, base: Pose, m: Float64Array, when: number, from: number[][][]) {
    const { trial: t, pose: p } = this, a = B.arm[1], hold = this.t, goal = this.goal.slice(), far = this.tool.reach, steady = t.steady, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), off = (o: number[], to: number[]) => Math.hypot(o[0] - to[0], o[1] - to[1], o[2] - to[2]);
    const hand = (z: number) => (o: number[]) => { const g = this.s.grip[1]; qrot(o, t.Q[B.hand[1]], [g[0], g[1], g[2] + z]); for (let k = 0; k < 3; k++) o[k] += t.at[B.hand[1]][k]; return o; };
    this.t = when;
    p.set(base);
    this.stand(p, i, m, this.bell());
    this.write(p, i, m, t, false);
    t.steady = false;
    t.solve(p);
    const c = this.centre(i, m, [0, 0, 0]), o = ARM[1], point = (az: number, up: number, l: number, from: number[]) => { const x = Math.sin(az) * l, z = Math.cos(az) * l; return [from[0] + x * cs + z * sn, from[1] + up, from[2] - x * sn + z * cs]; };
    const grip = point(m[o], m[o + 2] * this.arm, m[o + 1] * this.arm, c), end = point(m[o + 4], Math.sin(m[o + 5]) * far, Math.cos(m[o + 5]) * far, grip);
    if (when === this.hitAt) for (let k = 0; k < 3; k++) { grip[k] += this.fix[k]; end[k] = this.target![k]; }
    const ways = [this.numbers(t), ...from].map(from => {
      for (let k = 0; k < 3; k++) qmul(t.Q[a + k], t.Q[parentOf[a + k]], swingTwist([0, 0, 0, 1], from[k][0], from[k][1], from[k][2]));
      t.stack();
      for (let k = 0; k < 3; k++) { t.bend(a, end, hand(far), 12); t.bend(a, grip, hand(0), 5); }
      this.duck(0, t);
      return { to: this.numbers(t), near: this.space ? 40 * (this.clear([0, 0, 0], t) / this.arm) ** 2 : 0, miss: (off(hand(far)([0, 0, 0]), end) + off(hand(0)([0, 0, 0]), grip)) / this.arm };
    });
    t.steady = steady; this.t = hold; goal.forEach((x, k) => (this.goal[k] = x));
    return ways;
  }
  /** What the way from one pose of the arm to the next costs if it leads through the head: looked at halfway. */
  private between(u: number[][], w: number[][]) {
    const t = this.trial, a = B.arm[1], o = [0, 0, 0];
    for (let k = 0; k < 3; k++) qmul(t.Q[a + k], t.Q[parentOf[a + k]], swingTwist([0, 0, 0, 1], (u[k][0] + w[k][0]) / 2, (u[k][1] + w[k][1]) / 2, (u[k][2] + w[k][2]) / 2));
    t.stack();
    return 40 * (this.clear(o, t) / this.arm) ** 2;
  }
  /** At the beginning of a blow, from the joints of now: how the arm lands, and how it swings on. */
  arc(i: Intent, base: Pose, now: number[][]) {
    if (this.swung.length) return;
    const { at, trial } = this, n = at.indexOf(this.hitAt), m = new Float64Array(SIZE), Q = trial.Q.map(q => Array.from(q)), places = trial.at.map(p => Array.from(p)), plain = this.numbers(trial);
    type Way = { t: number; to: number[][]; cost: number; from?: Way };
    let ways: Way[] = this.ways(i, base, this.sample(this.hitAt, m), this.hitAt, [plain, now, ...around(plain)]).map(({ to, miss, near }) => ({ t: this.hitAt, to, cost: near + 4 * miss * miss + 0.1 * apart(to, now) + 0.1 * apart(to, plain) }));
    for (const t of [(at[n] + at[n + 1]) / 2, at[n + 1], (at[n + 1] + at[n + 2]) / 2, at[n + 2]])
      ways = this.ways(i, base, this.sample(t, m), t, [...ways.map(w => w.to), ...around(plain)]).map(({ to, miss }) => {
        const [from, cost] = ways.map(w => [w, w.cost + 0.25 * apart(to, w.to) + this.between(w.to, to)] as const).reduce((u, w) => (w[1] < u[1] ? w : u));
        return { t, to, from, cost: cost + miss * miss };
      }).sort((u, w) => u.cost - w.cost).slice(0, 5);
    for (let w: Way | undefined = ways[0]; w; w = w.from) this.swung.unshift(w);
    this.swung[0].to.forEach((j, k) => swingTwist(this.landing[k], j[0], j[1], j[2]));
    Q.forEach((q, b) => q.forEach((x, k) => (trial.Q[b][k] = x))); places.forEach((p, b) => p.forEach((x, k) => (trial.at[b][k] = x)));
  }
  /** Up over the head on the way down on somebody, where there is no time for more: the joints there, from those of now. */
  private up?: number[][];
  raised(i: Intent, base: Pose, now: number[][]) {
    if (this.name !== 'overhead' || this.hitAt >= SUDDEN) return;
    if (!this.up) {
      const m = this.row(actions.overhead.keys.find(k => k.at === 0.88)!), hit = this.landing.map((l, k) => this.trial.numbers(B.arm[1] + k, l, [0, 0, 0]));
      const cost = (w: { to: number[][]; miss: number; near: number }) => w.miss * w.miss + w.near + 0.25 * (apart(w.to, now) + apart(w.to, hit));
      this.up = this.ways(i, base, m, this.hitAt / 2, [hit, now, ...around(hit)]).reduce((u, w) => (cost(w) < cost(u) ? w : u)).to;
    }
    return this.up;
  }
  /** On its way past the head: writes the plan, looks how near the head it is and makes room, a few times over. */
  private pass(live: Pose, plan: Pose, i: Intent) {
    const { swivel, gripped, held, solved, aside } = this, a = swivel.slice(), b = gripped.slice(), c = held.map(h => h.slice()), o = [0, 0, 0];
    for (let k = 0; k < 3; k++) aside[k] *= 0.8;
    for (let n = 0; ; n++) {
      if (n) {
        plan.set(live);
        for (let k = 0; k < 2; k++) { swivel[k] = a[k]; gripped[k] = b[k]; c[k].forEach((x, m) => (held[k][m] = x)); }
      }
      this.write(plan, i);
      if (n === 8) return;
      solved.solve(plan);
      if (this.clear(o) < 0.002) return;
      for (let k = 0; k < 3; k++) aside[k] += o[k];
      atMost(aside, 0.3 * this.arm);
    }
  }
  /** The last ticks before the blow: writes the plan, looks where the tip really is and corrects that, a few times over. */
  land(live: Pose, plan: Pose, i: Intent) {
    if (this.name && this.what?.lead !== undefined) {
      this.write(plan, i);
      if (this.what.tip === 'none') kickLeg(plan, i, this.name, this.t, this.hitAt, this.target, this.leg);
      return;
    }
    const near = this.name && this.target && !this.palms && this.hitAt > 0 && !this.what!.held && this.what!.tip !== 'mouth' && this.t < this.hitAt + 1e-6 && this.t > this.hitAt - (this.meets ? 0.01 : 0.04);
    if (!near) {
      if (this.room && this.name && this.what!.grip !== 'gun') this.pass(live, plan, i);
      else this.write(plan, i);
      if (this.name && this.what!.tip === 'mouth' && this.target && this.hitAt > 0) this.snap(plan);
      return;
    }
    const { swivel, gripped, held, solved, fix, missed } = this, a = swivel.slice(), b = gripped.slice(), c = held.map(h => h.slice()), best = fix.slice(), most = 0.65 * this.arm;
    let least = Infinity, gain = 0.8;
    for (let k = 0; k < 3; k++) this.aside[k] *= 0.5;
    missed.fill(0);
    for (let n = 0; n < 8; n++) {
      if (n === 7) for (let k = 0; k < 3; k++) fix[k] = best[k];
      if (n) {
        plan.set(live);
        for (let k = 0; k < 2; k++) { swivel[k] = a[k]; gripped[k] = b[k]; c[k].forEach((x, m) => (held[k][m] = x)); }
      }
      this.write(plan, i);
      if (n === 7) return;
      solved.solve(plan);
      this.tip(solved, v);
      let off = 0, same = 0;
      for (let k = 0; k < 3; k++) { v[k] = this.target![k] - v[k]; off += v[k] * v[k]; same += v[k] * missed[k]; }
      if (off < least) { least = off; fix.forEach((x, k) => (best[k] = x)); }
      if (off < 2e-5) return;
      if (same < -1e-9) gain *= 0.5;
      for (let k = 0; k < 3; k++) { missed[k] = v[k]; fix[k] += v[k] * gain; }
      atMost(fix, most);
    }
  }
  /** Only the street has a live opponent. Studio blows already have their own approach. */
  private readonly plant: number[] = [];
  opponent = false;
  approach(plan: Pose, i: Intent) {
    if (!this.name || !this.opponent || !this.target) return;
    const kick = this.what?.tip === 'none', reach = this.name === 'knee' ? 0.29 : kick ? this.leg + 0.08 : this.arm + this.tool.reach + 0.04;
    if (this.what?.lead !== undefined) {
      // A stride can still be pointing across the blow. Turn from the
      // waist over the supporting foot, keeping the authored shoulder turn.
      const k = this.bell(), yaw = i.yaw + this.now[TURN];
      const chest = plan[P.belly + 2] + plan[P.chest + 2] - this.now[BACK + 2];
      plan[P.yaw] += wrap(yaw - plan[P.yaw] - (kick ? 0 : chest)) * k;
      plan[P.front] += wrap(i.yaw - plan[P.front]) * k;
    }
    advance(plan, i, this.target, this.leg, reach, this.t, this.hitAt, kick, this.plant);
    // A close first victim needs no step. The foot is already down
    // when the bat reaches a more distant victim later in the turn.
    if (this.orbit && !this.plant.length) this.plant.push(plan[P.leg[0]], plan[P.leg[0] + 2]);
  }
  /** A loose guard underneath the strike. The hands swing back to this
   * position between blows while the legs keep walking. */
  raise(p: Pose, weight: number) {
    if (this.name && this.what?.lead === undefined) return;
    for (const i of [0, 1]) {
      const a = P.arm[i], set = (k: number, v: number) => { p[k] += (v - p[k]) * weight; };
      set(a + A.swing, i ? 0.44 : 0.68);
      set(a + A.elbow, i ? 2.25 : 2);
      set(a + A.out, 0.22);
      set(a + A.twist, -0.26);
      set(a + A.wrist, 0);
      set(P.curl + i, 0.92);
    }
  }
  /** Keep the striking knuckles on course as the shoulder turns. */
  punch(s: Solved) {
    const a = this.what;
    if (!this.name || a?.lead === undefined || this.hitAt <= 0) return;
    // The guard belongs beside the moving jaw, even in a long step.
    for (const i of [0, 1]) {
      if (i === a.lead && a.tip === 'hands') continue;
      const h = B.hand[i], chin = [0, 0, 0], r = this.s.radius[B.head];
      qrot(chin, s.Q[B.head], [(i ? -1 : 1) * r * 1.18, r * 0.18, r * 1.47]);
      const palm = (o: number[]) => {
        qrot(o, s.Q[h], this.s.grip[i]);
        for (let c = 0; c < 3; c++) o[c] += s.at[h][c];
        return o;
      };
      const to = palm([0, 0, 0]).map((v, c) => v + (s.at[B.head][c] + chin[c] - v) * this.busy[i]);
      s.bend(B.arm[i], to, palm, 10);
    }
    if (!this.target || a.tip !== 'hands') return;
    const k = this.bell();
    if (k < 0.1) return;
    const to = this.tip(s, [0, 0, 0]).map((v, c) => v + (this.target![c] - v) * k);
    s.bend(B.arm[a.lead], to, o => this.tip(s, o));
  }
  ground = 0;
  /** How this figure stands when it does nothing: hip lower than straight legs would have it, trunk leant. */
  private low = 0;
  private tilt = 0;
  private tried = false;
  leg = 1;
  private readonly pose = new Float64Array(P.size);
  private authored(a: Action, o: number) {
    return this.row(a.keys.find(k => k.at === 1)!).subarray(o, o + 9);
  }
  /** Where the thing that hits is, in a solved pose. */
  tip(s: Solved, o: number[]) {
    const a = this.what;
    if (!a) return o;
    if (a.tip === 'mouth') {
      qrot(o, s.Q[3], [0, 0.045 * this.s.height, 0.075 * this.s.height]);
      for (let k = 0; k < 3; k++) o[k] += s.at[3][k];
      return o;
    }
    const grip = (i: number, out: number[]) => {
      qrot(out, s.Q[B.hand[i]], this.s.grip[i]);
      for (let k = 0; k < 3; k++) out[k] += s.at[B.hand[i]][k];
      return out;
    };
    if (a.lead !== undefined) return grip(a.lead, o);
    grip(a.left ? 0 : 1, o);
    if (a.tip === 'tool') {
      const t = this.tool;
      qrot(x, s.Q[B.hand[1]], a.grip === 'gun' ? [0, -t.reach, t.rise] : [0, 0, t.reach]);
      for (let k = 0; k < 3; k++) o[k] += x[k];
    } else if (a.grip !== 'claw') {
      grip(0, x);
      for (let k = 0; k < 3; k++) o[k] = (o[k] + x[k]) / 2;
    }
    return o;
  }
  /** Middle between the shoulders for a moment of the action. */
  private centre(i: Intent, k: Float64Array, o: number[]) {
    const { s, leg } = this, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), back = s.at[4][1] - s.at[0][1], lean = k[TURN + 1] + k[BACK] * 0.6 + this.lean * 0.75 * (k === this.now ? this.bell() : 1), fore = k[HIP + 2] * leg + Math.sin(lean) * back, side = k[HIP] * leg;
    const b = k === this.now ? this.bell() : 1, m = this.shift;
    o[0] = i.x + cs * side + sn * fore + m[0] * b; o[1] = m[1] * b + this.ground + s.at[0][1] + (k[HIP + 1] + (k === this.now ? this.leapt : 0)) * leg + Math.cos(lean) * back; o[2] = i.z - sn * side + cs * fore + m[2] * b;
    return o;
  }
  private readonly swivel = [0, 0];
  private readonly goal = [0, 0];
  private readonly gripped = [false, false];
  private readonly held = [[0, 0, 0, 1], [0, 0, 0, 1]];
  private readonly probe: Solved;
  /**
   * Turns the elbow about the line from shoulder to wrist, and the palm about a round handle, until the wrist can hold the hand
   * as wanted; not far from `pole`, and never suddenly. Writes the hand's turn into `hand` and the elbow's side into `pole`.
   */
  private elbow(n: number, grip: Vec, hand: number[], round: number[] | undefined, pole: number[], near: Solved, own: boolean) {
    const t = this.probe, b = B.arm[n], at = t.at[b], a = near.at[b], m = near.allows(b + 2), ms = limits[b], ax = [0, 0, 0], by = [0, 0, 0], w = [0, 0, 0], was = this.swivel[n], turned = [0, 0, 0, 1], spin = [0, 0, 0, 1], wrist = [0, 0, 0], first = hand.slice();
    for (let k = 0; k < 3; k++) at[k] = a[k];
    const set = (s: number, r: number) => {
      if (round) qmul(turned, qaxis(spin, round[0], round[1], round[2], r), first);
      else for (let k = 0; k < 4; k++) turned[k] = first[k];
      qrot(wrist, turned, this.s.grip[n]);
      for (let k = 0; k < 3; k++) { wrist[k] = grip[k] - wrist[k]; ax[k] = wrist[k] - a[k]; }
      const l = Math.hypot(ax[0], ax[1], ax[2]) || 1, c = Math.cos(s), sn = Math.sin(s);
      for (let k = 0; k < 3; k++) ax[k] /= l;
      const dot = (pole[0] * ax[0] + pole[1] * ax[1] + pole[2] * ax[2]) * (1 - c);
      cross(w, ax, pole);
      for (let k = 0; k < 3; k++) w[k] = pole[k] * c + w[k] * sn + ax[k] * dot;
    };
    // Towards the blow the arm turns the way the trial found.
    const sure = own ? this.bell() : 0, aimed = was + (this.goal[n] - was) * sure;
    const cost = (s: number, r: number) => {
      set(s, r);
      t.reach(b, wrist, this.s.upper, this.s.fore, w, true, 1);
      let e = 0;
      bendOf(by, t.Q[b + 1], turned);
      for (let k = 0; k < 3; k++) e += Math.max(0, m[2 * k] + 0.1 - by[k], by[k] - m[2 * k + 1] + 0.1) ** 2 + 0.01 * by[k] * by[k];
      bendOf(by, near.Q[2], t.Q[b]);
      for (let k = 0; k < 3; k++) e += 0.7 * Math.max(0, ms[2 * k] - by[k], by[k] - ms[2 * k + 1]) ** 2;
      return e + 0.02 * s * s + (own ? 0.05 * (1 - sure * 0.8) * (s - aimed) ** 2 + 0.02 * (1 - sure) * r * r : 0);
    };
    let s = was, r = 0, least = cost(s, r);
    // A palm knows no zero around a stick: from a new grip look all the way round first.
    if (round && !own) for (const c of [-2.4, -1.6, -0.8, 0.8, 1.6, 2.4]) { const e = cost(s, c); if (e < least) { least = e; r = c; } }
    // On the way back nothing has to be exact any more.
    const easy = own && this.t > this.hitAt + 0.1;
    for (const step of easy ? [0.2, 0.05] : own ? [0.35, 0.12, 0.04] : [0.4, 0.15, 0.05])
      for (let k = 0, found = true; k < (easy ? 2 : 4) && found; k++) {
        found = false;
        for (const [ds, dr] of round ? [[step, 0], [-step, 0], [0, step], [0, -step]] : [[step, 0], [-step, 0]]) {
          if (Math.abs(s + ds) > 2.4) continue;
          const e = cost(s + ds, r + dr);
          if (e < least - 1e-6) { least = e; s += ds; r += dr; found = true; }
        }
      }
    // An elbow swings over at the pace of an arm, or shoulder, forearm and hand flip with it; a shot is no reason to swing it at all.
    // What hits something has to land where it is meant to: there it holds only behind the blow, and not for the arm that swings a stick. The left hand on a stick only follows.
    const { grip: holds, tip } = this.what!, stick = holds === 'stick';
    if (own && (stick ? n === 0 || this.t > this.hitAt + 0.012 : tip === 'none' || holds === 'gun' || this.t > this.hitAt + 0.012)) { const most = this.recoiling ? 0.05 : 0.2; s = clamp(s, was - most, was + most); }
    if (own) { s = this.swivel[n] += (s - was) * (0.5 + 0.5 * sure); r *= 0.6 + 0.4 * sure; }
    else this.goal[n] = s;
    set(s, r);
    for (let k = 0; k < 3; k++) { pole[k] = w[k]; v[k] = wrist[k]; }
    for (let k = 0; k < 4; k++) hand[k] = turned[k];
    if (own) for (let k = 0; k < 4; k++) this.held[n][k] = hand[k];
  }
  private trunk(p: Pose, k: Float64Array, bell: number) {
    const a = this.what!;
    const more = this.lean * 0.6 * bell, shake = this.jolt(), stare = (k[TURN] + k[BACK + 2]) * -(a.stare ?? 0.85);
    p[P.belly] += k[BACK] * 0.45 + more * 0.5 + 0.02 * shake; p[P.chest] += k[BACK] * 0.55 + more * 0.5 + 0.03 * shake;
    // Looking at the opponent already, the head has nothing to make up for: turned back twice it would come round from behind.
    p[P.head] += clamp(stare, -1.15, 1.15) * p[P.headFree]; p[P.head + 1] += 0.07 * shake - more * (a.tip === 'mouth' ? (a.cling ? 0.9 : 0.15) : 0.6); p[P.head + 2] += 0.03 * shake; p[P.belly + 1] += k[BACK + 1] * 0.5; p[P.chest + 1] += k[BACK + 1] * 0.5; p[P.belly + 2] += k[BACK + 2] * 0.45; p[P.chest + 2] += k[BACK + 2] * 0.55;
    for (let c = 0; c < 3; c++) p[P.head + c] += k[HEAD + c];
    if (a.grip === 'gun' && this.kick[1] > 1e-3) {
      // Shoulders and back give way to the shot, the head stays on the target a moment longer.
      const r = this.kick[3] * this.kickBack;
      p[P.chest] -= 0.035 * r; p[P.belly] -= 0.015 * r; p[P.chest + 2] -= 0.03 * r; p[P.head + 1] += 0.04 * r;
      for (const o of P.arm) p[o + A.shrug] += 0.16 * this.kick[2] * this.kickBack;
    }
  }
  /** The paths are made for a head no wider than the shoulders: round a bigger one the stick makes a detour, eased in and out. */
  private around(g: number[], d: number[], near: Solved, own: boolean) {
    const c = qrot([0, 0, 0], near.Q[B.head], this.s.com[B.head]) as number[], h = near.at[B.head], r = this.s.radius[B.head] * 1.5, m = this.aside;
    for (let k = 0; k < 3; k++) c[k] += h[k];
    const t = clamp((c[0] - g[0]) * d[0] + (c[1] - g[1]) * d[1] + (c[2] - g[2]) * d[2], -0.05, this.tool.reach), n = [0, 1, 2].map(k => g[k] + d[k] * t - c[k]), l = Math.hypot(n[0], n[1], n[2]) || 1, w = Math.max(0, r - l);
    if (own) for (let k = 0; k < 3; k++) m[k] += ((n[k] / l) * w - m[k]) * 0.35;
    for (let k = 0; k < 3; k++) g[k] += m[k];
  }
  /** Lays the action over a pose. */
  write(p: Pose, i: Intent, k: Float64Array = this.now, near: Solved = this.solved, own = near === this.solved) {
    if (!this.name) return;
    const a = this.what!, { s, arm } = this, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), bell = this.bell();
    if (this.orbit) {
      // The torso leads the pivot. Ordinary walking limits its turn to
      // what it can do facing forward between two planted feet.
      p[P.yaw] = i.yaw + k[TURN];
      p[P.belly + 2] = p[P.chest + 2] = 0;
      p[P.front] = i.yaw;
    }
    this.trunk(p, k, bell);
    if (a.shrug) for (const n of [0, 1]) p[P.arm[n] + A.shrug] += a.shrug * k[ARM[n] + 3] * ease(0.2, 0.9, k[ARM[n] + 2]);
    const c = this.centre(i, k, e).slice(), up = this.kick[0];
    const clasp = this.clasp();
    const place = (o: number, out: number[]) => {
      const az = k[o], r = k[o + 1] * arm - (a.grip === 'gun' ? this.kick[2] * this.kickBack * 0.05 : 0), px = Math.sin(az) * r, pz = Math.cos(az) * r;
      out[0] = c[0] + px * cs + pz * sn; out[1] = c[1] + k[o + 2] * arm + (a.grip === 'gun' ? this.kick[2] * this.kickUp * 0.022 * arm : 0); out[2] = c[2] - px * sn + pz * cs;
      if ((a.tip === 'hands' && (a.lead === undefined || o === ARM[a.lead])) || a.tip === 'tool') for (let n = 0; n < 3; n++) out[n] += this.fix[n] * (this.free ? 1 : bell);
      // A fist stops on the ground.
      const n = o === ARM[0] ? 0 : 1, to = this.palms?.[n];
      if (to) for (let k = 0; k < 3; k++) out[k] += (to[k] - out[k]) * clasp;
      this.outside?.(n, out);
      if (a.lead !== undefined && o === ARM[a.lead] && a.tip === 'hands' && this.target) for (let n = 0; n < 3; n++) out[n] += (this.target[n] - out[n]) * bell;
      if (this.name === 'slam') out[1] = Math.max(out[1], this.ground + s.radius[B.hand[1]] * 1.1);
    };
    const way = (az: number, el: number, out: number[]) => {
      const h = Math.cos(el), px = Math.sin(az) * h, pz = Math.cos(az) * h;
      out[0] = px * cs + pz * sn; out[1] = Math.sin(el); out[2] = -px * sn + pz * cs;
    };
    const lay = (n: number, w: number, poleAz: number, poleEl: number) => {
      // `g` is the grip, `d` the way the tool or the hand points; forearm from where the elbow was.
      const o = P.arm[n], el = near.at[B.fore[n]], sd = n ? 1 : -1;
      for (let m = 0; m < 3; m++) f[m] = g[m] - el[m];
      const l = Math.hypot(f[0], f[1], f[2]) || 1;
      f[0] /= l; f[1] /= l; f[2] /= l;
      if (a.grip === 'stick') {
        for (let m = 0; m < 3; m++) { z[m] = d[m]; y[m] = -f[m]; }
        cross(x, y, z);
      } else if (a.grip === 'gun') {
        for (let m = 0; m < 3; m++) y[m] = -d[m];
        z[0] = 0; z[1] = 1; z[2] = 0;
        cross(x, y, z);
      } else if (a.grip === 'palm') {
        // Fingers up, palm ahead.
        for (let m = 0; m < 3; m++) x[m] = d[m] * sd;
        y[0] = -sn * -0.25; y[1] = -1; y[2] = -cs * -0.25;
      } else {
        // Mostly along the forearm: a wrist asked to point against it would not know which way round.
        const own2 = a.grip === 'fist' ? 0.3 : 0.45;
        for (let m = 0; m < 3; m++) y[m] = -d[m] * own2 - f[m] * (1 - own2);
        z[0] = cs * sd * 0.9; z[1] = 0.45; z[2] = -sn * sd * 0.9;
        cross(x, y, z);
      }
      let m = Math.hypot(x[0], x[1], x[2]);
      if (m < 0.05) {
        // Forearm and handle in one line say nothing about the hand's turn: it stays as it was, or the hand would let go for a moment.
        if (a.grip !== 'stick' || !this.gripped[n]) return;
        qrot(x, this.held[n], [1, 0, 0]);
        const along = x[0] * z[0] + x[1] * z[1] + x[2] * z[2];
        for (let c = 0; c < 3; c++) x[c] -= z[c] * along;
        m = Math.hypot(x[0], x[1], x[2]) || 1;
      }
      x[0] /= m; x[1] /= m; x[2] /= m;
      if (a.grip === 'stick') cross(y, z, x);
      else {
        cross(z, x, y);
        m = Math.hypot(z[0], z[1], z[2]) || 1;
        z[0] /= m; z[1] /= m; z[2] /= m;
        if (a.grip === 'palm') cross(y, z, x);
        else {
          m = Math.hypot(y[0], y[1], y[2]) || 1;
          y[0] /= m; y[1] /= m; y[2] /= m;
          cross(x, y, z);
        }
      }
      qbasis(q, x, y, z);
      if (a.grip === 'stick' && (p[o + A.reach] > 0 || this.gripped[n])) {
        // As it held the handle a moment ago, turned with the handle.
        qrot(y, this.held[n], [0, 0, 1]);
        qmul(q, qbetween(turn, y, d), this.held[n]);
      }
      if (own) this.gripped[n] = true;
      way(poleAz, poleEl, x);
      this.elbow(n, g, q, a.grip === 'stick' ? d : undefined, x, near, own);
      if (a.lead === n && a.tip === 'hands') { x[0] = -sd * cs * 0.24; x[1] = -1; x[2] = sd * sn * 0.24; }
      // Wrist, a hand's length behind the grip.
      for (let c2 = 0; c2 < 3; c2++) p[o + A.hand + c2] = v[c2];
      for (let c2 = 0; c2 < 4; c2++) p[o + A.turn + c2] = q[c2];
      for (let c2 = 0; c2 < 3; c2++) p[o + A.elbowTo + c2] = x[c2];
      p[o + A.reach] = w; p[o + A.hold] = w;
      p[P.curl + n] += ((a.curl ?? 1) - p[P.curl + n]) * w;
    };
    const rw = clamp(k[ARM[1] + 3], 0, 1), two = clamp(k[ARM[1] + TWO], 0, 1), lw = clamp(k[ARM[0] + 3], 0, 1);
    if (rw > 0.001) {
      place(ARM[1], g);
      way(k[ARM[1] + 4], k[ARM[1] + 5] + (a.grip === 'gun' ? up * this.kickUp * 0.055 : 0), d);
      if (this.room && a.grip !== 'gun') for (let n = 0; n < 3; n++) g[n] += this.aside[n];
      else if (this.detour && a.grip === 'stick') this.around(g, d, near, own);
      this.grips[1][0] = g[0]; this.grips[1][1] = g[1]; this.grips[1][2] = g[2];
      lay(1, rw, k[ARM[1] + 6], k[ARM[1] + 7]);
    }
    if (two > 0.001) {
      way(k[ARM[1] + 4], k[ARM[1] + 5] + (a.grip === 'gun' ? up * this.kickUp * 0.055 : 0), d);
      const b = this.grips[1], t = this.tool.second;
      if (a.grip === 'gun') {
        // The left hand closes around the right one, from its side and a little below.
        for (let m = 0; m < 3; m++) g[m] = b[m] + d[m] * 0.012 + (m === 1 ? -0.022 : m === 0 ? cs * 0.024 : -sn * 0.024);
        const dx = d[0], dz = d[2];
        d[0] = dx * 0.86 - cs * 0.5; d[2] = dz * 0.86 + sn * 0.5;
      } else for (let m = 0; m < 3; m++) g[m] = b[m] + d[m] * t;
      lay(0, two, 1.4, -1);
    } else if (lw > 0.001) {
      place(ARM[0], g);
      for (let n = 0; n < 3; n++) this.grips[0][n] = g[n];
      way(k[ARM[0] + 4], k[ARM[0] + 5], d);
      lay(0, lw, k[ARM[0] + 6], k[ARM[0] + 7]);
    }
  }
}
export { wrap, type Vec };
/** Seconds from the wish to the contact, metres it reaches ahead, speed it gives to what it hits (m/s, for one's own weight). */
export const blows: Partial<Record<ActionName, { hit: number; ahead: number; high: number; give: number }>> = {
  forehand: { hit: 0.2, ahead: 0.95, high: 0.72, give: 1.6 }, backhand: { hit: 0.2, ahead: 0.95, high: 0.72, give: 1.5 }, overhead: { hit: 0.3, ahead: 0.95, high: 0.85, give: 1.4 },
  shove: { hit: 0.24, ahead: 0.5, high: 0.7, give: 1.7 }, claw: { hit: 0.36, ahead: 0.6, high: 0.62, give: 1.1 }, bite: { hit: 0.42, ahead: 0.52, high: 0.72, give: 1 }, slam: { hit: 0.95, ahead: 1.25, high: 0.1, give: 4 },
  throw: { hit: 0.4, ahead: 3, high: 0.6, give: 0 }, roar: { hit: 0.9, ahead: 3, high: 0.6, give: 0 },
};
