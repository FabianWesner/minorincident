/** How the two zoo monkeys move on the gorilla's rig: crouched stance, bounds, falls and tail. Lengths are the gorilla's metres. */
import { Euler, Vector3 } from 'three';
import { apeGaits, pulse, type Bound, type Build, type Fall, type Pose } from './drawn-contact';

const tau = Math.PI * 2;
/** Metres of one bound; viewTraits.ts holds it at the monkey's size. */
const bound = 3.6;
/** Strides as in viewTraits.ts: 0.44 m walking. */
const walk = { travel: 0.496, duty: 0.62, lag: 0.5 };
const leaps: Record<string, Bound> = {
  run: { travel: 0.72, lag: 0.13, rear: 0.13, hop: 0.13, pitch: 0.2, sway: 0.04, nod: 0 },
  'infected-run': { travel: 0.72, lag: 0.2, rear: 0.16, hop: 0.12, pitch: 0.22, sway: 0.1, nod: 0.08 },
  // Short, uneven hops with a hanging head.
  'infected-frail': { travel: 0.6, lag: 0.32, rear: 0.26, hop: 0.05, pitch: 0.12, sway: 0.16, nod: -0.22 },
  // Throws itself from one side to the other.
  'infected-lurch': { travel: 0.68, lag: 0.27, rear: 0.2, hop: 0.09, pitch: 0.17, sway: 0.24, nod: -0.05 },
  // Both hands and both feet together, stretched out flat.
  'infected-sprint': { travel: 0.8, lag: 0.05, rear: 0.05, hop: 0.19, pitch: 0.3, sway: 0.02, nod: 0.05 },
};
/** Thrown off its feet onto its back, arms wide. */
const supine: Fall = {
  rear: 0.1,
  pitch: 2.65,
  laid: true,
  roll: 0.5,
  legs: [-1.2, -0.9],
  // Chin towards the chest: tipped back, the body would look beheaded from the feet.
  head: [-0.45, 0.35],
  arms: [
    [-0.35, 0.95],
    [0.3, 0.95],
  ],
  tail: [1.5, 1.4],
};
const onSide: Fall = {
  rear: 0.12,
  pitch: -0.3,
  roll: 1.3,
  legs: [0.35, -0.45],
  head: [-0.15, 0.2],
  arms: [
    [0.75, 0.35],
    [0.35, 0.75],
  ],
  tail: [0, 0],
};
const heap: Fall = {
  rear: 0,
  pitch: -0.62,
  roll: -0.15,
  legs: [-1.25, -1.05],
  head: [0.2, 0.7],
  arms: [
    [0.5, 0.85],
    [-0.35, 0.85],
  ],
  tail: [0, 1.2],
};
const prone: Fall = {
  rear: 0.22,
  pitch: -0.6,
  roll: 0.12,
  legs: [-1.0, -1.25],
  head: [0.2, -0.6],
  arms: [
    [0.9, 0.55],
    [0.2, 1.0],
  ],
  tail: [0, -1.2],
};
const blow = (t: number) => pulse(0.0, 0.42, 1, t);

function build(sick: boolean): Build {
  const crouch = sick ? 0.12 : 0.05;
  return {
    size: 0.55,
    gaits: {
      ...apeGaits,
      walk,
      shamble: walk,
      crawl: walk,
      ...Object.fromEntries(Object.entries(leaps).map(([name, { travel, lag }]) => [name, { travel, duty: travel / bound, lag }])),
    },
    bounds: leaps,
    falls: {
      'death-back': supine,
      'death-side': onSide,
      'death-crumple': heap,
      die: prone,
      knockdown: prone,
      flung: prone,
      'get-up': prone,
      'infection-collapse': heap,
      'infection-rise': heap,
    },
    crouch: () => crouch,
    trunk: (name, t) => {
      const hit = blow(t);
      if (name === 'hurt') return { pitch: 0.12 * hit, roll: 0.04 * hit, yaw: 0.1 * hit, nod: 0.05 * hit, look: 0.14 * hit };
      if (name === 'stagger-left' || name === 'stagger-right') {
        const sign = name === 'stagger-left' ? -1 : 1;
        return { pitch: -0.05 * hit, roll: 0.3 * sign * hit, yaw: 0.16 * sign * hit, nod: 0.06 * hit, look: -0.22 * sign * hit };
      }
      return undefined;
    },
    hand: (name, t, side): Pose | undefined => {
      if (!sick || !/^(infected-)?(idle|search)$/.test(name)) return undefined;
      // Crouched on its hind legs with both open hands reaching out, the left one higher; they grope in turn.
      const beat = t * tau + (side > 0 ? 1.9 : 0);
      return {
        target: new Vector3((side > 0 ? 0.78 : 0.88) + 0.05 * Math.sin(beat), (side > 0 ? 0.42 : 0.58) + 0.045 * Math.sin(beat - 1.1), side * ((side > 0 ? 0.48 : 0.58) + 0.035 * Math.cos(beat))),
        lift: 0.55 + 0.1 * Math.sin(beat + 0.6),
      };
    },
    tail: (name, t) => {
      const beat = t * tau;
      if (leaps[name]) return new Euler(0.12 * Math.sin(beat), 0.2 * Math.sin(beat - 0.8), 0.3 + 0.24 * Math.sin(beat + 0.9));
      if (name === 'hurt' || name.startsWith('stagger')) return new Euler(0, 0.35 * blow(t), -0.25 * blow(t));
      const slow = /idle|search/.test(name) ? 1 : 0.7;
      return new Euler(0.14 * slow * Math.sin(beat), 0.36 * slow * Math.sin(beat - 1.2), 0.12 * slow * Math.cos(beat - 0.4));
    },
  };
}
export const monkey = build(true),
  healthyMonkey = build(false);
