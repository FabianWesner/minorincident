import type { BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { premultiplyRow } from '../skinnedCrowd';
import { supportHeight } from './animalRecovery';
import { BirdRig, blend, sides, stand, type BirdPose } from './birdRig';
import { ease, pulse, tau } from './pose';

type Keys = [number, Partial<BirdPose>][];
/** Ankles sit a little inside the hips on the move and outside them at rest. */
const narrow = 0.018,
  wide = 0.055;
/** Length of ground a foot covers in support; the live contact solver uses the same span. */
const support = 0.4;
/** Ankle to the front claws. */
const frontToes = 0.234;

const posture = (sick: boolean): Partial<BirdPose> =>
  sick
    ? // Half-open torn wings, the left one shouldered out beside the chest with its flight feathers folded back, and a
      // neck too heavy to hold straight.
      {
        y: -0.012,
        pitch: 0.05,
        neck: -0.13,
        head: 0.1,
        headRoll: -0.06,
        openL: 1.02,
        openR: -0.66,
        liftL: -0.2,
        liftR: 0.14,
        sweepL: 0,
        sweepR: -0.1,
        wristL: -1.55,
        tuckL: 1.15,
        wristR: -0.15,
        tuckR: 0.5,
        tail: -0.1,
      }
    : { y: -0.012, openL: -0.72, openR: -0.72, sweepL: -0.1, sweepR: -0.1, wristL: -0.12, wristR: -0.12 };

function planted(rig: BirdRig, pose: Partial<BirdPose>, fore = 0): BirdPose {
  const p = { ...stand, ...pose };
  rig.plant(p, 'L', fore - 0.03, 0, -wide);
  rig.plant(p, 'R', -fore - 0.03, 0, wide);
  return p;
}

function watch(rig: BirdRig, sick: boolean, t: number, search = false, jerky = false): BirdPose {
  const b = t * tau,
    base = posture(sick);
  // Two glances per loop: the head snaps, holds, then the neck follows, as wading birds do.
  const glance = (search ? 0.62 : sick ? 0.3 : 0.42) * (pulse(0.06, 0.2, 0.5, t) - pulse(0.52, 0.66, 0.96, t));
  let twitch = sick ? 0.055 * Math.sin(b * 9) * pulse(0.28, 0.36, 0.46, t) : 0;
  // The infection yanks the head aside twice per loop and rattles the torn wings.
  const yank = jerky ? pulse(0.24, 0.29, 0.44, t) - 0.7 * pulse(0.7, 0.75, 0.88, t) : 0;
  const shrug = jerky ? pulse(0.24, 0.34, 0.62, t) + 0.5 * pulse(0.7, 0.78, 0.98, t) : 0;
  twitch += 0.3 * yank;
  const dip = search ? 0.34 * pulse(0.08, 0.36, 0.52, t) + 0.3 * pulse(0.54, 0.8, 0.98, t) : 0;
  const breath = Math.sin(b * 2);
  return planted(rig, {
    ...base,
    y: base.y! - 0.003 + 0.003 * breath,
    roll: (sick ? 0.035 : 0.015) * Math.sin(b),
    pitch: (base.pitch ?? 0) + 0.012 * breath - 0.2 * dip,
    neck: (base.neck ?? 0) + 0.028 * Math.sin(b * 2 - 0.6) - 0.8 * dip,
    neckYaw: glance * 0.45,
    neckRoll: 0.03 * Math.sin(b - 0.5) - 0.12 * yank,
    head: (base.head ?? 0) - 0.03 * Math.sin(b * 2 - 1) + 0.55 * dip + twitch,
    headYaw: glance,
    headRoll: (base.headRoll ?? 0) + twitch + 0.05 * Math.sin(b - 1.1),
    tailYaw: 0.16 * pulse(0.4, 0.46, 0.54, t) * Math.sin(b * 8),
    liftL: (base.liftL ?? 0) + 0.05 * breath + 0.5 * twitch + shrug * (0.1 + 0.07 * Math.sin(b * 14)),
    liftR: (base.liftR ?? 0) + 0.045 * Math.sin(b * 2 - 0.4) + 0.6 * shrug * (0.2 + 0.07 * Math.sin(b * 14 + 1)),
    openL: base.openL! + (sick ? 0.05 * Math.sin(b - 0.8) : 0),
    openR: base.openR! + (sick ? 0.04 * Math.sin(b - 1.3) : 0) + 0.35 * shrug,
    wristL: (base.wristL ?? 0) + 0.1 * shrug,
  });
}

/** The calm bird draws one leg up under the belly, airs its wings and sets both down again before the loop closes. */
function rest(rig: BirdRig, t: number): BirdPose {
  const p = watch(rig, false, t),
    up = ease(0.08, 0.26, t) * ease(0.95, 0.77, t),
    air = ease(0.14, 0.36, t) * ease(0.93, 0.68, t),
    beat = air * Math.sin(t * tau * 3);
  p.roll -= 0.05 * up;
  p.pitch += 0.03 * up;
  p.neck += 0.05 * air;
  for (const side of sides) {
    // The left wing opens past the flank and bends at the wrist: level with the right one it would stand edge-on to the camera.
    const left = side === 'L';
    p[`open${side}`] += air * (left ? 1.35 : 0.62) + 0.03 * beat;
    p[`lift${side}`] += (left ? -0.2 : 0.3) * air + 0.05 * beat;
    p[`wrist${side}`] += (left ? -0.75 : 0.1) * air;
    p[`tuck${side}`] += (left ? 0.4 : 0) * air;
  }
  rig.plant(p, 'L', -0.03, 0, -wide);
  rig.plant(p, 'R', -0.03 - 0.03 * up, 0.27 * up, wide * (1 - up), -0.75 * up);
  return p;
}

interface Gait {
  stride: number;
  /** Forward lean, step height, vertical bounce and how far the ragged wings flare. */
  lean: number;
  lift: number;
  bounce: number;
  flare: number;
  /** One leg lands late and the body drops onto it. */
  limp?: number;
  crouch?: number;
  /** Neck stretched ahead, neck whip per step, one heavy head drop per stride, and the left wing's drag. */
  reach?: number;
  whip?: number;
  heave?: number;
  drag?: number;
}
const gaits: Partial<Record<(typeof infectedClips)[number], Gait>> = {
  walk: { stride: 0.9, lean: 0, lift: 0.13, bounce: 0.012, flare: 0 },
  shamble: { stride: 0.67, lean: -0.1, lift: 0.08, bounce: 0.012, flare: 0.05, limp: 0.045, heave: 0.1, drag: 0.15 },
  crawl: { stride: 0.36, lean: -0.24, lift: 0.05, bounce: 0.012, flare: 0.3, limp: 0.02, crouch: 0.3 },
  run: { stride: 1.48, lean: -0.15, lift: 0.2, bounce: 0.018, flare: 0.25 },
  'infected-run': { stride: 1.4, lean: -0.22, lift: 0.18, bounce: 0.018, flare: 0.3, reach: 0.12, whip: 0.07 },
  'infected-frail': {
    stride: 1.39,
    lean: -0.12,
    lift: 0.14,
    bounce: 0.022,
    flare: 0,
    limp: 0.035,
    reach: 0.3,
    whip: 0.04,
    heave: 0.1,
    drag: 0.4,
  },
  'infected-lurch': { stride: 1.67, lean: -0.26, lift: 0.2, bounce: 0.02, flare: 0.4, limp: 0.025, whip: 0.04, heave: 0.15, drag: 0.2 },
  'infected-sprint': { stride: 1.87, lean: -0.34, lift: 0.22, bounce: 0.022, flare: 0.7, reach: 0.42, whip: 0.05 },
};

function step(rig: BirdRig, sick: boolean, gait: Gait, t: number): BirdPose {
  const { stride, lean, lift, bounce, flare, limp = 0, crouch = 0, reach = 0, whip = 0.05, heave = 0, drag = 0 } = gait,
    b = t * tau;
  const stance = Math.min(0.45, support / stride),
    fast = stride > 1,
    base = posture(sick);
  const beat = Math.cos(2 * (b - Math.PI * stance)); // highest as the hip passes over a foot
  const weight = Math.sin(b + Math.PI * (0.5 - stance)); // over the left foot first
  // The head holds its place in the world and then darts forward, once per step.
  const bob = Math.sin(2 * b - 0.4) + 0.3 * Math.sin(4 * b - 0.8);
  // The neck swings after the body, the skull after the neck.
  const drop = heave * pulse(0.02, 0.24, 0.72, (t + 0.9) % 1),
    chase = Math.sin(2 * b - 1.9),
    trail = Math.sin(b - 1.1);
  const p = {
    ...stand,
    ...base,
    y: -(fast ? 0.085 : 0.05) - crouch + bounce * beat - limp * Math.max(0, weight),
    pitch: lean + 0.02 * Math.sin(2 * b) - 0.3 * drop,
    roll: -(fast ? 0.035 : 0.055) * weight - (limp && 0.05 * Math.max(0, weight)),
    yaw: 0.05 * Math.sin(b),
    neck: (base.neck ?? 0) - lean * 0.35 - (fast ? 0.32 : 0) - reach - drop + (fast ? whip * Math.sin(2 * b - 0.9) : 0.11 * bob),
    neckRoll: 0.045 * weight + whip * trail,
    neckYaw: whip * 0.8 * trail,
    head: (base.head ?? 0) - lean * 0.65 + (fast ? 0.3 : 0) + 0.75 * reach + 0.45 * drop - (fast ? 1.1 * whip * chase : 0.1 * bob),
    headRoll: (base.headRoll ?? 0) + 0.05 * weight - 1.4 * whip * Math.sin(b - 1.9),
    headYaw: -0.05 * Math.sin(b),
    tail: (base.tail ?? 0) + 0.06 * Math.sin(2 * b - 0.8),
    tailYaw: 0.1 * Math.sin(b - 0.6),
  };
  const spread = sick ? flare : flare * 0.35;
  p.liftL -= drag;
  p.wristL += 0.8 * drag;
  // The body tips forward at speed; the folded flight feathers stay level over the back.
  if (sick && fast) p.tuckL += 0.2;
  for (const side of sides) {
    const lag = 2 * b - 0.9 + (side === 'L' ? 0 : 0.5);
    // The folded left wing would turn its underside out if it opened as far as the right one.
    const wide = sick && side === 'L' ? Math.min(spread, 0.25) : spread;
    p[`open${side}`] += wide * 0.6 + 0.05 * Math.sin(lag);
    p[`lift${side}`] += wide * 0.6 + (fast ? 0.09 + 0.18 * spread : 0.05) * Math.sin(lag);
    p[`wrist${side}`] += 0.06 * Math.sin(lag - 0.7);
  }
  for (const [i, side] of sides.entries()) {
    const phase = (t + i * 0.5) % 1;
    let x: number,
      y = 0,
      toes = 0;
    if (phase <= stance) x = stride * (stance / 2 - phase);
    else {
      // Leave and meet the ground at walking speed, with the toes folded while the leg passes.
      const u = (phase - stance) / (1 - stance);
      x = stride * (stance * (ease(0, 1, u) - 0.5) - (1 - stance) * (2 * u ** 3 - 3 * u * u + u));
      y = lift * Math.sin(Math.PI * u) ** 1.05 * (1 + 0.35 * Math.cos(Math.PI * u));
      // Droop only as far as the height clears the front toes: they leave the road at once instead of trailing over it.
      toes = -Math.asin(Math.min(0.92, (0.55 * y) / frontToes));
    }
    rig.plant(p, side, x, y, i ? -narrow - 0.01 : narrow + 0.01, toes);
  }
  return p;
}

function along(keys: Keys, from: BirdPose, t: number, start = 0): BirdPose {
  let previous = from;
  for (const [end, change] of keys) {
    const next = { ...previous, ...change };
    if (t <= end) return blend(previous, next, ease(start, end, t));
    previous = next;
    start = end;
  }
  return previous;
}

/** The feet hold their ground until the body's weight is past them. */
function topple(rig: BirdRig, p: BirdPose, t: number): BirdPose {
  const free = ease(0.16, 0.44, t);
  if (free === 1) return p;
  const held = planted(rig, { ...p, y: p.y - 0.05 * ease(0, 0.2, t) });
  return blend(held, p, free);
}

/** The wrist lets go of its fold as the wing opens or drops. */
const unfolded = { wristL: -0.95, tuckL: 0.35, tuckR: 0 };
const limp = { ...unfolded, neckYaw: 0, headYaw: 0, tailYaw: 0 };
/** Lying on the right flank: the lower wing is trapped, the upper one drapes over the back. */
const flank: Partial<BirdPose> = {
  ...limp,
  roll: 1.5,
  pitch: -0.04,
  neck: -0.5,
  neckRoll: 0.12,
  head: -0.1,
  headRoll: 0.12,
  openR: -0.75,
  liftR: 0.2,
  openL: -0.72,
  liftL: -0.3,
  sweepL: -0.3,
  wristL: 0.1,
  tail: 0.1,
  thighL: -0.45,
  kneeL: 0.95,
  footL: -0.5,
  splayL: -0.4,
  thighR: 0.1,
  kneeR: 0.35,
  footR: -0.7,
  splayR: -0.08,
};
/** On the back with the legs fallen out and the neck stretched along the ground. */
const back: Partial<BirdPose> = {
  ...limp,
  pitch: 3.02,
  roll: 0.16,
  neck: -0.4,
  neckRoll: 0.1,
  neckYaw: 0.25,
  head: 0.25,
  headRoll: -2.4,
  tail: 0.12,
  openL: 0.5,
  openR: 0.35,
  liftL: -0.22,
  liftR: -0.18,
  sweepL: -1.35,
  sweepR: -1.35,
  thighL: -2.02,
  kneeL: 0.4,
  footL: -0.5,
  splayL: 0.3,
  thighR: -1.92,
  kneeR: 0.3,
  footR: -0.6,
  splayR: -0.36,
};
/** Collapsed on the breast over folded legs. */
const heap: Partial<BirdPose> = {
  ...limp,
  pitch: -0.06,
  roll: 0.1,
  neck: -1.95,
  neckYaw: 0.22,
  neckRoll: -0.1,
  head: -0.1,
  headYaw: 1.3,
  headRoll: 0,
  tail: 0.2,
  openL: 0.25,
  openR: -0.1,
  liftL: -1,
  liftR: -0.6,
  thighL: -1.42,
  kneeL: 2.9,
  footL: -1.45,
  splayL: 0.24,
  thighR: -1.4,
  kneeR: 2.85,
  footR: -1.42,
  splayR: -0.3,
};
const fallen = { ...heap, roll: -0.12, neckYaw: -0.3, neckRoll: 0.12, headYaw: -1.22, openL: -0.1, openR: 0.2, liftL: -0.42, liftR: -0.5 };
const flared = { ...unfolded, openL: 0.95, openR: 0.7, liftL: 0.75, liftR: 0.65 };
const buckled = { thighL: -0.5, kneeL: 1.15, footL: -0.6, thighR: -0.62, kneeR: 1.3, footR: -0.6 };

const falls: Partial<Record<(typeof infectedClips)[number], Keys>> = {
  'death-side': [
    [0.16, { pitch: 0.1, roll: 0.12, neck: 0.25, head: 0.3, headRoll: 0.4, ...flared }],
    [0.4, { roll: 0.62, neckRoll: -0.3, kneeR: 0.35, thighR: -0.2, footR: -0.2, kneeL: 0.3, thighL: -0.2 }],
    [0.76, flank],
    [0.88, { neckRoll: 0.02, liftL: -0.2, kneeL: 0.85 }],
    [1, flank],
  ],
  'death-back': [
    [0.14, { pitch: 0.28, neck: 0.3, head: 0.35, ...flared }],
    [
      0.42,
      { pitch: 1.35, neck: -0.2, thighL: -0.9, kneeL: 0.5, footL: -0.4, thighR: -0.5, kneeR: 0.7, footR: -0.4, sweepL: -0.7, sweepR: -0.7 },
    ],
    // The legs whip over, fall past the belly and rest on the ground.
    [0.66, { ...back, headRoll: -1.2, thighL: -0.75, kneeL: 0.7, thighR: -0.45, kneeR: 0.75 }],
    [0.9, back],
    [0.95, { thighL: -1.96, thighR: -1.86 }],
    [1, back],
  ],
  'death-crumple': [
    [0.15, { pitch: 0.06, neck: 0.16, head: 0.42, headRoll: -0.3, ...buckled, ...flared }],
    [0.52, { ...heap, neck: -0.45, neckYaw: 0, head: -0.25, headYaw: 0.3, liftL: 0.4, liftR: 0.35 }],
    [0.84, heap],
    [1, { ...heap, headYaw: 1.38 }],
  ],
  die: [
    [0.16, { pitch: -0.12, neck: -0.2, head: 0.35, ...buckled, ...flared }],
    [0.5, { ...heap, pitch: -0.3, roll: -0.12, neck: -0.7, neckYaw: 0, head: -0.1, headYaw: -0.3, liftL: 0.5, liftR: 0.5 }],
    [0.82, fallen],
    [1, { ...fallen, headYaw: -1.32 }],
  ],
  knockdown: [
    [0.2, { pitch: 0.22, roll: 0.1, neck: 0.3, head: 0.4, ...flared }],
    [0.5, { roll: 0.8, neckRoll: -0.35, thighR: -0.2, kneeR: 0.35, footR: -0.2, thighL: -0.25, kneeL: 0.4 }],
    [0.86, flank],
    [1, flank],
  ],
  flung: [
    [
      0.22,
      {
        pitch: 0.35,
        roll: 0.25,
        neck: 0.3,
        head: 0.4,
        ...unfolded,
        openL: 1,
        openR: 0.9,
        liftL: 1,
        liftR: 0.9,
        thighL: -0.7,
        kneeL: 0.8,
        thighR: -0.4,
        kneeR: 0.8,
      },
    ],
    [0.55, { pitch: 0.25, roll: 1, neckRoll: -0.4, footL: -0.6, footR: -0.6 }],
    [0.9, flank],
    [1, flank],
  ],
  'infection-collapse': [
    [0.18, { ...unfolded, pitch: 0.1, neck: 0.3, head: 0.45, headRoll: 0.35, openL: 0.4, openR: 0.4, liftL: 0.4, liftR: 0.4 }],
    [0.32, { pitch: -0.08, neck: -0.35, head: -0.2, headRoll: -0.4, ...buckled }],
    [0.68, { ...heap, neck: -0.9, neckYaw: 0, headYaw: 0.4, liftL: 0.35, liftR: 0.3 }],
    [0.88, heap],
    [1, heap],
  ],
};

/** Gather the legs, push up through the wings, then shake the neck out into the standing pose. */
function rise(rig: BirdRig, sick: boolean, from: Partial<BirdPose>, t: number): BirdPose {
  const start = { ...stand, ...from },
    end = watch(rig, sick, 0);
  const crouched = {
    ...end,
    ...heap,
    roll: 0.03,
    neck: -0.4,
    neckYaw: 0,
    neckRoll: 0,
    head: 0.35,
    headYaw: 0,
    headRoll: 0.1,
    splayR: -0.24,
  };
  const stirred = { headRoll: start.headRoll + 0.2, neckRoll: start.neckRoll - 0.12, liftL: start.liftL + 0.5 };
  const gathered: Keys =
    start.roll > 1
      ? [
          // The upper wing opens for balance while the legs are drawn in under the breast.
          [0.12, { ...stirred, thighL: -0.8, kneeL: 1.7, footL: -0.9, thighR: -0.5, kneeR: 1.2, footR: -0.9 }],
          // The lower wing, half spread, props the body up off its side, over the folded legs.
          [
            0.25,
            {
              ...crouched,
              roll: 0.85,
              neck: -0.4,
              neckRoll: 0.2,
              thighR: -1.25,
              kneeR: 2.5,
              footR: -1.3,
              openR: 0.1,
              liftR: 0.3,
              openL: 0.6,
              liftL: 0.5,
            },
          ],
          [0.38, { ...crouched, roll: 0.16, openR: 0.6, liftR: -0.12, openL: 0.75, liftL: 0.45 }],
        ]
      : [
          [0.14, stirred],
          [0.4, { ...crouched, liftL: 0.5, liftR: 0.45, openL: 0.8, openR: 0.6 }],
        ];
  const p = along(
    [
      ...gathered,
      [0.52, { ...crouched, neck: -0.75, liftL: -0.1, liftR: -0.1, openL: 0.7, openR: 0.5 }],
      [0.82, { ...end, neck: end.neck + 0.12, liftL: 0.35, liftR: 0.3, openL: 0.7, openR: 0.4, ...unfolded }],
      [1, end],
    ],
    start,
    t,
  );
  p.headRoll += 0.22 * Math.sin(t * 60) * pulse(0.72, 0.82, 0.95, t);
  return p;
}

function strike(rig: BirdRig, sick: boolean, name: string, t: number): BirdPose {
  const base = watch(rig, sick, 0);
  const ready = {
    ...unfolded,
    y: -0.1,
    pitch: 0.17,
    neck: 0.36,
    head: 0.02,
    headRoll: 0,
    openL: 0.95,
    openR: 0.75,
    liftL: 0.85,
    liftR: 0.8,
    tail: 0.25,
  };
  if (name === 'windup')
    return planted(
      rig,
      along(
        [
          [0.8, ready],
          [1, { ...ready, neck: 0.4, liftL: 0.9, liftR: 0.85 }],
        ],
        base,
        t,
      ),
      0.07 * ease(0, 0.7, t),
    );
  // The beak lands at a fifth of the clip, on the combat tick.
  const jab = {
    ...unfolded,
    wristL: -1.4,
    tuckL: 1.2,
    y: -0.13,
    pitch: -0.4,
    neck: -0.74,
    head: 0.62,
    openL: 0.55,
    openR: 0.35,
    liftL: -0.05,
    liftR: -0.05,
    tail: -0.15,
  };
  const recoiled = { ...base, ...ready, neck: 0.4, liftL: 0.9, liftR: 0.85 };
  if (t <= 0.2) {
    // An even drive: the skull crosses the gap over several drawn frames.
    const drive = 0.65 * (t / 0.2) + 0.35 * ease(0, 0.2, t);
    return planted(rig, blend(recoiled, { ...base, ...jab }, drive), 0.07);
  }
  const p = along(
    [
      [0.28, { ...jab, y: -0.16, neck: -0.88, head: 0.7, headRoll: 0.1, liftL: -0.3, liftR: -0.3 }],
      // Tears the beak back out with a twist of the head and a beat of the wings.
      [0.5, { ...jab, y: -0.09, pitch: -0.12, neck: -0.22, head: 0.12, headRoll: 0.34, liftL: 0.45, liftR: 0.4, openL: 0.8, openR: 0.7 }],
      [0.74, { ...base, y: -0.05, pitch: 0.08, neck: base.neck + 0.12, headRoll: -0.12 }],
      [1, base],
    ],
    { ...base, ...jab },
    t,
    0.2,
  );
  return planted(rig, p, 0.07 * (1 - ease(0.4, 1, t)));
}

function flinch(rig: BirdRig, sick: boolean, name: string, t: number): BirdPose {
  const base = watch(rig, sick, 0),
    hit = pulse(0, 0.26, 1, t),
    whip = pulse(0.04, 0.4, 1, t);
  const side = name === 'stagger-left' ? -1 : name === 'stagger-right' ? 1 : 0;
  return planted(
    rig,
    {
      ...base,
      x: -0.05 * hit,
      y: base.y - 0.05 * hit,
      pitch: base.pitch + (side ? 0.08 : 0.2) * hit,
      roll: base.roll + 0.24 * side * hit,
      neck: base.neck + 0.3 * whip,
      neckRoll: -0.3 * side * whip,
      head: base.head - 0.3 * whip,
      headRoll: base.headRoll + (side || 0.4) * 0.35 * whip,
      openL: base.openL + 0.1 * whip,
      wristL: base.wristL + 1.1 * whip,
      tuckL: base.tuckL * (1 - whip),
      openR: base.openR + 0.5 * whip,
      liftL: base.liftL + 0.6 * whip,
      liftR: base.liftR + 0.6 * whip,
    },
    0.04 * hit,
  );
}

function sicken(rig: BirdRig, sick: boolean, t: number): BirdPose {
  const base = watch(rig, sick, 0),
    sway = Math.sin(t * tau) * pulse(0, 0.4, 1, t),
    fit = pulse(0, 0.45, 1, t);
  return planted(rig, {
    ...base,
    y: base.y - 0.05 * fit,
    roll: 0.17 * sway,
    pitch: -0.1 * fit,
    neck: base.neck - 0.34 * fit,
    neckRoll: -0.2 * sway,
    head: base.head + 0.24 * fit + 0.1 * Math.sin(t * tau * 3) * fit,
    headRoll: 0.4 * sway,
    openL: base.openL + 0.1 * fit,
    wristL: base.wristL + 1.3 * fit,
    tuckL: base.tuckL * (1 - fit),
    openR: base.openR + 0.7 * fit,
    liftL: base.liftL + 0.35 * fit,
    liftR: base.liftR + 0.35 * fit,
  });
}

function pose(rig: BirdRig, sick: boolean, name: (typeof infectedClips)[number], t: number): BirdPose {
  const gait = gaits[name] ?? (name.startsWith('npc-walk') ? gaits.walk : name === 'civ-flee' ? gaits.run : undefined);
  if (gait) return step(rig, sick, gait, t);
  if (falls[name]) return topple(rig, along(falls[name], watch(rig, sick, 0), t), t);
  if (name === 'get-up') return rise(rig, sick, flank, t);
  if (name === 'infection-rise') return rise(rig, true, heap, t);
  if (name === 'infection-stagger') return sicken(rig, sick, t);
  if (name === 'windup' || name === 'swing') return strike(rig, sick, name, t);
  if (name === 'hurt' || name.startsWith('stagger-')) return flinch(rig, sick, name, t);
  if (name === 'idle' && !sick) return rest(rig, t);
  return watch(rig, sick, t, name === 'infected-search', sick && name === 'infected-idle');
}

/** Rows where any part of the body can bear the weight. Everything else stands on its solved feet. */
const tumbling = /^(die|death-|knockdown|get-up|flung|infection-collapse|infection-rise)/;

/** Every clip of a long-legged bird, posed on its own skeleton. Imported biped motion bends these legs the wrong way,
 * and leaves a fallen bird floating or buried: each falling frame rests its lowest feather on the ground instead. */
export function birdPerformance<T extends CrowdClip>(clip: T, sick: boolean, geometry: BufferGeometry): T {
  const { parts, binds } = clip;
  if (!binds) return clip;
  const width = parts.length * 16,
    matrices = new Float32Array(clip.matrices),
    skin = new Float32Array(width),
    rig = new BirdRig(parts, binds);
  for (let frame = 0; frame < clip.frames; frame++) {
    const name = infectedClips[Math.floor(frame / framesPerClip)];
    if (!name) break;
    const t = (frame % framesPerClip) / (framesPerClip - 1),
      row = frame * width;
    rig.write(pose(rig, sick, name, t), matrices, row);
    if (!tumbling.test(name)) continue;
    premultiplyRow(matrices, skin, binds, row, parts.length, 0);
    const hop = name === 'flung' ? 0.16 * Math.sin(Math.PI * Math.min(1, t / 0.72)) : 0;
    const drop = supportHeight(geometry, skin, true) - hop;
    for (let j = 13; j < width; j += 16) matrices[row + j] -= drop;
  }
  return { ...clip, matrices };
}
