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
    y: base.y - 0.004 * down,
    pitch: -0.07 * down,
    bend: base.bend - 0.17 * down + 0.05 * up,
    neck: base.neck - 0.84 * down + 0.2 * up + sniff,
    neckYaw: 0.34 * sweep + 0.24 * up,
    head: base.head + 0.12 * down + 0.1 * up - sniff,
    headYaw: 0.24 * sweep + 0.2 * up,
    headRoll: 0.16 * up,
    jaw: 0.12 * down + 0.2 * up,
    tail: base.tail + 0.16 * up - 0.08 * down,
    // Forepaws slide ahead as the chest sinks, so the elbows stay open.
    FLx: 0.13 * down,
    FRx: 0.1 * down,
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
  /** The left fore hurts: it is carried high, barely takes weight, and the skull jerks up as it lands. */
  limp?: number;
  /** Skull whips aside once per stride. */
  whip?: number;
  /** One stumble per stride: the shoulders drop, then catch. */
  trip?: number;
  /** Ground each paw covers in support. */
  support?: number;
}
const trot = [0, 0.5, 0.5, 0];
/** Each running family has its own footfall: a three-beat canter, a rotary gallop, a half-bound and a broken trot. */
const canter = [0.42, 0.7, 0.7, 0],
  gallop = [0, 0.1, 0.5, 0.6],
  rotary = [0, 0.14, 0.64, 0.5],
  leap = [0, 0.05, 0.47, 0.52],
  broken = [0, 0.36, 0.58, 0.1];
const amble: Gait = {
  stride: 0.8,
  order: trot,
  lift: 0.06,
  crouch: 0.02,
  bounce: 0.011,
  reach: 0.1,
  flex: 0.03,
  roll: 0.045,
  tail: 0.04,
  support: 0.37,
};
const lope: Gait = {
  stride: 1.95,
  order: canter,
  lift: 0.085,
  crouch: 0.035,
  bounce: 0.024,
  reach: 0.12,
  flex: 0.17,
  roll: 0.03,
  tail: 0.24,
  support: 0.32,
};
const gaits: Partial<Record<Row, Gait>> = {
  walk: amble,
  shamble: { ...amble, lift: 0.05, crouch: 0.045, reach: 0.3, roll: 0.085, limp: 0.03, whip: 0.07, tail: 0.42 },
  crawl: { ...amble, stride: 0.7, lift: 0.035, crouch: 0.13, reach: 0.18, roll: 0.09, limp: 0.02, tail: 0.5 },
  run: lope,
  'infected-run': { ...lope, stride: 2.05, order: rotary, reach: 0.26, flex: 0.24, bounce: 0.03, whip: 0.09, tail: 0.1 },
  'infected-frail': {
    ...lope,
    stride: 2.2,
    order: trot,
    lift: 0.07,
    crouch: 0.05,
    bounce: 0.012,
    reach: 0.4,
    flex: 0.04,
    limp: 0.06,
    roll: 0.05,
    whip: 0.03,
    tail: 0.72,
  },
  'infected-lurch': {
    ...lope,
    stride: 2.4,
    order: broken,
    crouch: 0.045,
    reach: 0.1,
    flex: 0.05,
    roll: 0.13,
    whip: 0.17,
    trip: 0.05,
    tail: 0,
  },
  'infected-sprint': {
    ...lope,
    stride: 2.7,
    order: leap,
    lift: 0.1,
    crouch: 0.045,
    bounce: 0.045,
    reach: 0.34,
    flex: 0.36,
    roll: 0.01,
    tail: 0.5,
    support: 0.35,
  },
  'dog-gallop': {
    ...lope,
    stride: 2.7,
    order: gallop,
    lift: 0.11,
    crouch: 0.05,
    bounce: 0.036,
    reach: 0.18,
    flex: 0.32,
    roll: 0.02,
    tail: 0.38,
    support: 0.34,
  },
};

function step(gait: Gait, t: number): HoundPose {
  const { stride, order, lift, crouch, bounce, reach, flex, roll, tail, limp = 0, whip = 0, trip = 0, support: planned = 0.32 } = gait,
    b = t * tau,
    // The running families work the spine once per stride, the trots twice.
    bounding = order !== trot && order !== broken;
  // Paws land and leave exactly on a stored frame. In between, the ground carries them without slip.
  const beats = framesPerClip - 1,
    stance = Math.round((planned / stride) * beats) / beats,
    reachable = stance * stride,
    centre = Math.PI * stance;
  // A trot rises between each diagonal landing; a gallop gathers and stretches once per stride.
  const beat = bounding ? Math.cos(b - centre - 2.6) : -Math.cos(2 * (b - centre));
  const weight = Math.cos(b - centre),
    gather = Math.cos(b - centre - 0.35),
    arch = Math.cos(b - centre - 0.9);
  // The sore paw touches down at the start of the cycle: skull up over it, then a heavy fall onto its partner.
  const sore = limp * Math.cos(b - centre),
    stumble = trip * pulse(0.3, 0.44, 0.68, t);
  const p: HoundPose = {
    ...stand,
    y: -crouch + bounce * beat + 0.25 * sore - 0.7 * stumble,
    // The pelvis tucks under as the chest drops, and tips away again as the back stretches: the spine opens and shuts.
    pitch: bounding ? -0.06 * gather + 0.6 * flex * arch : 0.014 * Math.sin(2 * b) + 1.1 * sore - 1.6 * stumble,
    roll: -roll * weight,
    yaw: bounding ? 0 : 0.035 * Math.sin(b),
    bend: bounding ? -flex * arch - 0.03 : -flex * 0.6 * Math.cos(2 * b - 1.3) - 0.01,
    bendYaw: bounding ? 0.02 * Math.sin(b) : -0.075 * Math.sin(b),
    bendRoll: roll * 0.5 * Math.cos(b - centre - 0.6),
    neck: -reach + (bounding ? 0.08 * gather + 0.35 * flex * arch : 0.045 * Math.cos(2 * b - 1.9)) + 3.6 * sore - 3 * stumble,
    neckYaw: 0.05 * Math.sin(b - 0.5) + whip * Math.sin(b - 1.1),
    neckRoll: whip * Math.cos(b - 1.3),
    head: reach * 0.72 - (bounding ? 0.07 * Math.cos(b - centre - 0.8) : 0.04 * Math.cos(2 * b - 2.5)),
    headYaw: -0.03 * Math.sin(b - 0.8) + whip * Math.sin(b - 1.7),
    headRoll: 1.5 * whip * Math.cos(b - 1.9),
    jaw: 0.05 + 0.075 * Math.cos((bounding ? 1 : 2) * b - 2.6),
    tail: tail + (bounding ? 0.17 * Math.cos(b - centre - 1.8) : 0.055 * Math.cos(2 * b - 2.2)),
    tailYaw: (bounding ? 0.09 : 0.17) * Math.sin(b - 1.2),
    tailRoll: 0.06 * Math.sin(b - 1.6),
  };
  for (const [i, paw] of paws.entries()) {
    const front = i < 2,
      spared = i === 0 ? limp : 0,
      phase = (t + Math.round(order[i] * beats) / beats + 1e-6) % 1;
    if (phase < stance + 2e-6) {
      p[`${paw}x`] = reachable * (0.5 - phase / stance);
      continue;
    }
    const u = (phase - stance) / (1 - stance);
    // Peel off the toes, fold early, and reach out flat before landing. The paw leaves and meets the ground
    // moving with it, as far as the leg can follow.
    const follow = Math.min(0.9, stride * (1 - stance)) * (1 - 0.5 * ease(0.5, 1, u));
    p[`${paw}x`] = reachable * (ease(0, 1, u) - 0.5) - follow * (2 * u * u * u - 3 * u * u + u);
    const turn = -0.6 * pulse(0.03, 0.4, 0.88, u) + 0.12 * pulse(0.7, 0.88, 1, u);
    p[`${paw}t`] = turn;
    // At a run the paw snaps off the ground instead of brushing along it.
    const arc = Math.sin(Math.PI * u) ** (stride < 1 ? 1 : 0.65);
    // Rolled toes hang below the ankle: carry them clear, or the ground check lifts the whole dog.
    p[`${paw}y`] =
      (lift * (front ? 1 : 0.85) + 0.5 * spared) * arc * (1 + 0.25 * Math.cos(Math.PI * u)) + (turn < 0 ? -0.1 : 0.05) * Math.sin(turn);
    p[`${paw}z`] = (i % 2 ? -1 : 1) * 0.012 * Math.sin(Math.PI * u);
  }
  return p;
}

/** AnimalMoves maps the last warning tick to .4 and owns the height of the leap. Gather, spring, snap shut, land. */
function pounce(t: number): HoundPose {
  const load = pulse(0, 0.31, 0.45, t),
    wiggle = pulse(0.12, 0.28, 0.4, t) * Math.sin(t * 95),
    extend = pulse(0.385, 0.56, 0.84, t),
    land = pulse(0.74, 0.88, 1, t);
  // The jaws gape through the spring, clap shut on the courier in two frames, hold while the skull worries the bite, and part again.
  const gape = ease(0.3, 0.46, t) * (1 - ease(0.53, 0.6, t)),
    shut = ease(0.53, 0.6, t) * (1 - ease(0.82, 0.96, t)),
    worry = pulse(0.59, 0.66, 0.86, t) * Math.sin((t - 0.59) * 62);
  const base = watch(0),
    p = {
      ...base,
      x: -0.075 * load + 0.05 * extend + 0.02 * land,
      y: base.y - 0.066 * load - 0.085 * land,
      z: 0.012 * wiggle,
      pitch: -0.07 * load + 0.1 * extend - 0.15 * land,
      yaw: 0.05 * wiggle,
      bend: -0.13 * load + 0.09 * extend - 0.16 * land,
      neck: base.neck + 0.16 * load - 0.2 * extend + 0.16 * gape - 0.12 * shut - 0.02 * land,
      neckYaw: 0.16 * worry,
      head: base.head + 0.05 * load + 0.1 * extend + 0.24 * gape - 0.16 * shut,
      headRoll: 0.34 * worry,
      headYaw: 0.3 * worry,
      jaw: 0.05 - 0.1 * load - 0.4 * gape + 0.4 * shut,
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
  // Throw the chest over the forepaws, gape on the way in, clap shut on the tick and tear sideways.
  const strike: Part = { x: 0.1, y: -0.05, pitch: 0.02, bend: 0.08, neck: -0.16, head: 0.34, jaw: -0.36, tail: -0.12 },
    bitten: Part = { x: 0.13, y: -0.07, pitch: -0.03, bend: 0.03, neck: -0.34, head: 0.12, jaw: 0.43, tail: -0.2 };
  if (t <= 0.13) return blend({ ...base, ...ready }, { ...base, ...strike }, ease(0, 0.13, t));
  return along(
    [
      [0.21, bitten],
      [0.33, { ...bitten, neckYaw: 0.14, headYaw: 0.3, headRoll: 0.36 }],
      [0.46, { ...bitten, x: 0.09, neckYaw: -0.14, headYaw: -0.28, headRoll: -0.34 }],
      [0.58, { ...bitten, x: 0.05, neck: -0.2, headYaw: 0.1, headRoll: 0.14, jaw: 0.4 }],
      [1, base],
    ],
    { ...base, ...strike },
    t,
    0.13,
    base,
  );
}

function flinch(name: Row, t: number): HoundPose {
  const base = watch(0),
    hit = pulse(0, 0.36, 1, t),
    whip = pulse(0.02, 0.46, 1, t);
  const side = name === 'stagger-left' ? -1 : name === 'stagger-right' ? 1 : 0,
    twist = side || 0.35;
  const p: HoundPose = {
    ...base,
    x: -0.07 * hit,
    y: base.y - 0.06 * hit,
    z: 0.055 * side * hit,
    pitch: -0.035 * hit,
    roll: 0.13 * twist * hit,
    bend: base.bend + 0.12 * hit,
    bendYaw: -0.13 * twist * hit,
    bendRoll: 0.1 * twist * whip,
    neck: base.neck + 0.16 * whip,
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
  FLz: 0.33,
  FLt: -0.4,
  FRx: 0,
  FRy: 0.075,
  // The under legs lie along the ground: any further out they prop the trunk up.
  FRz: -0.12,
  FRt: -0.5,
  BLx: -0.02,
  BLy: 0.05,
  BLz: 0.36,
  BLt: -0.3,
  BRx: 0.15,
  BRy: 0.06,
  BRz: -0.17,
  BRt: -0.2,
};
/** Flat out on the flank, legs thrust away and the throat bared. */
const stretched: Part = {
  ...flank,
  tipYaw: 0.16,
  bend: 0.12,
  neck: 0.34,
  head: 0.2,
  headRoll: -0.1,
  jaw: -0.12,
  tail: -0.2,
  tailYaw: 0.2,
  FLx: 0.24,
  FLy: 0.05,
  FRx: 0.15,
  BLx: -0.17,
  BLy: 0.04,
  BRx: 0.02,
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
  tail: -0.4,
  tailYaw: 0.12,
  FRx: -0.05,
  FRy: 0.13,
  FRz: -0.36,
  FRt: -0.9,
  FLx: 0.07,
  FLy: 0.06,
  FLz: 0.1,
  FLt: -0.5,
  BRx: 0.15,
  BRy: 0.12,
  BRz: -0.38,
  BRt: -0.4,
  BLx: -0.02,
  BLy: 0.05,
  BLz: 0.2,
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
  FLz: 0.34,
  FLt: -1.1,
  FRx: 0.13,
  FRy: 0.05,
  BLx: -0.06,
  BLy: 0.05,
  BLz: 0.38,
  BRx: 0.12,
};
/** Down on the chest: forelegs slid out ahead, the rump sunk over onto one haunch, chin and tail on the ground. */
const heap: Part = {
  y: -0.36,
  pitch: 0.3,
  roll: 0.62,
  bend: -0.25,
  bendRoll: -0.5,
  neck: -1,
  neckYaw: 0.1,
  neckRoll: 0.08,
  head: 0.62,
  headYaw: 0.12,
  headRoll: 0.2,
  jaw: 0.34,
  tail: -0.35,
  tailYaw: 0.3,
  FLx: 0.5,
  FLy: -0.05,
  FLz: -0.08,
  FRx: 0.42,
  FRy: -0.03,
  FRz: 0.06,
  BLy: -0.03,
  BRy: -0.02,
  BLx: 0.2,
  BLz: -0.24,
  BRx: 0.24,
  BRz: -0.02,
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
/** Dead where it dropped: the cheek on the road at the end of a slack neck, the forelegs each their own way. */
const dropped: Part = { ...heap, neck: -1.05, neckYaw: 0.25, neckRoll: 0.3, head: 0.5, headYaw: 0.25, headRoll: 0.75, FLz: -0.16, FRx: 0.38 };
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
    [0.68, { ...stretched, tipRoll: 1.6, neck: 0.06, FLy: 0.12, BLy: 0.1, tail: 0.25 }],
    [0.82, { ...stretched, tipRoll: 1.46, neck: 0.3 }],
    [1, stretched],
  ],
  // Struck from ahead: rears, goes over, and slumps back off its spine.
  'death-back': [
    [0.27, { pitch: 0.34, y: -0.1, neck: 0.32, head: 0.24, jaw: -0.16, FLy: 0.17, FRy: 0.13, FLt: -0.7, FRt: -0.6, tail: -0.2 }],
    [0.56, { ...sprawled, tipRoll: 1.45, tipPitch: 0.16, neck: 0.44, FLt: -0.7, FRt: -0.6 }],
    // The legs in the air fold and drop one after the other, the head rolls out along the road instead of into it.
    [0.74, { ...sprawled, tipRoll: 1.92, FLy: 0.2, FLx: 0.02, BLy: 0.14, BLx: -0.02, neck: 0.16, head: 0.12, FLt: 0.1, BLt: 0.7 }],
    [0.88, { ...sprawled, tipRoll: 1.8, FLy: 0.06, BLy: 0.03, neck: 0.12, FLt: -0.2, BLt: 0.55 }],
    [1, sprawled],
  ],
  // Strings cut: straight down, chin last.
  'death-crumple': [
    [0.18, { ...buckle, neck: 0.1, head: 0.1 }],
    [0.52, { ...dropped, y: -0.2, neck: -0.5, head: 0.1, headYaw: 0, headRoll: 0.1, neckRoll: 0 }],
    [0.72, { ...dropped, y: -0.29, neck: -0.95, head: 0.3, roll: 0.5, tail: -0.1 }],
    [0.84, { ...dropped, neck: -0.96 }],
    [1, dropped],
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
