import type { BufferGeometry } from 'three';
import { dogCoats } from '../../../data/dogAppearance';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { premultiplyRow } from '../skinnedCrowd';
import { supportHeight } from './animalRecovery';
import { HoundRig, blend, paws, stand, type HoundPose } from './houndRig';
import { ease, pulse, tau } from './pose';

export const pack = new Set(dogCoats.map(coat => (coat ? 'inf.dog.' + coat : 'inf.dog')));

type Row = (typeof infectedClips)[number];
type Part = Partial<HoundPose>;
type Keys = [number, Part][];

/** Hold each listed pose at its time and ease between them. Unlisted channels return to `rest`. */
function along(keys: Keys, start: HoundPose, t: number, from = 0, rest = start): HoundPose {
  let previous = start,
    begin = from;
  for (const [end, part] of keys) {
    const next = { ...rest, ...part };
    if (t <= end) return blend(previous, next, ease(begin, end, t));
    previous = next;
    begin = end;
  }
  return previous;
}

/** Standing guard: low head, heaving ribs, weight rocking over planted paws, and a sick jerk of the skull. */
function watch(t: number, sick = 1): HoundPose {
  const b = t * tau,
    pant = Math.sin(b * 4),
    sway = Math.sin(b);
  const jerk = sick * (pulse(0.56, 0.6, 0.72, t) - 0.6 * pulse(0.62, 0.67, 0.8, t));
  const glance = pulse(0.08, 0.24, 0.5, t) - 0.8 * pulse(0.5, 0.62, 0.95, t);
  return {
    ...stand,
    x: 0.006 * sway,
    y: -0.008 + 0.004 * pant,
    z: 0.012 * sway,
    roll: 0.018 * sway,
    pitch: 0.008 * Math.sin(b * 2),
    bend: 0.014 * pant - 0.01,
    bendRoll: 0.02 * Math.sin(b - 0.5),
    bendYaw: 0.03 * glance,
    neck: -0.07 + 0.022 * Math.sin(b * 4 - 0.7),
    neckYaw: 0.13 * glance,
    neckRoll: 0.12 * jerk,
    head: 0.045 - 0.03 * Math.sin(b * 4 - 1.2),
    headYaw: 0.16 * glance + 0.1 * jerk,
    headRoll: 0.035 * Math.sin(b - 0.9) + 0.2 * jerk,
    jaw: 0.05 + 0.055 * Math.sin(b * 4 - 1.5) + 0.14 * Math.abs(jerk),
    tail: 0.04 * Math.sin(b * 2 - 0.6),
    tailYaw: 0.17 * Math.sin(b * 2 - 0.4) + 0.05 * Math.sin(b * 6),
    tailRoll: 0.05 * Math.sin(b * 2 - 1),
  };
}

/** Nose to the ground: two sniffing sweeps, then the head comes up to listen. */
function search(t: number): HoundPose {
  const base = watch(t, 0.6),
    down = pulse(0.02, 0.2, 0.78, t) ** 0.6,
    up = pulse(0.7, 0.84, 0.99, t);
  const sweep = Math.sin((t - 0.12) * tau * 1.5) * down,
    sniff = 0.035 * Math.sin(t * tau * 9) * down;
  return {
    ...base,
    y: base.y - 0.035 * down,
    pitch: -0.05 * down,
    bend: base.bend - 0.1 * down + 0.05 * up,
    neck: base.neck - 0.62 * down + 0.2 * up + sniff,
    neckYaw: 0.34 * sweep + 0.24 * up,
    head: base.head - 0.12 * down + 0.1 * up - sniff,
    headYaw: 0.24 * sweep + 0.2 * up,
    headRoll: 0.16 * up,
    jaw: 0.12 * down + 0.2 * up,
    tail: base.tail + 0.16 * up - 0.08 * down,
  };
}

interface Gait {
  /** Metres per cycle, and each paw's place in it. The live contact solver uses the same offsets. */
  stride: number;
  order: readonly number[];
  lift: number;
  crouch: number;
  bounce: number;
  /** Nose-down reach of the neck, and the swing of the spine. */
  reach: number;
  flex: number;
  roll: number;
  tail: number;
  /** Weight falls heavily onto the left fore: the dragging gait of the slow infected. */
  limp?: number;
  /** Skull whips aside once per stride. */
  whip?: number;
}
const trot = [0, 0.5, 0.5, 0],
  bound = [0, 0.1, 0.5, 0.6];
/** Ground a paw covers in support, within reach of the short legs at a run. */
const support = 0.3,
  slowSupport = 0.37;
const amble: Gait = {
  stride: 0.8,
  order: trot,
  lift: 0.085,
  crouch: 0.028,
  bounce: 0.011,
  reach: 0.1,
  flex: 0.03,
  roll: 0.045,
  tail: 0.04,
};
const lope: Gait = { stride: 1.95, order: trot, lift: 0.125, crouch: 0.04, bounce: 0.022, reach: 0.16, flex: 0.05, roll: 0.03, tail: 0.24 };
const gaits: Partial<Record<Row, Gait>> = {
  walk: amble,
  shamble: { ...amble, lift: 0.07, crouch: 0.06, reach: 0.24, roll: 0.07, limp: 0.03, whip: 0.05 },
  crawl: { ...amble, stride: 0.7, lift: 0.05, crouch: 0.15, reach: 0.18, roll: 0.09, limp: 0.03, tail: -0.25 },
  run: lope,
  'infected-run': { ...lope, stride: 2.05, reach: 0.22, whip: 0.05 },
  'infected-frail': { ...lope, stride: 2.2, lift: 0.095, crouch: 0.065, reach: 0.34, limp: 0.032, roll: 0.06, whip: 0.08, tail: -0.12 },
  'infected-lurch': { ...lope, stride: 2.4, crouch: 0.055, bounce: 0.03, reach: 0.12, limp: 0.024, roll: 0.085, whip: 0.13, tail: 0.12 },
  'infected-sprint': { ...lope, stride: 2.7, lift: 0.15, crouch: 0.065, bounce: 0.028, reach: 0.3, flex: 0.085, tail: 0.38 },
  'dog-gallop': {
    stride: 2.7,
    order: bound,
    lift: 0.16,
    crouch: 0.05,
    bounce: 0.034,
    reach: 0.2,
    flex: 0.15,
    roll: 0.02,
    tail: 0.42,
  },
};

function step(gait: Gait, t: number): HoundPose {
  const { stride, order, lift, crouch, bounce, reach, flex, roll, tail, limp = 0, whip = 0 } = gait,
    b = t * tau,
    gallop = order === bound;
  const reachable = stride < 0.9 ? slowSupport : support,
    stance = reachable / stride,
    centre = Math.PI * stance;
  // A trot rises between each diagonal landing; a gallop gathers and stretches once per stride.
  const beat = gallop ? Math.cos(b - centre - 2.6) : -Math.cos(2 * (b - centre));
  const weight = Math.cos(b - centre),
    gather = Math.cos(b - centre - 0.35);
  const p: HoundPose = {
    ...stand,
    y: -crouch + bounce * beat - limp * Math.max(0, weight),
    pitch: gallop ? -0.085 * gather : 0.014 * Math.sin(2 * b) - 0.8 * limp * Math.max(0, weight),
    roll: -roll * weight,
    yaw: gallop ? 0 : 0.035 * Math.sin(b),
    bend: gallop ? -flex * Math.cos(b - centre - 1.1) - 0.03 : -flex * 0.6 * Math.cos(2 * b - 1.3) - 0.01,
    bendYaw: gallop ? 0.02 * Math.sin(b) : -0.075 * Math.sin(b),
    bendRoll: roll * 0.5 * Math.cos(b - centre - 0.6),
    neck: -reach + (gallop ? 0.11 * gather : 0.045 * Math.cos(2 * b - 1.9)) - 2.2 * limp * Math.max(0, Math.cos(b - centre - 0.5)),
    neckYaw: 0.05 * Math.sin(b - 0.5) + whip * Math.sin(b - 1.1),
    neckRoll: whip * Math.cos(b - 1.3),
    head: reach * 0.72 - (gallop ? 0.07 * Math.cos(b - centre - 0.8) : 0.04 * Math.cos(2 * b - 2.5)),
    headYaw: -0.03 * Math.sin(b - 0.8) + whip * Math.sin(b - 1.7),
    headRoll: 1.5 * whip * Math.cos(b - 1.9),
    jaw: 0.05 + 0.075 * Math.cos((gallop ? 1 : 2) * b - 2.6),
    tail: tail + (gallop ? 0.17 * Math.cos(b - centre - 1.8) : 0.055 * Math.cos(2 * b - 2.2)),
    tailYaw: (gallop ? 0.09 : 0.17) * Math.sin(b - 1.2),
    tailRoll: 0.06 * Math.sin(b - 1.6),
  };
  for (const [i, paw] of paws.entries()) {
    const front = i < 2,
      phase = (t + order[i]) % 1;
    if (phase < stance) {
      p[`${paw}x`] = reachable * (0.5 - phase / stance);
      continue;
    }
    const u = (phase - stance) / (1 - stance);
    // Peel off the toes, fold early, and reach out flat before landing. The paw leaves and meets the ground
    // moving with it, as far as the leg can follow.
    const follow = Math.min(0.9, stride * (1 - stance)) * (1 - 0.5 * ease(0.5, 1, u));
    p[`${paw}x`] = reachable * (ease(0, 1, u) - 0.5) - follow * (2 * u * u * u - 3 * u * u + u);
    const turn = (front ? -0.85 : -0.7) * pulse(0.03, 0.42, 0.9, u) + 0.12 * pulse(0.7, 0.88, 1, u);
    p[`${paw}t`] = turn;
    // Rolled toes hang below the ankle: carry them clear, or the ground check lifts the whole dog.
    p[`${paw}y`] =
      lift * (front ? 1 : 0.82) * Math.sin(Math.PI * u) * (1 + 0.25 * Math.cos(Math.PI * u)) + (turn < 0 ? -0.1 : 0.05) * Math.sin(turn);
    p[`${paw}z`] = (i % 2 ? -1 : 1) * 0.012 * Math.sin(Math.PI * u);
  }
  return p;
}

/** AnimalMoves maps the last warning tick to .4 and owns the height of the leap. Gather, spring, snap shut, land. */
function pounce(t: number): HoundPose {
  const load = pulse(0, 0.31, 0.45, t),
    wiggle = pulse(0.12, 0.28, 0.4, t) * Math.sin(t * 95),
    extend = pulse(0.385, 0.56, 0.84, t),
    bite = pulse(0.5, 0.61, 0.76, t),
    land = pulse(0.74, 0.86, 1, t);
  const base = watch(0),
    p = {
      ...base,
      x: -0.075 * load + 0.05 * extend + 0.02 * land,
      y: base.y - 0.115 * load - 0.075 * land,
      z: 0.012 * wiggle,
      pitch: -0.07 * load + 0.1 * extend - 0.11 * land,
      yaw: 0.05 * wiggle,
      bend: -0.13 * load + 0.09 * extend - 0.08 * land,
      neck: base.neck + 0.16 * load - 0.16 * extend + 0.1 * land,
      head: base.head + 0.05 * load + 0.17 * extend - 0.22 * bite,
      headRoll: 0.24 * bite - 0.13 * land,
      headYaw: 0.1 * Math.sin(t * 70) * pulse(0.6, 0.7, 0.86, t),
      jaw: 0.05 - 0.17 * load + 0.34 * bite,
      tail: 0.36 * load - 0.24 * extend + 0.2 * land,
      tailYaw: 0.34 * Math.sin(t * 40) * load,
    };
  for (const [i, paw] of paws.entries()) {
    const front = i < 2,
      out = i % 2 ? 1 : -1;
    p[`${paw}x`] = (front ? 0.29 : -0.33) * extend + (front ? 0.05 * load : 0);
    p[`${paw}y`] = (front ? 0.25 : 0.15) * extend;
    p[`${paw}z`] = out * 0.022 * extend;
    p[`${paw}t`] = (front ? -0.3 : 0.45) * extend;
  }
  return p;
}

/** A special telegraph sinks and bares the teeth; the strike snaps on the combat tick, a fifth of the way in. */
function snap(name: Row, t: number): HoundPose {
  const base = watch(0);
  const ready: Part = {
    x: -0.05,
    y: -0.1,
    pitch: -0.05,
    bend: -0.08,
    neck: 0.12,
    head: 0.06,
    headRoll: 0,
    jaw: -0.12,
    tail: 0.34,
    tailYaw: 0,
  };
  if (name === 'windup') {
    const p = along(
        [
          [0.5, ready],
          [1, { ...ready, x: -0.06, y: -0.11, jaw: -0.15 }],
        ],
        base,
        t,
      ),
      growl = ease(0.25, 0.8, t);
    p.headRoll += 0.035 * Math.sin(t * 74) * growl;
    p.tailYaw += 0.2 * Math.sin(t * 26) * growl;
    return p;
  }
  const lunge: Part = { x: 0.06, y: -0.06, pitch: 0.03, bend: 0.05, neck: -0.24, head: 0.2, jaw: 0.34, tail: -0.12 };
  if (t <= 0.2) return blend({ ...base, ...ready }, { ...base, ...lunge }, 0.6 * (t / 0.2) + 0.4 * ease(0, 0.2, t));
  return along(
    [
      [0.32, { ...lunge, neck: -0.3, headRoll: 0.2 }],
      [0.5, { ...lunge, x: 0.02, neck: -0.2, headRoll: -0.18 }],
      [1, base],
    ],
    { ...base, ...lunge },
    t,
    0.2,
    base,
  );
}

function flinch(name: Row, t: number): HoundPose {
  const base = watch(0),
    hit = pulse(0, 0.24, 1, t),
    whip = pulse(0.05, 0.38, 1, t);
  const side = name === 'stagger-left' ? -1 : name === 'stagger-right' ? 1 : 0,
    twist = side || 0.35;
  const p: HoundPose = {
    ...base,
    x: -0.045 * hit,
    y: base.y - 0.06 * hit,
    z: 0.055 * side * hit,
    pitch: -0.035 * hit,
    roll: 0.13 * twist * hit,
    bend: base.bend + 0.06 * hit,
    bendYaw: -0.13 * twist * hit,
    bendRoll: 0.1 * twist * whip,
    neck: base.neck + 0.05 * whip,
    neckYaw: -0.24 * twist * whip,
    head: base.head + 0.02 * whip,
    headRoll: 0.42 * twist * whip,
    jaw: base.jaw - 0.14 * hit + 0.2 * pulse(0.4, 0.6, 1, t),
    tail: -0.3 * whip,
    tailYaw: 0.35 * twist * whip,
  };
  if (side) {
    // The near pair catches the shove with one quick side step out and back.
    const near = side < 0 ? (['FL', 'BL'] as const) : (['FR', 'BR'] as const);
    for (const [i, paw] of near.entries()) {
      p[`${paw}z`] = side * 0.075 * ease(0, 0.3, t) * (1 - ease(0.6, 0.95, t));
      p[`${paw}y`] = 0.035 * (pulse(0, 0.16 + i * 0.04, 0.32 + i * 0.04, t) + pulse(0.6, 0.78, 0.96, t));
    }
  }
  return p;
}

function sicken(t: number): HoundPose {
  const base = watch(t, 0),
    fit = pulse(0, 0.45, 1, t),
    b = t * tau,
    retch = Math.sin(b * 3) * fit;
  return {
    ...base,
    y: base.y - 0.05 * fit,
    z: 0.03 * Math.sin(b),
    roll: 0.08 * Math.sin(b),
    bend: 0.1 * retch - 0.06 * fit,
    neck: base.neck - 0.4 * fit + 0.14 * retch,
    neckRoll: 0.14 * Math.sin(b - 0.4),
    head: base.head - 0.1 * fit - 0.12 * retch,
    headRoll: 0.28 * Math.sin(b - 0.7),
    jaw: 0.24 - 0.22 * fit * (0.5 + 0.5 * Math.sin(b * 3)),
    tail: -0.34 * fit,
  };
}

/** Ends of the falls. Limp legs: the upper pair rests on the lower one instead of sticking out. */
const flank: Part = {
  y: 0,
  tipRoll: 1.5,
  tipYaw: -0.06,
  bend: 0.05,
  bendYaw: 0.05,
  neck: -0.12,
  neckYaw: -0.1,
  head: 0.05,
  headYaw: -0.13,
  jaw: 0.06,
  tail: 0.05,
  tailYaw: -0.26,
  FLx: 0.14,
  FLy: 0.07,
  FLz: 0.27,
  FLt: -0.4,
  FRx: 0,
  FRy: 0.075,
  FRz: 0,
  FRt: -0.5,
  BLx: -0.02,
  BLy: 0.05,
  BLz: 0.29,
  BLt: -0.3,
  BRx: 0.09,
  BRy: 0.06,
  BRz: 0.01,
  BRt: -0.2,
};
/** The other side, curled: hind legs tucked and the head thrown back. */
const curled: Part = {
  tipRoll: -1.5,
  tipYaw: 0.1,
  bend: -0.12,
  bendYaw: 0.08,
  neck: 0.26,
  neckYaw: 0.06,
  head: 0.12,
  headYaw: 0.1,
  jaw: -0.05,
  tail: -0.12,
  tailYaw: 0.3,
  FRx: -0.05,
  FRy: 0.13,
  FRz: -0.26,
  FRt: -0.9,
  FLx: 0.07,
  FLy: 0.06,
  FLt: -0.5,
  BRx: 0.15,
  BRy: 0.12,
  BRz: -0.28,
  BRt: -0.4,
  BLx: 0.07,
  BLy: 0.05,
  BLt: -0.2,
};
/** Rolled past the flank, spine twisted, one foreleg folded over the chest. */
const sprawled: Part = {
  ...flank,
  tipRoll: 1.68,
  tipYaw: 0.22,
  tipPitch: 0,
  bendRoll: -0.2,
  bendYaw: -0.1,
  neck: 0.3,
  neckYaw: -0.02,
  neckRoll: -0.12,
  head: 0.16,
  headYaw: -0.1,
  FLx: 0.03,
  FLy: 0.16,
  FLz: 0.24,
  FLt: -1.1,
  FRx: 0.13,
  FRy: 0.05,
  BLx: -0.06,
  BLy: 0.05,
  BLz: 0.31,
  BRx: 0.02,
};
/** Down on the chest: forelegs slid out ahead, hind legs folded under, chin on the ground. */
const heap: Part = {
  y: -0.3,
  pitch: 0.12,
  roll: 0.05,
  bend: 0.02,
  bendRoll: 0.05,
  neck: -1.24,
  neckYaw: 0.1,
  neckRoll: 0.08,
  head: 0.7,
  headYaw: 0.12,
  headRoll: 0.2,
  jaw: 0.34,
  tail: 0.05,
  tailYaw: 0.3,
  FLx: 0.33,
  FLz: -0.05,
  FRx: 0.28,
  FRz: 0.06,
  BLx: 0.14,
  BLz: -0.08,
  BRx: 0.06,
  BRz: 0.1,
};
const airborne: Part = {
  FLy: 0.15,
  FRy: 0.11,
  BLy: 0.14,
  BRy: 0.1,
  FLt: -0.5,
  FRt: -0.4,
  BLt: 0.4,
  BRt: 0.3,
  FLx: 0.1,
  FRx: 0.06,
  BLx: -0.09,
  BRx: -0.06,
};
const buckle: Part = { y: -0.11, pitch: -0.1, bend: -0.06, FLx: -0.07, FRx: -0.04, jaw: -0.12 };

const falls: Partial<Record<Row, Keys>> = {
  // Forelegs give way, the dog rolls onto its left shoulder and curls.
  die: [
    [0.2, { ...buckle, neck: -0.3, head: 0.2, headRoll: -0.25 }],
    [0.52, { ...curled, tipRoll: -1.0, y: -0.06, neck: -0.1, headRoll: -0.35 }],
    [0.74, { ...curled, tipRoll: -1.56, neck: 0.32, FRy: 0.17, BRy: 0.16 }],
    [1, curled],
  ],
  // Struck from the side: legs swept away, flat on the right flank.
  'death-side': [
    [0.17, { roll: 0.2, y: -0.05, bendYaw: -0.18, neckYaw: -0.3, headRoll: 0.4, jaw: -0.14 }],
    [0.5, { ...flank, tipRoll: 1.02, FLy: 0.12, BLy: 0.12, neck: 0.1, headRoll: -0.25 }],
    [0.7, { ...flank, tipRoll: 1.56, neck: -0.02, FLy: 0.09, BLy: 0.09, tail: 0.25 }],
    [1, flank],
  ],
  // Struck from ahead: rears, goes over, and slumps back off its spine.
  'death-back': [
    [0.2, { pitch: 0.34, y: -0.1, neck: 0.32, head: 0.24, jaw: -0.16, FLy: 0.17, FRy: 0.13, FLt: -0.7, FRt: -0.6, tail: -0.2 }],
    [0.5, { ...sprawled, tipRoll: 1.5, tipPitch: 0.22, neck: 0.42 }],
    [0.7, { ...sprawled, tipRoll: 1.95, FLy: 0.2, BLy: 0.11, neck: 0.38 }],
    [1, sprawled],
  ],
  // Strings cut: straight down, chin last.
  'death-crumple': [
    [0.18, { ...buckle, neck: 0.1, head: 0.1 }],
    [0.52, { ...heap, y: -0.2, neck: -0.3, head: 0.12, headYaw: 0, headRoll: 0 }],
    [0.72, { ...heap, y: -0.29, neck: -1.2, tail: 0.3 }],
    [1, heap],
  ],
  knockdown: [
    [0.2, { roll: 0.26, y: -0.05, bendYaw: 0.14, neck: 0.2, headRoll: 0.4, jaw: -0.14 }],
    [0.56, { ...flank, tipRoll: 1.15, FLy: 0.14, BLy: 0.12, neck: 0.12 }],
    [0.78, { ...flank, tipRoll: 1.56, FLy: 0.09, BLy: 0.08 }],
    [1, flank],
  ],
  flung: [
    [0.24, { ...airborne, pitch: 0.12, tipRoll: 0.4, neck: 0.3, head: 0.2, headRoll: 0.4, jaw: -0.16, tail: -0.35 }],
    [0.58, { ...airborne, ...flank, tipRoll: 1.2, FLy: 0.16, BLy: 0.15, neck: 0.18, tail: 0.3 }],
    [0.8, { ...flank, tipRoll: 1.6, FLy: 0.1, BLy: 0.09, neck: -0.02 }],
    [1, flank],
  ],
  'infection-collapse': [
    [0.2, { ...buckle, neck: 0.22, head: 0.2, headRoll: 0.35 }],
    [0.36, { ...buckle, y: -0.13, neck: -0.32, headRoll: -0.35 }],
    [0.7, { ...heap, neck: -0.6, head: 0.3, headYaw: -0.1 }],
    [1, heap],
  ],
};

/** Roll onto the chest, brace the forelegs, push the rump up, and shake the coat out. */
function rise(from: Part, t: number): HoundPose {
  const end = watch(0),
    low: Part = {
      ...heap,
      y: -0.27,
      pitch: 0.06,
      roll: 0,
      bendRoll: 0,
      neckYaw: 0,
      neckRoll: 0,
      headYaw: 0,
      headRoll: 0,
      neck: 0.05,
      head: 0.1,
      jaw: 0.1,
    };
  const sit: Part = {
    ...low,
    y: -0.2,
    pitch: 0.2,
    bend: 0.12,
    neck: -0.05,
    FLx: 0.03,
    FRx: 0.03,
    FLz: -0.02,
    FRz: 0.02,
    BLx: 0.12,
    BRx: 0.1,
  };
  const start = { ...end, ...from };
  const keys: Keys = [
    [0.12, { ...from, neck: (from.neck ?? 0) + 0.22, headRoll: (from.headRoll ?? 0) - 0.2, tailYaw: -0.1 }],
    [0.36, low],
    [0.58, sit],
    [0.8, { ...end, y: -0.03, pitch: -0.05 }],
    [1, end],
  ];
  const p = along(keys, start, t, 0, end),
    shake = pulse(0.74, 0.86, 0.99, t) * Math.sin(t * 95);
  p.headRoll += 0.3 * shake;
  p.neckRoll += 0.12 * shake;
  p.bendRoll += 0.06 * shake;
  p.tailYaw += 0.3 * shake;
  // Paws lift clear while they swing back under the body.
  const free = pulse(0.3, 0.46, 0.6, t),
    hind = pulse(0.56, 0.68, 0.82, t);
  p.FLy += 0.03 * free;
  p.FRy += 0.03 * pulse(0.38, 0.52, 0.64, t);
  p.BLy += 0.035 * hind;
  p.BRy += 0.035 * pulse(0.62, 0.75, 0.88, t);
  return p;
}

function pose(name: Row, t: number): HoundPose {
  const gait =
    gaits[name] ??
    (name.startsWith('npc-walk') ? gaits.walk : name === 'civ-flee' || name === 'zebra-stampede' ? gaits['dog-gallop'] : undefined);
  if (gait) return step(gait, t);
  const fall = falls[name];
  if (fall) return along(fall, watch(0), t);
  if (name === 'dog-lunge-bite') return pounce(t);
  if (name === 'get-up') return rise(flank, t);
  if (name === 'infection-rise') return rise(heap, t);
  if (name === 'infection-stagger') return sicken(t);
  if (name === 'windup' || name === 'swing') return snap(name, t);
  if (name === 'hurt' || name.startsWith('stagger-') || name === 'civ-startle') return flinch(name, t);
  return name === 'infected-search' ? search(t) : watch(t);
}

/** Rows where any part of the body can bear the weight. Everything else stands on its solved paws. */
const tumbling = /^(die|death-|knockdown|get-up|flung|infection-collapse|infection-rise)/;

/** Every row of the infected dog, posed on its own skeleton. Each falling frame rests its lowest tuft on the ground. */
export function houndPerformance<T extends CrowdClip>(clip: T, geometry: BufferGeometry): T {
  const { parts, binds } = clip;
  if (!binds) return clip;
  const width = parts.length * 16,
    matrices = new Float32Array(clip.matrices),
    skin = new Float32Array(width),
    rig = new HoundRig(parts, binds);
  for (let frame = 0; frame < clip.frames; frame++) {
    const name = infectedClips[Math.floor(frame / framesPerClip)];
    if (!name) break;
    const t = (frame % framesPerClip) / (framesPerClip - 1),
      row = frame * width;
    rig.write(pose(name, t), matrices, row);
    if (!tumbling.test(name)) continue;
    premultiplyRow(matrices, skin, binds, row, parts.length, 0);
    const hop = name === 'flung' ? 0.2 * Math.sin(Math.PI * Math.min(1, t / 0.62)) : 0;
    const drop = supportHeight(geometry, skin, true) - hop;
    for (let j = 13; j < width; j += 16) matrices[row + j] -= drop;
  }
  return { ...clip, matrices };
}
