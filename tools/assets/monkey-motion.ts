/** How the two zoo monkeys move on the gorilla's rig: crouched stance, bounds, falls and tail. Lengths are the gorilla's metres. */
import { Euler, Vector3 } from 'three';
import { keyed, type Key } from '../../src/render/characters/knuckleArms';
import { apeGaits, pulse, type Bound, type Build, type Fall, type Pose } from './knuckle-walker';

const tau = Math.PI * 2;
/** Metres of one bound; viewTraits.ts holds it at the monkey's size. */
const bound = 3.6;
/** Strides as in viewTraits.ts: 0.44 m walking. */
const walk = { travel: 0.496, duty: 0.62, lag: 0.5, loose: 0.1, sway: 1.8 };
const leaps: Record<string, Bound> = {
  run: { travel: 0.72, lag: 0.13, rear: 0.13, hop: 0.13, pitch: 0.2, sway: 0.04, nod: 0 },
  'infected-run': { travel: 0.72, lag: 0.2, rear: 0.16, hop: 0.12, pitch: 0.24, sway: 0.12, nod: 0.12 },
  // Short, uneven hops: low, the chest dropped and the head hanging.
  'infected-frail': { travel: 0.56, lag: 0.36, rear: 0.3, hop: 0.03, pitch: 0.08, sway: 0.2, nod: -0.42, low: 0.07, lean: -0.16 },
  // Upright, throwing itself from one side to the other.
  'infected-lurch': { travel: 0.66, lag: 0.3, rear: 0.22, hop: 0.07, pitch: 0.12, sway: 0.4, nod: 0.02, low: -0.05, lean: 0.24 },
  // Both hands and both feet together, stretched out flat.
  'infected-sprint': { travel: 0.8, lag: 0.04, rear: 0.04, hop: 0.2, pitch: 0.36, sway: 0.02, nod: 0.16, low: 0.02, lean: -0.12 },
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
    [0.05, 1.0],
  ],
  tail: [1.5, 1.4],
};
const onSide: Fall = {
  rear: 0.12,
  pitch: -0.3,
  roll: 1.3,
  legs: [0.35, -0.45],
  head: [-0.15, 0.2],
  // The lower arm stretched out past the head in front of the chest, never behind the back; the upper one dropped before it.
  arms: [
    [0.15, 0.85],
    [0.85, -0.4],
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
    // Bent, so that the elbows reach the floor.
    [0.42, 0.52],
    [-0.3, 0.62],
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
    [0.66, 0.4],
    [0.14, 0.7],
  ],
  tail: [0, -1.2],
};
/** Shot dead it drops harder: turned to the other side, one arm thrown forward, one leg drawn up. */
const dropped: Fall = {
  ...prone,
  roll: -0.22,
  legs: [-0.7, -1.4],
  head: [0.2, 0.7],
  arms: [
    [0.3, 0.72],
    [0.85, 0.3],
  ],
  tail: [0, 1.2],
};
const blow = (t: number) => pulse(0.0, 0.34, 1, t);
/** The sick one's idle: a level back on standing hind legs, the head raised over it. */
const prowl = { pitch: -0.2, nod: 0.2 };

/** Right wrist of the blow: raised in front of the shoulder, so the forearm stands up instead of pointing at the viewer. */
const cocked: readonly Key[] = [
  [0, 0.516, 0.25, 0.649],
  [0.55, 0.78, 1.1, 0.98],
  [1, 0.5, 1.92, 0.96],
];
const strike: readonly Key[] = [
  [0, 0.5, 1.92, 0.96],
  [0.15, 0.95, 1.3, 0.8],
  [0.32, 1.02, 0.28, 0.36],
  [0.5, 0.86, 0.28, -0.02],
  [0.74, 0.62, 0.4, 0.4],
  [1, 0.516, 0.25, 0.649],
];

function build(sick: boolean): Build {
  return {
    size: 0.55,
    gaits: {
      ...apeGaits,
      walk,
      // Rolling from side to side with the head low, the hands thrown forward.
      shamble: { ...walk, loose: 0.17, sway: 3, hang: -0.14 },
      crawl: walk,
      ...Object.fromEntries(Object.entries(leaps).map(([name, { travel, lag }]) => [name, { travel, duty: travel / bound, lag }])),
    },
    bounds: leaps,
    falls: {
      // The healthy one's tail comes down where that arm would lie.
      'death-back': sick ? supine : { ...supine, arms: [supine.arms[0], [0.3, 0.95]] },
      'death-side': onSide,
      'death-crumple': heap,
      die: dropped,
      knockdown: prone,
      flung: prone,
      'get-up': prone,
      'infection-collapse': heap,
      'infection-rise': heap,
    },
    crouch: name => (sick ? (/^stagger|^hurt/.test(name) ? 0.05 : -0.02) : 0.05),
    trunk: (name, t) => {
      const hit = blow(t);
      if (name === 'hurt') return { pitch: 0.3 * hit, roll: 0.1 * hit, yaw: 0.2 * hit, nod: -0.34 * hit, look: 0.3 * hit };
      if (name === 'stagger-left' || name === 'stagger-right') {
        const sign = name === 'stagger-left' ? -1 : 1;
        return { pitch: 0.1 * hit, roll: 0.5 * sign * hit, yaw: 0.3 * sign * hit, nod: -0.12 * hit, look: -0.42 * sign * hit };
      }
      if (sick && /^(infected-)?(idle|search)$/.test(name)) {
        const beat = t * tau,
          search = name.endsWith('search');
        return {
          pitch: prowl.pitch + 0.035 * Math.sin(beat),
          roll: 0.03 * Math.sin(beat + 1.1),
          yaw: (search ? 0.12 : 0.03) * Math.sin(beat),
          nod: prowl.nod + 0.05 * Math.sin(beat - 0.7),
          look: (search ? 0.4 : 0.09) * Math.sin(beat - 0.3),
        };
      }
      return undefined;
    },
    hand: (name, t, side): Pose | undefined => {
      // The blow lifts the hand on the far side, and it catches itself again.
      const flail = name === 'hurt' ? 1 : name === 'stagger-left' ? 1 : name === 'stagger-right' ? -1 : 0;
      if (flail) {
        const hit = blow(t),
          near = side === flail;
        return {
          target: new Vector3(0.516 + (near ? 0.12 : -0.1) * hit, 0.25 + (near ? 0.52 : 0.0) * hit, side * (0.649 + (near ? 0.24 : 0.1) * hit)),
          lift: near ? 0.7 * hit : 0,
        };
      }
      // The striking arm goes up and out with the open hand high above the shoulder.
      if (side > 0 && (name === 'windup' || name === 'swing')) {
        const target = new Vector3();
        keyed(name === 'windup' ? cocked : strike, t, 1, target);
        return { target, lift: Math.max(0, Math.min(1, (target.y - 0.3) / 0.6)) };
      }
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
      // Leaning aside, the curl shows beside the head.
      return new Euler(0.2 + 0.14 * slow * Math.sin(beat), 0.36 * slow * Math.sin(beat - 1.2), 0.12 * slow * Math.cos(beat - 0.4));
    },
  };
}
export const monkey = build(true),
  healthyMonkey = build(false);
