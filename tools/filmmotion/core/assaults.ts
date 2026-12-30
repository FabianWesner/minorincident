// How the infected go for somebody: whole-body poses like those of actions.ts, for the attacks the game chooses (crowd/street/attacks.ts).
// The hands and the mouth themselves are laid on the victim's skin (`Actor.palms`, `target`); written here is how the body gets them there.
import type { Action, Hand, Key } from './actions';

const both = (h: Hand): { r: Hand; l: Hand } => ({ r: flip(h), l: h });
const flip = (h: Hand): Hand => ({ ...h, az: -h.az, dir: h.dir && [-h.dir[0], h.dir[1]], pole: h.pole && [-h.pole[0], h.pole[1]] });
const minus = (v?: [number, number, number], c = [-1, 1, 1]) => v && (v.map((x, k) => x * c[k]) as [number, number, number]);
/** The same with the other hand. */
export const mirrored = (a: Action): Action => ({
  ...a, fore: [a.fore[1], a.fore[0]], left: !a.left,
  keys: a.keys.map((k): Key => ({
    at: k.at, hip: minus(k.hip), yaw: k.yaw && -k.yaw, pitch: k.pitch, roll: k.roll && -k.roll, back: minus(k.back, [1, -1, -1]), head: minus(k.head, [-1, 1, -1]),
    r: k.l && k.l !== 'two' ? flip(k.l) : undefined, l: k.r && flip(k.r),
  })),
});

/** Low from the side, the trunk thrown after it: whoever stumbles into somebody and tears at the hip. */
const swoop: Action = {
  grip: 'claw', tip: 'hands', after: 0.85, fore: [0.34, -0.26], wide: 1.3, curl: 0.3, jolt: 0.5, stare: 0.6, keys: [
    { at: 0.4, hip: [-0.05, -0.05, -0.1], yaw: -0.35, pitch: 0.05, roll: 0.12, back: [0.1, 0.22, -0.5], head: [0.1, -0.3, -0.2], r: { az: -1.7, rad: 0.85, h: -0.25, dir: [-1, 0.1], pole: [-2, 0] }, l: { az: 0.7, rad: 0.8, h: -0.35, dir: [0.1, 0.1], pole: [1.8, -0.8] } },
    { at: 0.7, hip: [-0.03, -0.12, -0.03], yaw: -0.25, pitch: 0.22, roll: 0.12, back: [0.22, 0.2, -0.55], head: [0, -0.55, -0.25], r: { az: -1.6, rad: 0.95, h: -0.42, dir: [-0.8, -0.2], pole: [-2, 0] }, l: { az: 0.8, rad: 0.85, h: -0.3, dir: [0.2, 0.1], pole: [1.8, -0.8] } },
    { at: 1, hip: [0.02, -0.22, 0.14], yaw: 0.3, pitch: 0.42, roll: -0.05, back: [0.36, -0.05, 0.3], head: [0, -0.8, 0.1], r: { az: -0.1, rad: 0.95, h: -0.5, dir: [0.3, -0.4], pole: [-1.4, -0.2] }, l: { az: 1.5, rad: 0.85, h: -0.2, dir: [1, 0.2], pole: [2.4, -0.5] } },
    { at: 1.16, hip: [0.04, -0.24, 0.16], yaw: 0.45, pitch: 0.46, roll: -0.1, back: [0.42, -0.14, 0.5], head: [0, -0.8, 0.2], r: { az: 0.45, rad: 0.85, h: -0.62, dir: [0.9, -0.6], pole: [-1, -0.4] }, l: { az: 1.9, rad: 0.85, h: -0.05, dir: [1.4, 0.3], pole: [2.6, -0.4] } },
    { at: 1.45, hip: [0.03, -0.15, 0.08], yaw: 0.25, pitch: 0.3, back: [0.34, -0.1, 0.3], head: [0, -0.5, 0.1], r: { az: 0.4, rad: 0.7, h: -0.8, dir: [0.4, -1], pole: [-1.2, -0.5] }, l: { az: 1.3, rad: 0.7, h: -0.5, dir: [0.8, -0.3], pole: [2.2, -0.6] } },
    { at: 2 },
  ],
};
export const assaults = {
  swoop,
  swoopL: mirrored(swoop),
  /** Both hands go out for the shoulders, close on them and drag at them, once this way and once that; then it is shaken loose. */
  seize: {
    grip: 'claw', tip: 'hands', after: 0.8, cling: 0.26, fore: [0.3, -0.24], wide: 1.15, curl: 0.55, jolt: 0.25, stare: 0, keys: [
      { at: 0.35, hip: [0, -0.04, -0.1], pitch: -0.06, back: [-0.1, 0.06, 0.1], head: [0, -0.2, 0.15], ...both({ az: 0.75, rad: 0.7, h: -0.1, dir: [0.2, 0.3], pole: [1.7, -0.7] }) },
      { at: 0.7, hip: [0, -0.05, -0.02], pitch: 0.04, back: [-0.12, 0.08, 0.06], head: [0, -0.35, 0.2], ...both({ az: 0.68, rad: 0.98, h: 0.12, dir: [0, 0.2], pole: [1.7, -0.6] }) },
      { at: 1, hip: [0, -0.07, 0.12], pitch: 0.16, back: [0.06, 0, 0], head: [0, -0.4, 0.1], ...both({ az: 0.36, rad: 0.98, h: 0.02, dir: [-0.3, 0], pole: [1.7, -0.7] }) },
      { at: 1.16, hip: [0.02, -0.09, 0.06], pitch: 0.1, roll: 0.05, back: [0.02, 0.06, 0.22], head: [0.1, -0.35, 0.25], ...both({ az: 0.36, rad: 0.9, h: 0, dir: [-0.3, 0], pole: [1.7, -0.8] }) },
      { at: 1.33, hip: [-0.02, -0.08, 0.07], pitch: 0.12, roll: -0.05, back: [0.05, -0.06, -0.22], head: [-0.1, -0.4, -0.2], ...both({ az: 0.36, rad: 0.9, h: 0, dir: [-0.3, 0], pole: [1.7, -0.8] }) },
      { at: 1.6, hip: [0, -0.04, -0.03], pitch: 0, back: [-0.05, 0, 0], head: [0, -0.2, 0], ...both({ az: 0.8, rad: 0.8, h: -0.25, dir: [0.3, 0.1], pole: [1.8, -0.8] }) },
      { at: 2 },
    ],
  },
  /** Seizes her low on the arms, then throws all of its weight into the palms. */
  thrust: {
    grip: 'claw', tip: 'hands', after: 0.7, cling: 0.07, fore: [0.34, -0.28], wide: 1.15, curl: 0.12, jolt: 0.6, stare: 0, keys: [
      { at: 0.42, hip: [0, -0.1, -0.14], pitch: 0.08, back: [0.12, 0, 0.08], head: [0, -0.35, 0.1], ...both({ az: 0.75, rad: 0.45, h: -0.2, dir: [0.1, 0.4], pole: [2, -0.6] }) },
      { at: 0.72, hip: [0, -0.14, -0.07], pitch: 0.16, back: [0.18, 0, 0.05], head: [0, -0.45, 0], ...both({ az: 0.65, rad: 0.45, h: -0.16, dir: [0, 0.4], pole: [2, -0.6] }) },
      { at: 1, hip: [0, -0.08, 0.15], pitch: 0.26, back: [0.16, 0, 0], head: [0, -0.6, 0], ...both({ az: 0.3, rad: 0.98, h: 0, dir: [0, 0.3], pole: [1.6, -0.8] }) },
      { at: 1.18, hip: [0, -0.08, 0.17], pitch: 0.34, back: [0.22, 0, 0], head: [0, -0.7, 0], ...both({ az: 0.32, rad: 1, h: 0.04, dir: [0, 0.3], pole: [1.6, -0.8] }) },
      { at: 1.45, hip: [0, -0.07, 0.1], pitch: 0.24, back: [0.2, 0.05, 0.08], head: [0, -0.4, 0.1], ...both({ az: 0.5, rad: 0.85, h: -0.3, dir: [0.1, 0], pole: [1.8, -0.8] }) },
      { at: 2 },
    ],
  },
  /** Takes hold with both hands, head thrown back, then the teeth go in; short shakes, and off again. */
  gnaw: {
    grip: 'claw', tip: 'mouth', after: 1, cling: 0.4, fore: [0.34, -0.22], curl: 0.5, jolt: 0.3, stare: 0, keys: [
      { at: 0.4, hip: [0, 0.01, -0.12], pitch: -0.14, back: [-0.26, 0.08, 0.12], head: [0, -0.5, 0.25], ...both({ az: 0.7, rad: 0.95, h: 0.05, dir: [0.1, 0.25], pole: [1.6, -1] }) },
      { at: 0.68, hip: [0, -0.01, -0.07], pitch: -0.12, back: [-0.32, 0.1, 0.16], head: [0, -0.72, 0.32], ...both({ az: 0.6, rad: 0.98, h: 0.02, dir: [-0.1, 0.1], pole: [1.6, -1] }) },
      { at: 1, hip: [0, 0.02, 0.14], pitch: 0, back: [-0.14, 0, 0], head: [0.1, -0.8, 0.34], ...both({ az: 0.6, rad: 0.8, h: -0.15, dir: [-0.5, 0], pole: [1.8, -0.9] }) },
      { at: 1.12, hip: [0, -0.03, 0.13], pitch: 0.05, back: [-0.06, 0.03, 0.1], head: [-0.2, -0.65, 0.34], ...both({ az: 0.6, rad: 0.8, h: -0.15, dir: [-0.5, 0], pole: [1.8, -0.9] }) },
      { at: 1.25, hip: [0, -0.03, 0.12], pitch: 0.06, back: [-0.05, -0.03, -0.12], head: [0.24, -0.62, -0.1], ...both({ az: 0.6, rad: 0.8, h: -0.15, dir: [-0.5, 0], pole: [1.8, -0.9] }) },
      { at: 1.38, hip: [0, -0.02, 0.12], pitch: 0.06, back: [-0.05, 0.03, 0.1], head: [-0.2, -0.62, 0.3], ...both({ az: 0.6, rad: 0.8, h: -0.15, dir: [-0.5, 0], pole: [1.8, -0.9] }) },
      { at: 1.6, hip: [0, -0.02, -0.08], pitch: -0.08, back: [-0.26, 0, 0], head: [0.1, -0.6, -0.1], ...both({ az: 0.95, rad: 0.84, h: -0.2, dir: [0.2, 0.3], pole: [1.8, -0.8] }) },
      { at: 2 },
    ],
  },
  /** Both arms high over the head, then down on the shoulders with the whole trunk; they slide off ahead of it. */
  hammer: {
    grip: 'claw', tip: 'hands', after: 0.9, cling: 0.05, fore: [0.22, -0.16], wide: 1.25, curl: 0.7, jolt: 1, stare: 0, keys: [
      { at: 0.3, hip: [0, -0.08, -0.05], pitch: 0.08, back: [0.18, 0, 0.1], head: [0, -0.25, 0], ...both({ az: 0.9, rad: 0.7, h: -0.1, dir: [0.2, 0.6], pole: [2, -0.3] }) },
      { at: 0.62, hip: [0, 0.02, -0.1], pitch: -0.14, back: [-0.3, 0.05, 0.08], head: [0, -0.15, 0.1], ...both({ az: 0.7, rad: 0.5, h: 0.84, dir: [0, 1.3], pole: [1.5, 0.4] }) },
      { at: 0.82, hip: [0, 0.03, -0.04], pitch: -0.12, back: [-0.32, 0, 0], head: [0, -0.2, 0], ...both({ az: 0.62, rad: 0.45, h: 0.92, dir: [0, 1.4], pole: [1.5, 0.5] }) },
      { at: 1, hip: [0, -0.08, 0.13], pitch: 0.24, back: [0.2, 0, 0], head: [0, -0.5, 0], ...both({ az: 0.3, rad: 0.92, h: 0.25, dir: [0, -0.3], pole: [1.7, 0.1] }) },
      { at: 1.16, hip: [0, -0.16, 0.14], pitch: 0.36, back: [0.4, 0, 0], head: [0, -0.6, 0], ...both({ az: 0.42, rad: 0.8, h: -0.35, dir: [0, -0.9], pole: [1.9, -0.1] }) },
      { at: 1.45, hip: [0.02, -0.12, 0.07], pitch: 0.24, back: [0.32, 0.06, 0.08], head: [0, -0.3, 0.1], ...both({ az: 0.6, rad: 0.7, h: -0.7, dir: [0, -1.1], pole: [2, -0.4] }) },
      { at: 2 },
    ],
  },
} satisfies Record<string, Action>;
