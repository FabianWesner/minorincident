// Small personal things people do while they wait: a tug at a strap, a nod that ends in a jerk. Each is a short line of poses
// laid over the standing figure; the physics below never notices.
import { clamp, ease, follow, mix, qaxis, qbasis, qmul, qrot } from './math';
import { A, L, P, type Pose, type Solved } from './pose';
import { B, type Skeleton } from './skeleton';

type Arm = {
  /** 0: the arm hangs as it did. */
  w?: number; swing?: number; out?: number; twist?: number; elbow?: number; roll?: number; wrist?: number; curl?: number; shrug?: number;
  /** The wrist at a place seen from the chest joint, metres: to its own side, up, ahead; and where the elbow points. */
  to?: [number, number, number]; pole?: [number, number, number];
  /** The wrist at a place of the own body, whatever its size: the other cuff, the thigh of its side above the knee, the front of the belly, or the top of the head. */
  on?: 'cuff' | 'thigh' | 'belly' | 'crown';
};
type Key = {
  t: number;
  /** Hip: left, up, ahead (shares of the leg); trunk; back: forward, side, turn; head: turn, nod, tilt. */
  hip?: [number, number, number]; yaw?: number; pitch?: number; roll?: number; back?: [number, number, number]; head?: [number, number, number];
  l?: Arm; r?: Arm;
  /** A foot off its place: outward, up, ahead (shares of the leg), toes down (angle). */
  lf?: Foot; rf?: Foot;
  /** All of it off the ground, share of the leg. */
  hop?: number;
};
type Foot = [number, number, number, number];
const arms = (a: Arm) => ({ l: a, r: a });
const over: Arm = { on: 'crown', pole: [0.5, 0.7, 0.6], curl: 0.12, wrist: 0.3, shrug: 0.4 };
const covered = { hip: [0, -0.74, -0.08] as [number, number, number], pitch: 0.36, back: [0.9, 0, 0] as [number, number, number], head: [0, 0.34, 0] as [number, number, number], ...arms(over) };
/** The part of `hide` that repeats: it begins and ends covered. */
const held = [0.45, 6.15];
export const habits = {
  /** Down behind something, arms over the head; now and then a look over the edge, once to each side. Held between `held` until it is let go. */
  hide: [
    { t: 0.2, hip: [0, -0.2, -0.02], pitch: 0.12, back: [0.4, 0, 0], head: [0, 0.2, 0], ...arms({ swing: 1.2, out: 0.5, elbow: 1.6, twist: -0.3, curl: 0.3, shrug: 0.25 }) },
    { t: 0.45, ...covered },
    { t: 1.5, ...covered, back: [1, 0, 0.05], head: [0.1, 0.36, 0.06] },
    { t: 2.3, ...covered },
    { t: 2.7, hip: [0, -0.5, -0.05], pitch: 0.2, back: [0.36, 0, 0.12], head: [0.3, -0.3, 0], l: { ...over, w: 0.98 }, r: { on: 'thigh', pole: [0.8, -0.3, -0.4], curl: 0.35, shrug: 0.25 } },
    { t: 3.4, hip: [0, -0.5, -0.05], pitch: 0.2, back: [0.36, 0, 0.2], head: [0.62, -0.28, 0.05], l: { ...over, w: 0.98 }, r: { on: 'thigh', pole: [0.8, -0.3, -0.4], curl: 0.35, shrug: 0.25 } },
    { t: 3.65, ...covered },
    { t: 4.9, ...covered, back: [1, 0, -0.05], head: [-0.1, 0.36, -0.06] },
    { t: 5.3, hip: [0, -0.5, -0.05], pitch: 0.2, back: [0.36, 0, -0.12], head: [-0.3, -0.3, 0], r: { ...over, w: 0.98 }, l: { on: 'thigh', pole: [0.8, -0.3, -0.4], curl: 0.35, shrug: 0.25 } },
    { t: 5.9, hip: [0, -0.5, -0.05], pitch: 0.2, back: [0.36, 0, -0.2], head: [-0.62, -0.28, -0.05], r: { ...over, w: 0.98 }, l: { on: 'thigh', pole: [0.8, -0.3, -0.4], curl: 0.35, shrug: 0.25 } },
    { t: 6.15, ...covered },
    { t: 6.8 },
  ],
  /** Thumb under the strap, a hitch of the shoulders, the bag sits again. */
  strap: [
    { t: 0.45, back: [0.03, 0, 0.05], head: [0.12, 0.2, 0.08], r: { to: [0.098, 0.0, 0.11], pole: [0.75, -0.8, 0.05], curl: 0.7, wrist: 0.5, roll: 0.4 } },
    { t: 0.62, hip: [0, -0.02, 0], back: [0.1, 0, 0.06], head: [0.12, 0.22, 0.08], r: { to: [0.098, -0.015, 0.112], pole: [0.75, -0.8, 0.05], curl: 0.8, wrist: 0.5, roll: 0.4, shrug: -0.05 }, l: { w: 0, shrug: -0.05 } },
    { t: 0.8, hip: [0, 0.012, 0], back: [-0.08, 0, -0.04], head: [0.05, 0, 0.1], r: { to: [0.098, 0.035, 0.108], pole: [0.8, -0.6, 0.05], curl: 0.85, wrist: 0.5, roll: 0.4, shrug: 0.3 }, l: { w: 0, shrug: 0.26 } },
    { t: 1.05, back: [0.02, 0, -0.02], head: [-0.1, -0.03, 0], r: { to: [0.098, 0.0, 0.11], pole: [0.75, -0.8, 0.05], curl: 0.75, wrist: 0.5, roll: 0.4, shrug: 0 }, l: { w: 0, shrug: 0 } },
    { t: 1.75, back: [0.01, 0, -0.03], head: [-0.25, -0.04, -0.05], r: { to: [0.098, -0.005, 0.11], pole: [0.75, -0.8, 0.05], curl: 0.6, wrist: 0.5, roll: 0.4 } },
    { t: 2.35 },
  ],
  /** Over the shoulder: eyes and head first, then the trunk; a second look that makes sure. */
  behind: [
    { t: 0.16, head: [0.45, -0.05, 0.05] },
    { t: 0.42, hip: [0.02, -0.02, 0], yaw: 0.16, back: [0.06, 0.05, 0.62], head: [0.95, 0.02, 0.12], l: { swing: -0.3, out: 0.4, elbow: 0.75, twist: -0.2, curl: 0.4 }, r: { swing: 0.25, out: 0.28, elbow: 0.9, twist: -0.5, curl: 0.4 } },
    { t: 1.0, hip: [0.02, -0.02, 0], yaw: 0.16, back: [0.06, 0.05, 0.66], head: [1, -0.03, 0.08], l: { swing: -0.3, out: 0.4, elbow: 0.75, twist: -0.2, curl: 0.4 }, r: { swing: 0.25, out: 0.28, elbow: 0.9, twist: -0.5, curl: 0.4 } },
    { t: 1.3, back: [0.02, 0, 0.1], head: [0.1, 0.05, 0] },
    { t: 1.5, back: [0.03, 0, 0.3], head: [0.65, 0, 0.1] },
    { t: 1.8, back: [0.03, 0, 0.28], head: [0.62, 0, 0.08] },
    { t: 2.35 },
  ],
  /** Hands on the hips, chest out, a long look at the place. */
  akimbo: [
    { t: 0.55, back: [-0.08, 0, 0], head: [-0.2, -0.04, 0.06], ...arms({ swing: -0.32, out: 0.92, twist: -1.15, elbow: 1.5, roll: 0.3, wrist: 0.1, curl: 0.85, shrug: 0.06 }) },
    { t: 1.6, back: [-0.09, 0, 0.05], head: [0.35, -0.06, 0.08], ...arms({ swing: -0.32, out: 0.94, twist: -1.15, elbow: 1.52, roll: 0.3, wrist: 0.1, curl: 0.85, shrug: 0.03 }) },
    { t: 2.9, back: [-0.07, 0, -0.05], head: [-0.4, -0.04, -0.03], ...arms({ swing: -0.32, out: 0.92, twist: -1.15, elbow: 1.5, roll: 0.3, wrist: 0.1, curl: 0.85, shrug: 0.05 }) },
    { t: 3.6 },
  ],
  /** Up on the toes and down again, arms loose: too much spring to stand still. */
  bounce: [
    { t: 0.18, hip: [0, -0.05, 0], back: [0.06, 0, 0], head: [0, -0.04, 0], ...arms({ swing: -0.25, out: 0.28, elbow: 0.55, twist: -0.1, curl: 0.4 }) },
    { t: 0.4, hip: [0, 0.012, 0], back: [-0.06, 0, 0.05], ...arms({ swing: 0.4, out: 0.22, elbow: 0.95, twist: -0.3, curl: 0.45, shrug: 0.1 }) },
    { t: 0.62, hip: [0, -0.045, 0], back: [0.06, 0, 0.02], ...arms({ swing: -0.15, out: 0.28, elbow: 0.7, twist: -0.1, curl: 0.4 }) },
    { t: 0.84, hip: [0, 0.01, 0], back: [-0.05, 0, -0.05], ...arms({ swing: 0.3, out: 0.22, elbow: 0.85, twist: -0.3, curl: 0.45, shrug: 0.08 }) },
    { t: 1.1, hip: [0, -0.02, 0], back: [0.02, 0, 0] },
    { t: 1.4 },
  ],
  /** Rubs the beard, the other arm under the elbow, and is not sure. */
  beard: [
    { t: 0.5, back: [0.06, 0.05, 0.06], head: [0.15, 0.12, 0.16], r: { to: [0.065, 0.05, 0.185], pole: [0.5, -0.9, 0.1], curl: 0.5, wrist: 0.35, shrug: 0.05 }, l: { swing: 0.42, out: 0.16, twist: -1.05, elbow: 1.6, roll: -0.2, wrist: 0.1, curl: 0.5 } },
    { t: 0.8, back: [0.06, 0.05, 0.06], head: [0.12, 0.14, 0.18], r: { to: [0.06, 0.03, 0.19], pole: [0.5, -0.9, 0.1], curl: 0.75, wrist: 0.45, shrug: 0.05 }, l: { swing: 0.42, out: 0.16, twist: -1.05, elbow: 1.6, roll: -0.2, wrist: 0.1, curl: 0.5 } },
    { t: 1.1, back: [0.06, 0.05, 0.06], head: [0.15, 0.1, 0.16], r: { to: [0.065, 0.055, 0.185], pole: [0.5, -0.9, 0.1], curl: 0.45, wrist: 0.35, shrug: 0.05 }, l: { swing: 0.42, out: 0.16, twist: -1.05, elbow: 1.6, roll: -0.2, wrist: 0.1, curl: 0.5 } },
    { t: 1.4, back: [0.06, 0.05, 0.02], head: [-0.2, 0.14, 0.1], r: { to: [0.06, 0.03, 0.19], pole: [0.5, -0.9, 0.1], curl: 0.75, wrist: 0.45, shrug: 0.05 }, l: { swing: 0.42, out: 0.16, twist: -1.05, elbow: 1.6, roll: -0.2, wrist: 0.1, curl: 0.5 } },
    { t: 2.3, back: [0.04, 0.05, -0.05], head: [-0.4, -0.02, 0.08], r: { to: [0.065, 0.045, 0.185], pole: [0.5, -0.9, 0.1], curl: 0.55, wrist: 0.35, shrug: 0.05 }, l: { swing: 0.42, out: 0.16, twist: -1.05, elbow: 1.6, roll: -0.2, wrist: 0.1, curl: 0.5 } },
    { t: 3.0 },
  ],
  /** A noise: everything pulls together, hands up, then slowly lets go again. */
  startle: [
    { t: 0.09, hip: [0, -0.05, -0.03], pitch: 0.06, back: [0.12, 0, -0.2], head: [-0.7, 0, 0.05], ...arms({ swing: 0.55, out: 0.28, twist: -0.55, elbow: 1.95, roll: -0.2, wrist: -0.2, curl: 0.5, shrug: 0.34 }) },
    { t: 0.6, hip: [0, -0.05, -0.03], pitch: 0.06, back: [0.12, 0, -0.25], head: [-0.8, -0.03, 0.05], ...arms({ swing: 0.5, out: 0.26, twist: -0.55, elbow: 1.95, roll: -0.2, wrist: -0.15, curl: 0.55, shrug: 0.32 }) },
    { t: 0.8, hip: [0, -0.045, -0.02], pitch: 0.05, back: [0.12, 0, 0.2], head: [0.75, -0.03, 0], ...arms({ swing: 0.5, out: 0.26, twist: -0.6, elbow: 1.9, roll: -0.2, wrist: -0.1, curl: 0.55, shrug: 0.3 }) },
    { t: 1.35, hip: [0, -0.03, -0.01], back: [0.1, 0, 0.18], head: [0.7, 0, 0], ...arms({ swing: 0.4, out: 0.22, twist: -0.65, elbow: 1.75, roll: -0.1, wrist: 0, curl: 0.5, shrug: 0.2 }) },
    { t: 2.0, back: [0.12, 0, 0], head: [0, 0.2, 0], ...arms({ swing: 0.15, out: 0.2, twist: -0.4, elbow: 0.8, curl: 0.4, shrug: -0.06 }) },
    { t: 2.5 },
  ],
  /** Looks at a watch that he may not even wear. */
  watch: [
    { t: 0.4, back: [0.08, 0, -0.08], head: [0.2, 0.42, 0.08], l: { swing: 0.62, out: 0.12, twist: -0.75, elbow: 1.65, roll: 0.9, wrist: 0.1, curl: 0.55 }, r: { swing: 0.42, out: 0.14, twist: -0.8, elbow: 1.5, roll: 0, wrist: 0.1, curl: 0.5 } },
    { t: 1.0, back: [0.1, 0, -0.08], head: [0.2, 0.46, 0.08], l: { swing: 0.64, out: 0.12, twist: -0.75, elbow: 1.68, roll: 0.95, wrist: 0.1, curl: 0.55 }, r: { swing: 0.44, out: 0.14, twist: -0.85, elbow: 1.52, roll: 0.1, wrist: 0.1, curl: 0.5 } },
    { t: 1.25, back: [0, 0, 0.05], head: [-0.5, -0.05, 0], l: { swing: 0.45, out: 0.14, twist: -0.6, elbow: 1.3, roll: 0.5, wrist: 0.1, curl: 0.5 }, r: { swing: 0.3, out: 0.16, twist: -0.6, elbow: 1.1, curl: 0.45 } },
    { t: 1.9 },
  ],
  /** Falls asleep on its feet, tips over slowly, and is torn awake again. */
  nod: [
    { t: 1.1, hip: [0, -0.02, 0.01], pitch: 0.05, back: [0.2, 0.04, 0], head: [0.05, 0.3, 0.12] },
    { t: 1.35, hip: [0, -0.02, 0.01], pitch: 0.05, back: [0.18, 0.04, 0], head: [0.05, 0.22, 0.12] },
    { t: 2.7, hip: [0.02, -0.075, 0.03], pitch: 0.16, back: [0.5, 0.14, 0.05], head: [0.1, 0.72, 0.3], ...arms({ w: 0.8, swing: 0.42, out: 0.1, twist: -0.1, elbow: 0.12, curl: 0.12, shrug: -0.1 }) },
    { t: 3.0, hip: [0.02, -0.09, 0.03], pitch: 0.19, back: [0.56, 0.16, 0.05], head: [0.1, 0.78, 0.32], ...arms({ w: 0.8, swing: 0.45, out: 0.1, twist: -0.1, elbow: 0.12, curl: 0.12, shrug: -0.1 }) },
    { t: 3.12, hip: [-0.02, 0.0, -0.04], pitch: -0.08, back: [-0.25, -0.14, -0.15], head: [-0.35, -0.55, -0.25], l: { swing: 0.35, out: 0.65, elbow: 1.3, twist: -0.2, wrist: -0.4, curl: 0.05, shrug: 0.25 }, r: { swing: -0.15, out: 0.5, elbow: 1.0, twist: 0.1, wrist: -0.4, curl: 0.05, shrug: 0.2 } },
    { t: 3.3, hip: [-0.01, -0.02, -0.02], pitch: -0.02, back: [-0.05, -0.05, 0.1], head: [0.35, -0.3, 0.1], l: { swing: 0.2, out: 0.4, elbow: 0.9, twist: -0.2, curl: 0.2, shrug: 0.1 }, r: { swing: 0, out: 0.35, elbow: 0.7, curl: 0.2, shrug: 0.1 } },
    { t: 4.2 },
  ],
  /** Hangs over to one side and swings back as if on a string. */
  reel: [
    { t: 0.9, hip: [0.05, -0.02, 0.02], roll: -0.08, back: [0.1, -0.26, 0.15], head: [0.1, 0.1, -0.35] },
    { t: 1.9, hip: [-0.05, -0.03, 0.03], roll: 0.1, back: [0.2, 0.3, -0.2], head: [-0.2, 0.2, 0.4], ...arms({ w: 0.6, swing: 0.3, out: 0.24, elbow: 0.3, curl: 0.15 }) },
    { t: 2.7, hip: [0.02, 0, -0.02], roll: -0.03, back: [-0.08, -0.12, 0.05], head: [0.15, -0.2, -0.15] },
    { t: 3.4 },
  ],
  /** A twitch that starts in one shoulder and runs into the neck. */
  twitch: [
    { t: 0.07, back: [-0.05, 0.12, 0.12], head: [0.3, -0.1, 0.35], l: { swing: 0.3, out: 0.35, elbow: 1.05, wrist: 0.6, curl: 0.5, shrug: 0.35 } },
    { t: 0.17, back: [0.02, -0.05, -0.06], head: [-0.2, 0, -0.15], l: { swing: 0.2, out: 0.25, elbow: 0.6, wrist: 0.1, curl: 0.2, shrug: 0 } },
    { t: 0.26, back: [-0.03, 0.08, 0.08], head: [0.25, -0.05, 0.3], l: { swing: 0.28, out: 0.3, elbow: 0.9, wrist: 0.5, curl: 0.45, shrug: 0.25 } },
    { t: 0.6, back: [0.02, 0, 0], head: [0, 0.05, 0.05] },
    { t: 1.0 },
  ],
  /** Scuffs at the ground with one toe, eyes down on it, and sends a pebble off. */
  kick: [
    { t: 0.35, hip: [0.05, -0.02, 0], roll: 0.03, back: [0.1, 0.03, 0.12], head: [-0.1, 0.5, 0.1], ...arms({ swing: -0.35, out: 0.22, elbow: 0.35, twist: 0.3, curl: 0.5 }), rf: [0, 0.05, -0.16, 0.5] },
    { t: 0.62, hip: [0.05, -0.02, 0], roll: 0.03, back: [0.12, 0.03, -0.1], head: [-0.05, 0.52, 0.1], ...arms({ swing: -0.4, out: 0.2, elbow: 0.35, twist: 0.3, curl: 0.5 }), rf: [0, 0.02, 0.16, 0.1] },
    { t: 0.95, hip: [0.05, -0.02, 0], roll: 0.03, back: [0.1, 0.03, 0.14], head: [-0.12, 0.5, 0.14], ...arms({ swing: -0.35, out: 0.22, elbow: 0.35, twist: 0.3, curl: 0.5 }), rf: [0, 0.07, -0.24, 0.7] },
    { t: 1.12, hip: [0.05, 0.01, -0.03], roll: 0.03, pitch: -0.06, back: [-0.05, 0.05, -0.25], head: [0, 0.2, 0.1], l: { swing: 0.6, out: 0.4, elbow: 0.6, curl: 0.4 }, r: { swing: -0.6, out: 0.5, elbow: 0.4, curl: 0.4 }, rf: [0, 0.2, 0.42, -0.25] },
    { t: 1.4, hip: [0.05, -0.01, -0.01], roll: 0.03, back: [-0.02, 0.05, -0.12], head: [0.1, -0.05, 0.15], l: { swing: 0.2, out: 0.3, elbow: 0.5, curl: 0.4 }, r: { swing: -0.2, out: 0.36, elbow: 0.4, curl: 0.4 }, rf: [0, 0.09, 0.12, 0] },
    { t: 1.65, back: [0, 0, 0], head: [0.2, -0.1, 0.15], ...arms({ swing: 0, out: 0.24, elbow: 0.4, curl: 0.4 }) },
    { t: 2.0 },
  ],
  /** Everything is worth a look: up at the sky with the whole body, then far round to the other side. */
  gaze: [
    { t: 0.35, hip: [0.03, 0.012, -0.02], back: [-0.2, 0.05, 0.25], head: [0.4, -0.5, 0.2], ...arms({ swing: -0.35, out: 0.35, elbow: 0.25, curl: 0.3 }) },
    { t: 1.0, hip: [0.03, 0.014, -0.02], back: [-0.22, 0.05, 0.1], head: [0.05, -0.58, 0.28], ...arms({ swing: -0.4, out: 0.38, elbow: 0.22, curl: 0.3 }) },
    { t: 1.3, hip: [-0.03, -0.02, 0], yaw: -0.15, back: [0.08, -0.05, -0.55], head: [-0.8, 0.05, -0.12], l: { swing: 0.45, out: 0.2, elbow: 0.7, curl: 0.4 }, r: { swing: -0.4, out: 0.35, elbow: 0.5, curl: 0.4 } },
    { t: 1.85, hip: [-0.04, -0.02, 0], yaw: -0.15, back: [0.12, -0.08, -0.58], head: [-0.85, 0.15, -0.25], l: { swing: 0.4, out: 0.2, elbow: 0.75, curl: 0.4 }, r: { swing: -0.4, out: 0.35, elbow: 0.5, curl: 0.4 } },
    { t: 2.3 },
  ],
  /** Two jumps on the spot, the second one higher, arms up. */
  hop: [
    { t: 0.2, hip: [0, -0.12, -0.02], pitch: 0.08, back: [0.16, 0, 0], head: [0, -0.15, 0], ...arms({ swing: -0.6, out: 0.25, elbow: 0.4, curl: 0.5 }) },
    { t: 0.3, hip: [0, 0, 0], hop: 0.02, back: [-0.04, 0, 0], ...arms({ swing: 0.5, out: 0.35, elbow: 0.6, curl: 0.4 }), lf: [0, 0, 0, 0.45], rf: [0, 0, 0, 0.45] },
    { t: 0.42, hop: 0.14, back: [-0.05, 0, 0.06], head: [0, 0.05, 0.06], ...arms({ swing: 0.9, out: 0.5, elbow: 0.8, curl: 0.4, shrug: 0.15 }), lf: [0, 0.05, 0, 0.5], rf: [0, 0.08, -0.03, 0.55] },
    { t: 0.55, hip: [0, -0.01, 0], hop: 0.01, ...arms({ swing: 0.5, out: 0.45, elbow: 0.7, curl: 0.4 }), lf: [0, 0, 0, 0.15], rf: [0, 0, 0, 0.15] },
    { t: 0.68, hip: [0, -0.15, -0.02], pitch: 0.1, back: [0.2, 0, -0.05], head: [0, -0.18, 0], ...arms({ swing: -0.7, out: 0.3, elbow: 0.4, curl: 0.5 }) },
    { t: 0.8, hop: 0.02, back: [-0.06, 0, 0], ...arms({ swing: 0.8, out: 0.6, elbow: 0.5, curl: 0.3 }), lf: [0, 0, 0, 0.45], rf: [0, 0, 0, 0.45] },
    { t: 0.95, hop: 0.24, back: [-0.12, 0, 0], head: [0, -0.15, -0.06], ...arms({ swing: 1.5, out: 1.1, elbow: 0.45, curl: 0.15, shrug: 0.3 }), lf: [0.02, 0.1, -0.05, 0.6], rf: [0.02, 0.07, -0.02, 0.5] },
    { t: 1.11, hip: [0, -0.01, 0], hop: 0.01, ...arms({ swing: 1.0, out: 0.9, elbow: 0.5, curl: 0.3 }), lf: [0, 0, 0, 0.15], rf: [0, 0, 0, 0.15] },
    { t: 1.25, hip: [0, -0.13, -0.01], pitch: 0.08, back: [0.16, 0, 0.05], head: [0.1, -0.1, 0], ...arms({ swing: 0.1, out: 0.45, elbow: 0.4, curl: 0.4 }) },
    { t: 1.5, hip: [0, 0.005, 0], back: [-0.03, 0, 0], ...arms({ swing: 0, out: 0.28, elbow: 0.4, curl: 0.4 }) },
    { t: 1.75 },
  ],
  /** Tugs at the own cuff and turns from side to side meanwhile. */
  sleeve: [
    { t: 0.4, hip: [0.03, -0.01, 0], back: [0.08, 0, 0.15], head: [0.2, 0.4, 0.12], l: { swing: 0.55, out: 0.12, twist: -0.5, elbow: 1.35, curl: 0.75 }, r: { on: 'cuff', pole: [0.8, -0.6, 0], curl: 0.75 } },
    { t: 0.8, hip: [-0.03, -0.01, 0], back: [0.06, 0, -0.2], head: [0.15, 0.38, -0.05], l: { swing: 0.4, out: 0.16, twist: -0.4, elbow: 1.15, curl: 0.8, shrug: 0.15 }, r: { on: 'cuff', pole: [0.8, -0.6, 0], curl: 0.8 } },
    { t: 1.2, hip: [0.03, -0.01, 0], back: [0.08, 0, 0.18], head: [0.2, 0.36, 0.14], l: { swing: 0.6, out: 0.12, twist: -0.5, elbow: 1.4, curl: 0.75 }, r: { on: 'cuff', pole: [0.8, -0.6, 0], curl: 0.75 } },
    { t: 1.6, hip: [-0.03, -0.01, 0], back: [0.04, 0, -0.15], head: [-0.5, -0.1, 0.1], l: { swing: 0.42, out: 0.16, twist: -0.4, elbow: 1.2, curl: 0.8, shrug: 0.1 }, r: { on: 'cuff', pole: [0.8, -0.6, 0], curl: 0.8 } },
    { t: 2.1 },
  ],
  /** Swings the arms around the trunk, left, right, left, for no reason. */
  dangle: [
    { t: 0.28, hip: [0.02, -0.02, 0], back: [0.03, 0, 0.5], head: [-0.2, 0, 0.1], l: { swing: -0.35, out: 0.4, elbow: 0.25, curl: 0.2 }, r: { swing: 0.55, out: 0.15, twist: -0.4, elbow: 0.6, curl: 0.2 } },
    { t: 0.66, hip: [-0.02, -0.02, 0], back: [0.03, 0, -0.55], head: [0.2, 0, -0.1], r: { swing: -0.35, out: 0.4, elbow: 0.25, curl: 0.2 }, l: { swing: 0.55, out: 0.15, twist: -0.4, elbow: 0.6, curl: 0.2 } },
    { t: 1.04, hip: [0.02, -0.02, 0], back: [0.03, 0, 0.6], head: [-0.25, -0.1, 0.15], l: { swing: -0.4, out: 0.5, elbow: 0.2, curl: 0.2 }, r: { swing: 0.6, out: 0.15, twist: -0.4, elbow: 0.6, curl: 0.2 } },
    { t: 1.4, hip: [-0.02, -0.02, 0], back: [0.03, 0, -0.3], head: [0.1, 0, 0], r: { swing: -0.2, out: 0.3, elbow: 0.25, curl: 0.2 }, l: { swing: 0.3, out: 0.18, elbow: 0.4, curl: 0.2 } },
    { t: 1.75 },
  ],
  /** Both hands on the belly, a look around, two pats. Whoever has one cannot put them on the hips. */
  belly: [
    { t: 0.6, hip: [0.02, 0, 0.02], back: [-0.08, 0, 0], head: [-0.15, 0, 0.04], ...arms({ on: 'belly', pole: [0.9, -0.5, -0.1], roll: 0.6, wrist: -0.6, curl: 0.2 }) },
    { t: 1.6, hip: [-0.02, 0, 0.02], back: [-0.1, 0, 0.05], head: [0.35, -0.04, 0.05], ...arms({ on: 'belly', pole: [0.9, -0.5, -0.1], roll: 0.6, wrist: -0.6, curl: 0.2 }) },
    { t: 1.78, back: [-0.08, 0, 0.05], head: [0.35, 0, 0.05], ...arms({ on: 'belly', pole: [0.9, -0.4, -0.1], roll: 0.6, wrist: -0.1, curl: 0.1 }) },
    { t: 1.92, back: [-0.09, 0, 0.05], head: [0.33, 0, 0.05], ...arms({ on: 'belly', pole: [0.9, -0.5, -0.1], roll: 0.6, wrist: -0.6, curl: 0.2 }) },
    { t: 2.1, back: [-0.08, 0, 0.04], head: [0.3, 0, 0.05], ...arms({ on: 'belly', pole: [0.9, -0.4, -0.1], roll: 0.6, wrist: -0.1, curl: 0.1 }) },
    { t: 2.25, back: [-0.09, 0, 0.02], head: [0.2, 0, 0.03], ...arms({ on: 'belly', pole: [0.9, -0.5, -0.1], roll: 0.6, wrist: -0.6, curl: 0.2 }) },
    { t: 3.6, hip: [0.02, 0, 0.02], back: [-0.08, 0, -0.05], head: [-0.4, -0.03, -0.03], ...arms({ on: 'belly', pole: [0.9, -0.5, -0.1], roll: 0.6, wrist: -0.6, curl: 0.25 }) },
    { t: 4.4 },
  ],
  /** Out of breath: bent over, both hands on the thighs, the back goes up and down; then slowly upright again. */
  pant: [
    { t: 0.55, hip: [0, -0.13, -0.1], pitch: 0.24, back: [0.55, 0, 0], head: [0, -0.1, 0], ...arms({ on: 'thigh', pole: [0.8, -0.1, -0.5], roll: 1.1, swing: 0.7, out: 0.25, elbow: 0.3, twist: 0, curl: 0.2, wrist: 0.3 }) },
    ...[0, 1, 2, 3].flatMap(n => [
      { t: 1 + n * 0.8, hip: [0, -0.125, -0.1], pitch: 0.24, back: [0.48, 0, 0], head: [0, -0.22, 0], ...arms({ on: 'thigh', pole: [0.8, -0.1, -0.5], roll: 1.1, swing: 0.7, out: 0.25, elbow: 0.34, twist: 0, curl: 0.2, wrist: 0.3, shrug: 0.2 }) },
      { t: 1.35 + n * 0.8, hip: [0, -0.14, -0.1], pitch: 0.25, back: [0.6, 0, 0], head: [0, -0.06, 0], ...arms({ on: 'thigh', pole: [0.8, -0.1, -0.5], roll: 1.1, swing: 0.7, out: 0.25, elbow: 0.26, twist: 0, curl: 0.2, wrist: 0.3, shrug: -0.04 }) },
    ] satisfies Key[]),
    { t: 4.6, hip: [0, 0, 0], back: [-0.06, 0, 0], head: [0.1, -0.2, 0], ...arms({ swing: 0.1, out: 0.3, elbow: 0.3 }) },
    { t: 5.4 },
  ],
  /** The whole chest fills, stands high, and falls together again. */
  heave: [
    { t: 1.1, hip: [0, 0.03, -0.02], pitch: -0.04, back: [-0.28, 0, 0], head: [0, -0.2, 0], ...arms({ swing: -0.22, out: 0.52, elbow: 0.5, twist: -0.3, curl: 0.55, shrug: 0.3 }) },
    { t: 1.45, hip: [0, 0.032, -0.02], pitch: -0.04, back: [-0.3, 0, 0], head: [0, -0.22, 0], ...arms({ swing: -0.22, out: 0.54, elbow: 0.5, twist: -0.3, curl: 0.6, shrug: 0.32 }) },
    { t: 1.9, hip: [0, -0.05, 0.02], pitch: 0.07, back: [0.24, 0, 0], head: [0, 0.28, 0], ...arms({ swing: 0.38, out: 0.24, elbow: 0.4, twist: -0.2, curl: 0.35, shrug: -0.1 }) },
    { t: 2.5, hip: [0, -0.035, 0.01], pitch: 0.05, back: [0.16, 0, 0], head: [0, 0.14, 0], ...arms({ swing: 0.32, out: 0.24, elbow: 0.42, twist: -0.2, curl: 0.35, shrug: -0.06 }) },
    { t: 3.3 },
  ],
  /** One shoulder, the other shoulder, the neck cracks. */
  roll: [
    { t: 0.5, roll: 0.03, back: [-0.04, 0.12, 0.2], head: [-0.1, 0, -0.18], l: { swing: 0.25, out: 0.35, elbow: 0.8, twist: -0.2, curl: 0.8, shrug: 0.36 } },
    { t: 0.85, back: [-0.12, 0.02, 0.3], head: [-0.1, 0, -0.05], l: { swing: -0.35, out: 0.4, elbow: 0.7, twist: 0, curl: 0.8, shrug: 0.1 } },
    { t: 1.3, roll: -0.03, back: [-0.04, -0.12, -0.2], head: [0.1, 0, 0.18], r: { swing: 0.25, out: 0.35, elbow: 0.8, twist: -0.2, curl: 0.8, shrug: 0.36 } },
    { t: 1.65, back: [-0.12, -0.02, -0.3], head: [0.1, 0, 0.05], r: { swing: -0.35, out: 0.4, elbow: 0.7, twist: 0, curl: 0.8, shrug: 0.1 } },
    { t: 2.1, back: [0, 0, 0], head: [0, -0.1, 0.5] },
    { t: 2.22, back: [0, 0, 0], head: [0, -0.1, 0.62] },
    { t: 2.8 },
  ],
  /** Sinks forward, not below the belt, lets the fists swing between the knees, and comes up with a grunt. */
  knuckles: [
    { t: 1.0, hip: [0, -0.07, 0], pitch: 0.1, back: [0.2, 0.04, 0.1], head: [0.15, -0.35, 0], ...arms({ swing: 0.95, out: 0.2, twist: -0.1, elbow: 0.12, wrist: 0.25, curl: 0.75, shrug: -0.1 }) },
    { t: 1.8, hip: [0.02, -0.075, 0], pitch: 0.1, back: [0.21, -0.05, -0.16], head: [-0.3, -0.35, 0.05], ...arms({ swing: 0.82, out: 0.24, twist: -0.1, elbow: 0.14, wrist: 0.35, curl: 0.75, shrug: -0.1 }) },
    { t: 2.6, hip: [-0.02, -0.075, 0], pitch: 0.1, back: [0.21, 0.05, 0.16], head: [0.3, -0.35, -0.05], ...arms({ swing: 1.0, out: 0.22, twist: -0.1, elbow: 0.12, wrist: 0.25, curl: 0.75, shrug: -0.1 }) },
    { t: 3.3, hip: [0, 0.01, -0.02], pitch: -0.02, back: [-0.12, 0, 0], head: [0, -0.2, 0], ...arms({ swing: -0.1, out: 0.4, elbow: 0.55, twist: -0.2, curl: 0.6, shrug: 0.15 }) },
    { t: 4.0 },
  ],
} satisfies Record<string, Key[]>;
export type HabitName = keyof typeof habits;

const ARM = [14, 30], W = 0, REACH = 9, FEET = [46, 50], HOP = 54, CUFF = 55, THIGH = 57, BELLY = 59, CROWN = 61, SIZE = 63, v = [0, 0, 0], turn = [0, 0, 0, 1];
const angles = ['swing', 'out', 'twist', 'elbow', 'roll', 'wrist', 'curl'] as const;
function row(k: Key, mirror: boolean) {
  const r = new Float64Array(SIZE), m = mirror ? -1 : 1, hip = k.hip ?? [0, 0, 0], back = k.back ?? [0, 0, 0], head = k.head ?? [0, 0, 0];
  r.set([hip[0] * m, hip[1], hip[2], (k.yaw ?? 0) * m, k.pitch ?? 0, (k.roll ?? 0) * m, back[0], back[1] * m, back[2] * m, head[0] * m, head[1], head[2] * m]);
  r[HOP] = k.hop ?? 0;
  r.set((mirror ? k.rf : k.lf) ?? [0, 0, 0, 0], FEET[0]); r.set((mirror ? k.lf : k.rf) ?? [0, 0, 0, 0], FEET[1]);
  const put = (o: number, a?: Arm) => {
    if (!a) return;
    if (a.on) { r[{ cuff: CUFF, thigh: THIGH, belly: BELLY, crown: CROWN }[a.on] + (o === ARM[0] ? 0 : 1)] = 1; r[o + REACH] = 1; r.set(a.pole ?? [0.6, -0.8, -0.2], o + 13); }
    r[o + W] = a.w ?? 1;
    angles.forEach((n, i) => (r[o + 1 + i] = a[n] ?? (n === 'elbow' ? 0.3 : n === 'curl' ? 0.35 : n === 'roll' ? -0.3 : 0)));
    r[o + 8] = a.shrug ?? 0;
    if (a.to) { r[o + REACH] = 1; r.set(a.to, o + 10); r.set(a.pole ?? [0.6, -0.8, -0.2], o + 13); }
  };
  put(ARM[0], mirror ? k.r : k.l); put(ARM[1], mirror ? k.l : k.r);
  return r;
}
/** Can the arms reach the top of the own head: 1 easily, 0 only the temples? */
export const handy = (s: Skeleton) => 1 - ease(0.75, 1.15, Math.hypot(s.offset[B.arm[0]][0], s.offset[B.head][1] + s.com[B.head][1] + 0.9 * s.radius[B.head] - s.offset[B.arm[0]][1]) / (s.upper + s.fore));
/** Where hand `a` lies on the own head, seen from its joint: `top` 1 on the crown, 0 at the temple. */
function crownAt(o: number[], s: Skeleton, a: number, top: number) {
  const c = s.com[B.head], r = s.radius[B.head], side = a ? -1 : 1;
  o[0] = c[0] + side * r * mix(0.85, 0.42, top); o[1] = c[1] + r * mix(-0.2, 0.88, top); o[2] = c[2] + r * mix(0.7, -0.2, top);
  return o;
}
/** The same place in the world, no further from the shoulder than a bent arm reaches. */
export function onHead(o: number[], at: Solved, a: number, top: number) {
  const { s } = at, from = at.at[B.arm[a]];
  qrot(o, at.Q[B.head], crownAt(o, s, a, top));
  for (let c = 0; c < 3; c++) o[c] += at.at[B.head][c] - from[c];
  const far = Math.min(1, (0.88 * (s.upper + s.fore)) / Math.hypot(o[0], o[1], o[2]));
  for (let c = 0; c < 3; c++) o[c] = from[c] + o[c] * far;
  return o;
}
/**
 * Short arms, big head: palms over the ears, fingers up on the hair, laid on the head as it really is (`shell`), never pulled through it.
 * The place is the highest one that short arms reach within the limits of their shoulders. Writes the wrist to `o` and how the hand lies to `lie`.
 */
function onEar(o: number[], lie: number[], at: Solved, a: number) {
  const { s } = at, h = B.head, P = s.shell[h], palm = s.radius[B.hand[a]], root = at.at[h], sg = a ? -1 : 1, box = [0, 1, 2].map(c => { let low = 9, high = -9; for (let i = c; i < P.length; i += 3) { low = Math.min(low, P[i]); high = Math.max(high, P[i]); } return [(low + high) / 2, ((high - low) / 2) * 0.94]; });
  // On the outline: the place, straight out of it, and up along it.
  const d = [sg * 0.77, -0.3, 0.64], r = 1 / Math.hypot(...d.map((x, c) => x / box[c][1])), on = d.map((x, c) => box[c][0] + x * r), n = d.map((x, c) => (x * r) / box[c][1] ** 2), nl = Math.hypot(...n), out = n.map(x => x / nl);
  const along = out[1], t = [-out[0] * along, 1 - along * along, -out[2] * along], tl = Math.hypot(...t), rise = t.map(x => x / tl);
  const place = qrot([0, 0, 0], at.Q[h], on.map((x, c) => x + out[c] * palm * 1.2 - rise[c] * palm * 0.9));
  for (let c = 0; c < 3; c++) o[c] = root[c] + place[c];
  const X = qrot([0, 0, 0], at.Q[h], out.map(x => x * sg)), Y = qrot([0, 0, 0], at.Q[h], rise.map(x => -x));
  qbasis(lie, X, Y, [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]]);
}
/** Plays one habit after the other over a standing pose. */
export class Habit {
  name?: HabitName;
  t = 0;
  private at: number[] = [];
  private rows: Float64Array[] = [];
  private slope: Float64Array[] = [];
  readonly now = new Float64Array(SIZE);
  private strength = 0;
  /** Has it both hands free? */
  start(name: HabitName, mirror: boolean, pace = 1) {
    this.name = name; this.t = 0;
    const list: Key[] = habits[name];
    this.at = [0, ...list.map(k => k.t * pace)];
    this.rows = [new Float64Array(SIZE), ...list.map(k => row(k, mirror))];
    // An arm that is not in use waits in its first or last place; only its weight fades.
    for (const o of ARM) {
      const own = (r: Float64Array) => r[o] > 0, first = this.rows.findIndex(own), last = this.rows.map(own).lastIndexOf(true);
      if (first < 0) continue;
      let from = first;
      this.rows.forEach((r, i) => {
        if (own(r)) return void (from = i);
        const s = this.rows[i < first ? first : i > last ? last : from];
        for (let c = 1; c < 16; c++) if (c !== 8) r[o + c] = s[o + c];
        for (const c of [CUFF, THIGH, BELLY, CROWN]) r[c + ARM.indexOf(o)] = s[c + ARM.indexOf(o)];
      });
    }
    const { rows, at } = this;
    this.slope = rows.map((r, i) => {
      const o = new Float64Array(SIZE), a = rows[i - 1], b = rows[i + 1];
      if (a && b)
        for (let c = 0; c < SIZE; c++) {
          const p = (r[c] - a[c]) / (at[i] - at[i - 1]), n = (b[c] - r[c]) / (at[i + 1] - at[i]);
          if (p * n > 0) o[c] = (2 * p * n) / (p + n);
        }
      return o;
    });
  }
  /** `on` false: something more important is going on, it breaks off. `hands`: how free each hand is. */
  step(dt: number, on: boolean) {
    if (!this.name) return false;
    const hides = this.name === 'hide';
    this.t += dt;
    if (hides && this.t > held[1]) this.t -= held[1] - held[0];
    this.strength += ((on ? 1 : 0) - this.strength) * follow(on ? 14 : hides ? 5 : 9, dt);
    if (this.t >= this.at.at(-1)! || (!on && this.strength < 0.02)) return (this.name = undefined), (this.strength = 0), false;
    const { at, rows, slope, now } = this;
    let i = 0;
    while (i < at.length - 2 && this.t > at[i + 1]) i++;
    const h = at[i + 1] - at[i], u = clamp((this.t - at[i]) / h, 0, 1), u2 = u * u, u3 = u2 * u, w0 = 2 * u3 - 3 * u2 + 1, w1 = 3 * u2 - 2 * u3, d0 = (u3 - 2 * u2 + u) * h, d1 = (u3 - u2) * h;
    for (let c = 0; c < SIZE; c++) now[c] = rows[i][c] * w0 + rows[i + 1][c] * w1 + slope[i][c] * d0 + slope[i + 1][c] * d1;
    return true;
  }
  write(p: Pose, yaw: number, leg: number, last: Solved, busy: number) {
    if (!this.name) return;
    const k = this.now, s = this.strength, sn = Math.sin(yaw), cs = Math.cos(yaw);
    p[P.hip] += (cs * k[0] + sn * k[2]) * leg * s; p[P.hip + 1] += k[1] * leg * s; p[P.hip + 2] += (cs * k[2] - sn * k[0]) * leg * s;
    for (let c = 0; c < 3; c++) { p[P.yaw + c] += k[3 + c] * s; p[P.belly + c] += k[6 + c] * 0.45 * s; p[P.chest + c] += k[6 + c] * 0.55 * s; p[P.head + c] += k[9 + c] * s; }
    for (const a of [0, 1]) {
      const o = P.arm[a], r = ARM[a], side = a ? -1 : 1, free = a ? 1 - busy : 1, w = clamp(k[r], 0, 1) * s * free;
      p[o + A.shrug] += k[r + 8] * s * free;
      if (w < 1e-3) continue;
      const into = [A.swing, A.out, A.twist, A.elbow, A.roll, A.wrist];
      for (let c = 0; c < 6; c++) p[o + into[c]] = mix(p[o + into[c]], k[r + 1 + c], w);
      p[P.curl + a] = mix(p[P.curl + a], k[r + 7], w);
      if (k[r + REACH] < 0.01) continue;
      // From the chest as it was a tick ago: it hardly moves.
      v[0] = k[r + 10] * side; v[1] = k[r + 11]; v[2] = k[r + 12];
      qrot(v, last.Q[2], v);
      for (let c = 0; c < 3; c++) p[o + A.hand + c] = last.at[2][c] + v[c];
      const cuff = clamp(k[CUFF + a], 0, 1), thigh = clamp(k[THIGH + a], 0, 1), belly = clamp(k[BELLY + a], 0, 1), crown = clamp(k[CROWN + a], 0, 1), { s: body } = last;
      if (cuff > 0) {
        const f = B.fore[1 - a], h = B.hand[1 - a];
        for (let c = 0; c < 3; c++) p[o + A.hand + c] = mix(p[o + A.hand + c], mix(last.at[f][c], last.at[h][c], 0.9) + (c === 1 ? body.radius[h] : 0), cuff);
      }
      if (belly > 0) {
        // The palm on its upper front, the fingers towards the middle.
        v[0] = side * (body.belly[0] * 0.55); v[1] = body.belly[1]; v[2] = body.belly[2] + body.radius[B.hand[a]] * 0.3;
        qrot(v, last.Q[B.belly], v);
        for (let c = 0; c < 3; c++) p[o + A.hand + c] = mix(p[o + A.hand + c], last.at[B.belly][c] + v[c], belly);
      }
      if (crown > 0) {
        // On top of the head; arms too short for a big head cover its temples.
        if (handy(body) < 0.5) {
          onEar(v, turn, last, a);
          p.set(turn, o + A.turn);
          p[o + A.hold] = Math.max(p[o + A.hold], crown * w);
        } else onHead(v, last, a, handy(body));
        for (let c = 0; c < 3; c++) p[o + A.hand + c] = mix(p[o + A.hand + c], v[c], crown);
        if (handy(body) < 0.5) {
          // On its way up and down round the jaw, not through it.
          const round = 4 * crown * (1 - crown) * 2 * body.radius[B.hand[a]];
          qrot(v, turn, [side, 0, 0]);
          for (let c = 0; c < 3; c++) p[o + A.hand + c] += v[c] * round;
        }
      }
      if (thigh > 0) {
        // On the front of the thigh, above the knee.
        const l = B.leg[a], up = body.radius[l] * 0.95;
        for (let c = 0; c < 3; c++) p[o + A.hand + c] = mix(p[o + A.hand + c], mix(last.at[l][c], last.at[l + 1][c], 0.62) + (c === 1 ? up * 0.35 : (c ? cs : sn) * up), thigh);
      }
      v[0] = k[r + 13] * side; v[1] = k[r + 14]; v[2] = k[r + 15];
      qrot(v, last.Q[2], v);
      for (let c = 0; c < 3; c++) p[o + A.elbowTo + c] = v[c];
      p[o + A.reach] = ease(0, 1, w * k[r + REACH]);
    }
  }
  /** After the legs stand: a foot that plays, and a jump; `leap`: one of somebody who has no time for a habit. */
  feet(p: Pose, yaw: number, leg: number, foot: Skeleton, leap = 0) {
    if (!this.name && !leap) return;
    const k = this.now, s = this.strength, sn = Math.sin(yaw), cs = Math.cos(yaw), hop = (Math.max(0, k[HOP]) * s + leap) * leg;
    p[P.hip + 1] += hop;
    for (const a of [0, 1]) {
      const o = P.leg[a], f = FEET[a], pitch = k[f + 3] * s + 2.6 * leap, over = foot.ankle - foot.ballHeight, turned = Math.max(0, pitch);
      // Toes down, the heel comes up over the ball: the toes do not go into the ground.
      const rise = foot.ball * Math.sin(turned) - over * (1 - Math.cos(turned)), high = Math.max(0, k[f + 1]) * leg * s + hop;
      // In a jump a foot goes its own way only once its toes are off the ground.
      const off = k[HOP] > 0 ? ease(0, 0.06, (high - rise) / leg) * s : s, out = k[f] * (a ? -1 : 1) * leg * off, ahead = k[f + 2] * leg * off + foot.ball * (1 - Math.cos(turned)) + over * Math.sin(turned);
      p[o + L.ankle] += cs * out + sn * ahead; p[o + L.ankle + 1] += Math.max(high, rise); p[o + L.ankle + 2] += cs * ahead - sn * out;
      if (Math.abs(pitch) > 1e-4) { const t = p.subarray(o + L.turn, o + L.turn + 4); qmul(t, t, qaxis(turn, 1, 0, 0, pitch)); }
    }
  }
}
