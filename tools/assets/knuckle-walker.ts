/** How the gorilla and the two monkeys stand, walk and fall on their fists: their atlas rows, posed on the drawn body. */
import { Euler, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../src/render/assets/crowd';
import { framesPerClip } from '../../src/render/characters/crowdClipNames';
import { armRest, gallop, gallopStride, keyed, solveArm, stanceWrist, type Key } from '../../src/render/characters/knuckleArms';
import { premultiplyRow, skinnedVertexMatrix } from '../../src/render/characters/skinnedCrowd';
import { ease } from './drawn-contact';

type Attribute = BufferGeometry['attributes'][string];
/** 0 at `a` and `c`, 1 at `b`, eased both ways. */
export const pulse = (a: number, b: number, c: number, t: number) => ease(a, b, t) * (1 - ease(b, c, t));

/** Metres the figure covers in one bound as played: its cadence is stepped up for its height (`cadenceStride`). */
const bound = gallopStride * 0.918;
/** `elbow`: where it points, when not where it does at rest. `flop`: turn of the hand on its wrist. */
export type Pose = { target: Vector3; lift: number; elbow?: Vector3; flop?: Quaternion };
/** Knuckle gaits: metres a fist travels on the floor, the share of the cycle that takes at the clip's usual speed, and how
 * far the right fist follows the left (half a cycle walking, a short beat in the gallop). A loose walker swings its hands
 * out and up by `loose` metres, and its trunk sways `sway` times as far, the head `hang` radians low. */
type Gaits = Record<string, { travel: number; duty: number; lag: number; loose?: number; sway?: number; hang?: number }>;
export const apeGaits: Gaits = {
  walk: { travel: 0.465, duty: 0.62, lag: 0.5 },
  shamble: { travel: 0.4, duty: 0.62, lag: 0.5 },
  crawl: { travel: 0.205, duty: 0.62, lag: 0.5 },
  ...Object.fromEntries(
    ['run', 'infected-run', 'infected-frail', 'infected-lurch', 'infected-sprint'].map(name => [
      name,
      { travel: 0.6, duty: 0.6 / bound, lag: 0.13 },
    ]),
  ),
};
/** One way of bounding: metres each hand and foot stays on the floor, how far the right side follows the left at the hands
 * (`lag`) and the feet (`rear`), the height of the leap, and how the trunk pitches, rolls and carries the head. */
export interface Bound {
  travel: number;
  lag: number;
  rear: number;
  hop: number;
  pitch: number;
  sway: number;
  nod: number;
  /** Metres the body hangs lower, and how far the chest is raised, all through the cycle. */
  low?: number;
  lean?: number;
}
/** Another walker on the gorilla's rig: its size and its own steps, stance, falls and tail (in the gorilla's metres). */
export interface Build {
  size?: number;
  gaits?: Gaits;
  bounds?: Record<string, Bound>;
  falls?: Record<string, Fall>;
  /** Metres the hips and shoulders hang below the sculpted stance. */
  crouch?: (name: string) => number;
  trunk?: (name: string, t: number) => Trunk | undefined;
  /** A hand held off the floor. */
  hand?: (name: string, t: number, side: number) => Pose | undefined;
  /** Turns of the tail about its root. */
  tail?: (name: string, t: number) => Euler;
}
/** Where a curled tail leaves the rump. */
const tailRoot = new Vector3(-0.5, 0.84, 0);
/** The hind feet of each gait: a gallop pushes off half a bound after the fists, a walk steps with the opposite fist. */
const treads = (name: string, gait: { travel: number; duty: number }) =>
  name === 'walk' || name === 'shamble'
    ? { ...gait, lag: 0.5, start: 0.58, lift: 0.09 }
    : { travel: 0.46, duty: 0.46 / bound, lag: 0.13, start: 0.47, lift: 0.17 };
const planted = (side: number) => new Vector3(stanceWrist.x, stanceWrist.y, side * stanceWrist.z);
const raised = (y: number) => Math.max(0, Math.min(1, (y - 0.4) / 0.8));
/** A fist on the floor moving back at the ground's speed, then swinging forward. */
function step(u: number, { travel, duty, loose = 0 }: Gaits[string], side: number): Vector3 {
  const s = (u - duty) / (1 - duty),
    x = u < duty ? 0.5 - u / duty : -0.5 + s * s * (3 - 2 * s);
  return new Vector3(
    0.44 + travel * x,
    stanceWrist.y + (u < duty ? 0 : (0.1 + travel * 0.2 + loose) * Math.sin(Math.PI * s)),
    side * (stanceWrist.z + (u < duty ? 0 : loose * Math.sin(Math.PI * s))),
  );
}
/** The right fist cocks during the windup, comes down across the body on the hit and drags through. */
const cocked: readonly Key[] = [
  [0, stanceWrist.x, stanceWrist.y, stanceWrist.z],
  [0.6, 0.3, 1.2, 0.82],
  [1, 0.2, 1.36, 0.98],
];
const strike: readonly Key[] = [
  [0, 0.2, 1.36, 0.98],
  [0.14, 0.68, 1.12, 0.9],
  [0.32, 0.98, stanceWrist.y + 0.03, 0.36],
  [0.5, 0.86, stanceWrist.y + 0.03, -0.06],
  [0.74, 0.62, 0.4, 0.4],
  [1, stanceWrist.x, stanceWrist.y, stanceWrist.z],
];

/** Trunk and head of the clips that stand on four limbs, as turns about their own joints. */
export interface Trunk {
  pitch: number;
  roll: number;
  yaw: number;
  nod: number;
  look: number;
}
function standing(name: string, t: number): Trunk | undefined {
  const beat = t * Math.PI * 2,
    jolt = Math.sin(Math.PI * Math.min(1, (t / 0.95) ** 0.62));
  const pose: Trunk = { pitch: 0, roll: 0, yaw: 0, nod: 0, look: 0 };
  if (name === 'idle' || name === 'infected-idle' || name === 'infected-search') {
    const search = name === 'infected-search';
    pose.pitch = 0.024 * Math.sin(beat);
    pose.roll = 0.014 * Math.sin(beat + 1.1);
    pose.yaw = search ? 0.1 * Math.sin(beat) : 0;
    pose.nod = 0.035 * Math.sin(beat - 0.7);
    pose.look = (search ? 0.5 : 0.09) * Math.sin(beat - 0.3);
  } else if (name === 'windup') {
    const w = ease(0, 0.9, t);
    Object.assign(pose, { pitch: 0.2 * w, yaw: -0.2 * w, roll: 0.05 * w, nod: -0.12 * w, look: 0.16 * w });
  } else if (name === 'swing') {
    const down = ease(0, 0.32, t),
      back = ease(0.5, 1, t);
    pose.pitch = (0.2 - 0.36 * down) * (1 - back);
    pose.yaw = (-0.2 + 0.46 * down) * (1 - back);
    pose.nod = (-0.12 + 0.24 * down) * (1 - back);
    pose.look = (0.16 - 0.36 * down) * (1 - back);
  } else if (name === 'hurt') Object.assign(pose, { pitch: 0.16 * jolt, nod: 0.2 * jolt, look: 0.12 * jolt });
  else if (name === 'stagger-left' || name === 'stagger-right') {
    const sign = name === 'stagger-left' ? -1 : 1;
    Object.assign(pose, { roll: 0.44 * sign * jolt, yaw: 0.2 * sign * jolt, nod: 0.1 * jolt, look: -0.3 * sign * jolt });
  } else if (name === 'infection-stagger') {
    const swell = Math.sin(Math.PI * t);
    Object.assign(pose, {
      roll: 0.13 * Math.sin(beat * 1.5) * swell,
      pitch: -0.12 * swell,
      nod: -0.18 * swell,
      look: 0.24 * Math.sin(beat * 2) * swell,
    });
  } else return undefined;
  return pose;
}

/**
 * How a knuckle walker ends on the floor, turned from its own stance: `pitch` (raises the chest) and `roll` (onto a side) of the
 * trunk about the hip, `legs` swung forward, `head` turned about the neck, and where the wrists lie from the shoulders.
 * The bake then lets head, legs and fists sink until each touches the floor.
 */
export interface Fall {
  rear: number;
  pitch: number;
  roll: number;
  legs: [number, number];
  head: [number, number];
  arms: [number, number][];
  /** Tail turned about the upright and then rolled aside before it sinks to the floor. */
  tail?: [number, number];
  /** `pitch` already lays rump and shoulders down. */
  laid?: true;
}
const crumple: Fall = {
  rear: 0,
  pitch: -0.62,
  roll: 0,
  legs: [-1.2, -1.0],
  head: [0.2, 0.7],
  arms: [
    [0.44, 0.9],
    [0.88, 0.48],
  ],
};
/** Thrown up by the blow, then down on the chest with both arms flung wide. On its back a hunched ape would stand on its crown. */
const reared: Fall = {
  rear: 0.42,
  pitch: -0.62,
  roll: 0.12,
  legs: [-1.0, -1.25],
  head: [0.2, -0.6],
  arms: [
    [0.74, 0.7],
    [0.2, 1.0],
  ],
};
const apeFalls: Record<string, Fall> = {
  'death-back': reared,
  'death-side': {
    rear: 0.12,
    pitch: -0.45,
    roll: 0.95,
    legs: [-0.7, -1.1],
    head: [0.1, 0.35],
    arms: [
      [0.5, 0.6],
      [0.7, 0.55],
    ],
  },
  knockdown: { ...reared, rear: 0.22 },
  flung: { ...reared, rear: 0.22 },
  'get-up': reared,
  'death-crumple': crumple,
  die: {
    rear: 0.22,
    pitch: -0.6,
    roll: -0.3,
    legs: [-0.9, -1.25],
    head: [0.15, -0.75],
    arms: [
      [0.94, 0.42],
      [-0.36, 0.94],
    ],
  },
  'infection-collapse': crumple,
  'infection-rise': crumple,
};

/** One arm or leg: its three joints, the socket that hangs on it and how it bends at rest. */
interface Limb {
  sign: 1 | -1;
  chain: number[];
  socket: number;
  rest: ReturnType<typeof armRest>;
}
interface Lying {
  fall: Fall;
  skull: Quaternion;
  swings: Quaternion[];
  wrists: Vector3[];
  curl: Quaternion;
  /** Each arm as it stands and as it lies, joint by joint. */
  hang: [Joints, Joints][];
}
/** Turns of upper arm, forearm and hand, each against the bone above it, and where the shoulder sits on the trunk. */
interface Joints {
  turns: Quaternion[];
  shoulder: Vector3;
}

const about = (centre: Vector3, turn: Matrix4) =>
  new Matrix4()
    .makeTranslation(centre.x, centre.y, centre.z)
    .multiply(turn)
    .multiply(new Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z));
const euler = (x: number, y: number, z: number) => new Matrix4().makeRotationFromEuler(new Euler(x, y, z, 'XYZ'));
const Q = (m: Matrix4) => new Quaternion().setFromRotationMatrix(m);
/** First turn from 0 outward (radians, both ways) that brings `height` to zero, refined. */
const settle = (height: (angle: number) => number, range: number, lift = false) => {
  const start = height(0);
  if (Math.abs(start) < 0.004 || (lift && start > 0)) return 0;
  for (let a = 0.06; a < range; a += 0.06)
    for (const sign of [1, -1]) {
      if (Math.sign(height(sign * a)) === Math.sign(start)) continue;
      let near = sign * (a - 0.06),
        far = sign * a;
      for (let i = 0; i < 7; i++) {
        const middle = (near + far) / 2;
        if (Math.sign(height(middle)) === Math.sign(start)) near = middle;
        else far = middle;
      }
      return far;
    }
  return 0;
};
const out = new Float32Array(16),
  solved: [Matrix4, Matrix4, Matrix4] = [new Matrix4(), new Matrix4(), new Matrix4()],
  matrix = new Matrix4(),
  local = new Matrix4();

/** The rig of a knuckle walker over its atlas rows. */
class KnuckleWalker {
  private readonly P: number;
  private readonly rows: Float32Array;
  private readonly posed: Float32Array;
  private readonly position: Attribute;
  private readonly part: Attribute;
  private readonly cover: Attribute | undefined;
  private readonly skin: Attribute;
  private readonly rest: Matrix4[];
  private readonly arms: Limb[];
  private readonly legs: number[][];
  /** The legs as chains of the same solve: a bent knee between hip and ankle. */
  private readonly hind: Limb[];
  private readonly hip: number;
  private readonly torso: number;
  private readonly head: number;
  private readonly tail: number;
  private readonly armParts: Set<number>;

  constructor(
    private readonly clip: CrowdClip,
    geometry: BufferGeometry,
    private readonly build: Build,
  ) {
    this.P = clip.parts.length;
    this.rows = clip.matrices as Float32Array;
    this.posed = new Float32Array(this.P * 16);
    ({ position: this.position, _part_index: this.part, _vein: this.cover, _skin: this.skin } = geometry.attributes);
    const at = (name: string) => clip.parts.indexOf(name);
    const rest = (this.rest = clip.parts.map((_, p) => new Matrix4().fromArray(clip.binds as unknown as number[], p * 16).invert()));
    this.arms = (
      [
        ['L', -1],
        ['R', 1],
      ] as const
    ).map(([side, sign]) => {
      const chain = [at('arm' + side), at('foreArm' + side), at('hand' + side)];
      return {
        sign,
        chain,
        socket: at('weaponSocket' + side),
        // A slighter body keeps its elbows closer.
        rest: armRest(sign, rest[chain[0]], rest[chain[1]], rest[chain[2]], build.bounds && new Vector3(-0.9, 0.1, sign * 0.6)),
      };
    });
    const legs = (this.legs = ['L', 'R'].map(side => ['leg', 'shin', 'foot'].map(name => at(name + side))));
    this.hind = legs.map((chain, i) => ({
      sign: (i ? 1 : -1) as 1 | -1,
      chain,
      socket: -1,
      // A quick bounder's hocks bend straight back: with an elbow's sideways bend the shin spun about itself and flipped the foot.
      rest: armRest(i ? 1 : -1, rest[chain[0]], rest[chain[1]], rest[chain[2]], build.bounds && new Vector3(-1, 0.1, i ? 0.3 : -0.3)),
    }));
    this.hip = at('hip');
    this.torso = at('torso');
    this.head = at('head');
    this.tail = build.tail ? at('backpackSocket') : -1;
    this.armParts = new Set(this.arms.flatMap(a => [...a.chain, a.socket]));
  }
  private joint(p: number): Vector3 {
    return new Vector3().setFromMatrixPosition(this.rest[p]);
  }
  private place(frame: number, p: number, m: Matrix4): void {
    this.rows.set(m.elements, (frame + p) * 16);
  }
  private reach(frame: number, arm: Limb, { target, lift, elbow, flop }: Pose): void {
    const shoulder = new Vector3().fromArray(this.rows, (frame + arm.chain[0]) * 16 + 12);
    solveArm(elbow ? { ...arm.rest, bent: elbow } : arm.rest, shoulder, target, lift, solved);
    if (flop) solved[2].premultiply(about(new Vector3().setFromMatrixPosition(solved[2]), new Matrix4().makeRotationFromQuaternion(flop)));
    if (arm.socket >= 0) {
      matrix.fromArray(this.rows, (frame + arm.chain[2]) * 16).invert();
      local
        .fromArray(this.rows, (frame + arm.socket) * 16)
        .premultiply(matrix)
        .premultiply(solved[2]);
      this.place(frame, arm.socket, local);
    }
    arm.chain.forEach((p, i) => this.place(frame, p, solved[i]));
  }
  /** Height of the lowest drawn vertex of the chosen parts, and of all of them on average. */
  private heights(frame: number, of: (part: number) => boolean, points?: Vector3[]): { low: number; mean: number } {
    premultiplyRow(this.rows, this.posed, this.clip.binds!, frame * 16, this.P, 0);
    let low = Infinity,
      sum = 0,
      count = 0;
    for (let i = 0; i < this.position.count; i++) {
      if ((this.cover && this.cover.getX(i) >= 1024) || !of(this.part.getX(i))) continue;
      const m = skinnedVertexMatrix(this.clip, 0, this.part as never, this.skin as never, i, out, this.posed);
      const y = m[1] * this.position.getX(i) + m[5] * this.position.getY(i) + m[9] * this.position.getZ(i) + m[13];
      low = Math.min(low, y);
      sum += y;
      count++;
      points?.push(new Vector3(this.position.getX(i), this.position.getY(i), this.position.getZ(i)).applyMatrix4(matrix.fromArray(m)));
    }
    return { low, mean: sum / count };
  }
  private lowest(frame: number, of: (part: number) => boolean): number {
    return this.heights(frame, of).low;
  }
  /** Lowest drawn point of everything but the arms and the tail. */
  private bodyLow(frame: number): number {
    return this.lowest(frame, p => !this.armParts.has(p) && p !== this.tail);
  }
  /** Stance with the whole body moved by `body`, then trunk, head and legs turned about their own joints. */
  private compose(frame: number, body: Matrix4, trunk: Matrix4, skull: Matrix4, swings?: Quaternion[], curl?: Matrix4): void {
    const upper = body.clone().multiply(about(this.joint(this.torso), trunk)),
      top = upper.clone().multiply(about(this.joint(this.head), skull));
    for (let p = 0; p < this.P; p++) {
      if (this.clip.parts[p] === 'root') continue;
      const leg = this.legs.findIndex(chain => chain.includes(p));
      const owner =
        leg >= 0
          ? swings
            ? body.clone().multiply(about(this.joint(this.legs[leg][0]), new Matrix4().makeRotationFromQuaternion(swings[leg])))
            : body
          : p === this.hip
            ? body
            : p === this.head
              ? top
              : p === this.tail && curl
                ? body.clone().multiply(about(tailRoot, curl))
                : upper;
      this.place(frame, p, matrix.multiplyMatrices(owner, this.rest[p]));
    }
  }
  private sink(frame: number, by: number): void {
    for (let p = 0; p < this.P; p++) if (this.clip.parts[p] !== 'root') this.rows[(frame + p) * 16 + 13] -= by;
  }
  private trunkOf(fall: Fall, s: number, rear = 0): Matrix4 {
    return about(this.joint(this.hip), new Matrix4().makeRotationX(fall.roll * s).multiply(new Matrix4().makeRotationZ(fall.pitch * s + rear)));
  }
  /** Turn of an upper arm about its own length against the trunk: past a quarter turn the shoulder wrings to a ribbon. */
  private wrung(arm: Limb, turned: Quaternion): number {
    const turn = Q(matrix.multiplyMatrices(solved[0], local.copy(this.rest[arm.chain[0]]).invert())).premultiply(turned.clone().invert()),
      bone = this.joint(arm.chain[1]).sub(this.joint(arm.chain[0])).normalize();
    return Math.abs(2 * Math.atan2(bone.dot(new Vector3(turn.x, turn.y, turn.z)), turn.w));
  }
  private read(frame: number, arm: Limb): Joints {
    const above = [this.torso, ...arm.chain].map(p => new Matrix4().fromArray(this.rows, (frame + p) * 16));
    return {
      turns: arm.chain.map((_, i) => Q(local.copy(above[i]).invert().multiply(above[i + 1]))),
      shoulder: new Vector3().setFromMatrixPosition(above[1]).applyMatrix4(local.copy(above[0]).invert()),
    };
  }
  /** An arm on its way down, carried by the trunk and turned joint by joint: no elbow swaps sides, no shoulder is wrung. */
  private drop(frame: number, arm: Limb, [from, to]: [Joints, Joints], s: number): void {
    const chain = [this.torso, ...arm.chain],
      socket = arm.socket < 0 ? undefined : new Matrix4().fromArray(this.rows, (frame + arm.chain[2]) * 16).invert().multiply(local.fromArray(this.rows, (frame + arm.socket) * 16)),
      bones = arm.chain.map((_, i) => (i ? new Vector3().setFromMatrixPosition(local.copy(this.rest[chain[i]]).invert().multiply(this.rest[chain[i + 1]])) : from.shoulder.clone().lerp(to.shoulder, s)));
    const swing = (raise: number) => {
      const above = new Matrix4().fromArray(this.rows, (frame + this.torso) * 16);
      let turn: Matrix4 | undefined;
      const worlds = arm.chain.map((_, i) => above.multiply(new Matrix4().compose(bones[i], from.turns[i].clone().slerp(to.turns[i], s), new Vector3(1, 1, 1))).clone());
      if (raise) {
        const shoulder = new Vector3().setFromMatrixPosition(worlds[0]),
          line = new Vector3().setFromMatrixPosition(worlds[2]).sub(shoulder);
        turn = about(shoulder, new Matrix4().makeRotationAxis(new Vector3(-line.z, 0, line.x).normalize(), raise));
      }
      worlds.forEach((m, i) => this.place(frame, arm.chain[i], turn ? m.premultiply(turn) : m));
      if (socket) this.place(frame, arm.socket, worlds[2].clone().multiply(socket));
      return this.lowest(frame, p => p === arm.chain[1] || p === arm.chain[2]);
    };
    // The floor pushes it up about the shoulder.
    if (swing(0) > -0.004) return;
    let under = 0,
      over = 0;
    while (over < 1.6 && swing((over += 0.1)) < 0) under = over;
    for (let k = 0; k < 7; k++) {
      const middle = (under + over) / 2;
      if (swing(middle) < 0) under = middle;
      else over = middle;
    }
    swing(over);
  }
  /**
   * A dead arm: the elbow lies on the floor too, on the side where the shoulder is wrung least, and the hand drops flat.
   * Moves the wrist to the floor.
   */
  private limp(frame: number, arm: Limb, wrist: Vector3, turned: Quaternion, laid = false): void {
    const [upper, fore, hand] = arm.chain,
      row = (frame + upper) * 16,
      shoulder = this.rows.slice(row, row + 16),
      line = wrist
        .clone()
        .sub(new Vector3().fromArray(shoulder, 12))
        .normalize(),
      above = new Vector3(0, 1, 0).addScaledVector(line, -line.y).normalize(),
      aside = new Vector3().crossVectors(line, above);
    const lay = (pose: Pose, times: number, parts: number[]) => {
      for (let n = 0; n <= times; n++) {
        this.rows.set(shoulder, row);
        this.reach(frame, arm, pose);
        if (n < times) pose.target.y -= this.lowest(frame, p => parts.includes(p));
      }
    };
    let least = Infinity,
      best: Pose = { target: wrist, lift: 1 };
    // On its back the arm also seeks where it lies: with the wrist held to one spot the elbow props the forearm up.
    const seat = new Vector3().fromArray(shoulder, 12),
      spots = laid
        ? [-0.7, -0.35, 0, 0.35, 0.7].flatMap(way =>
            [0.75, 0.9, 1.05].map(far => ({ spot: wrist.clone().sub(seat).setY(0).normalize().multiplyScalar(far).applyAxisAngle(new Vector3(0, 1, 0), way).add(seat).setY(wrist.y), off: 0.25 * Math.abs(way) })),
          )
        : [{ spot: wrist, off: 0 }];
    for (const { spot, off } of spots)
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2,
          pose: Pose = { target: spot.clone(), lift: 1, elbow: above.clone().multiplyScalar(Math.cos(a)).addScaledVector(aside, Math.sin(a)) };
        lay(pose, 4, [fore]);
        const cost = off + 2 * Math.max(0, this.wrung(arm, turned) - 0.9) + 8 * Math.abs(this.rows[(frame + fore) * 16 + 13] - 0.06) + (laid ? 8 : 4) * Math.abs(this.rows[(frame + hand) * 16 + 13] - (laid ? 0.06 : 0));
        if (cost < least) [least, best] = [cost, pose];
      }
    lay(best, 0, []);
    const bone = new Vector3()
        .fromArray(this.rows, (frame + hand) * 16 + 12)
        .sub(new Vector3().fromArray(this.rows, (frame + fore) * 16 + 12))
        .normalize(),
      hinge = new Vector3(bone.z, 0, -bone.x).normalize();
    least = Infinity;
    let flop = new Quaternion();
    for (let bend = -5; bend <= 5; bend++)
      for (let roll = -5; roll <= 5; roll++) {
        best.flop = new Quaternion().setFromAxisAngle(hinge, bend * 0.2).multiply(new Quaternion().setFromAxisAngle(bone, roll * 0.2));
        lay(best, 0, []);
        const { low, mean } = this.heights(frame, p => p === hand),
          cost = mean - low + 0.7 * Math.max(0, -low) + 0.004 * (Math.abs(bend) + Math.abs(roll));
        if (cost < least) [least, flop] = [cost, best.flop];
      }
    best.flop = flop;
    lay(best, 3, [fore, hand]);
    wrist.copy(best.target);
  }
  /** Let the pieces of a fallen body sink onto the floor one by one; `frame` serves as the workspace. */
  lieDown(frame: number, drawn: Fall): Lying {
    const still = new Matrix4(),
      fall = { ...drawn };
    const isTrunk = (p: number) => p === this.hip || p === this.torso;
    // Chest and rump both reach the floor: neither carries the body like a bridge.
    const flat = (a: number) => {
      fall.pitch = drawn.pitch + a;
      this.compose(frame, this.trunkOf(fall, 1), still, still);
      // On its back the hump of the shoulders carries it: the rump stays a hand's breadth higher, or it would sit.
      return this.lowest(frame, p => p === this.hip) - this.lowest(frame, p => p === this.torso) - (drawn.pitch > 1 ? 0.24 : 0);
    };
    if (!drawn.laid) flat(settle(flat, 0.9));
    const body = this.trunkOf(fall, 1),
      turned = Q(body);
    let skull = Q(euler(fall.head[1], 0, fall.head[0]));
    const swings = fall.legs.map(a => Q(euler(0, 0, a)));
    let curl = new Quaternion();
    const pose = () => this.compose(frame, body, still, new Matrix4().makeRotationFromQuaternion(skull), swings, new Matrix4().makeRotationFromQuaternion(curl));
    pose();
    const floor = this.lowest(frame, isTrunk);
    /** Turn about a level world axis through a joint, expressed in the body's own space. */
    const level = (from: number, to: number, angle: number) => {
      const a = new Vector3().fromArray(this.rows, (frame + from) * 16 + 12),
        b = new Vector3()
          .fromArray(this.rows, (frame + to) * 16 + 12)
          .sub(a)
          .setY(0)
          .normalize();
      const world = new Quaternion().setFromAxisAngle(new Vector3(b.z, 0, -b.x), angle);
      return turned.clone().invert().multiply(world).multiply(turned);
    };
    const neck = skull.clone(),
      nod = level(this.torso, this.head, 1);
    const axis = new Vector3(nod.x, nod.y, nod.z).normalize();
    const lifted = (a: number) => {
      skull = new Quaternion().setFromAxisAngle(axis, a).multiply(neck);
      pose();
      return this.lowest(frame, p => p === this.head) - floor;
    };
    if (fall.laid) {
      // On its back the skull rolls back to where its weight lies lowest, the mane pressed into the floor.
      let low = Infinity,
        found = 0;
      for (let a = -1.2; a <= 1.2; a += 0.06) {
        const rest = lifted(a),
          sag = this.heights(frame, p => p === this.head).mean - floor + 3 * Math.max(0, -0.05 - rest) + 0.05 * Math.abs(a);
        if (sag < low) [low, found] = [sag, a];
      }
      lifted(found);
    } else lifted(settle(lifted, 1.9, Math.abs(fall.pitch) < 1));
    for (const [i, chain] of this.legs.entries()) {
      const own = swings[i].clone(),
        turn = level(chain[0], chain[2], 1),
        hinge = new Vector3(turn.x, turn.y, turn.z).normalize();
      const height = (a: number) => {
        swings[i] = new Quaternion().setFromAxisAngle(hinge, a).multiply(own);
        pose();
        return (
          this.lowest(frame, p => p === chain[1] || p === chain[2]) -
          Math.min(
            floor,
            this.lowest(frame, p => p === this.head),
          )
        );
      };
      height(settle(height, 1.7));
    }
    pose();
    this.sink(frame, this.bodyLow(frame));
    if (fall.tail) curl = this.layTail(frame, fall.tail, curl, show => { curl = show; pose(); });
    const { wrists, hang } = this.layArms(frame, fall, turned);
    return { fall, skull, swings, wrists, curl, hang };
  }
  /** Tips the curled tail over about the line of the back until it lies on the floor; `show` draws the body with a curl. */
  private layTail(frame: number, tail: [number, number], start: Quaternion, show: (curl: Quaternion) => void): Quaternion {
    const [aside, over] = tail,
      down = this.bodyLow(frame);
    let best = Infinity,
      found = start;
    const shanks: Vector3[] = [];
    this.heights(frame, p => this.legs.some(chain => p === chain[1] || p === chain[2]), shanks);
    /** Metres the tail comes too close to a shin or foot: it must not pass through them. */
    const crossed = () => {
      const points: Vector3[] = [];
      this.heights(frame, p => p === this.tail, points);
      let near = Infinity;
      for (const a of points) for (const b of shanks) near = Math.min(near, a.distanceToSquared(b));
      return Math.max(0, 0.07 - Math.sqrt(near));
    };
    for (let k = -9; k <= 9; k++)
      for (const lean of [-0.6, -0.3, 0, 0.3, 0.6, 10]) {
        // At 10 the tail swings out on the other side instead.
        const side = Math.abs(lean) > 1 ? -1 : 1;
        const curl = Q(euler(side * over + k * 0.17, 0, side < 0 ? 0 : lean)).multiply(Q(euler(0, side * aside, 0)));
        show(curl);
        const off = Math.abs(this.lowest(frame, p => p === this.tail) - this.bodyLow(frame)) + 0.003 * Math.abs(k) + 0.006 * (side > 0 ? Math.abs(lean) : 0) + 2 * crossed();
        if (off < best) [best, found] = [off, curl];
      }
    show(found);
    this.sink(frame, this.bodyLow(frame) - down);
    this.sink(frame, this.lowest(frame, p => !this.armParts.has(p)));
    return found;
  }
  /** Where the wrists of a body lying at `frame` come to rest, and each arm as it stands and as it lies. */
  private layArms(frame: number, fall: Fall, turned: Quaternion): Pick<Lying, 'wrists' | 'hang'> {
    const still = new Matrix4();
    const shoulders = this.arms.map(arm => this.rows.slice((frame + arm.chain[0]) * 16, (frame + arm.chain[0]) * 16 + 16));
    const wrists = this.arms.map((arm, i) => {
      const shoulder = new Vector3().fromArray(this.rows, (frame + arm.chain[0]) * 16 + 12),
        target = new Vector3(shoulder.x + fall.arms[i][0], 0.2, shoulder.z + arm.sign * fall.arms[i][1]);
      for (let k = 0; k < 6; k++) {
        this.reach(frame, arm, { target, lift: 1 });
        target.y -= this.lowest(frame, p => p === arm.chain[1] || p === arm.chain[2]);
      }
      return target;
    });
    if (this.build.bounds)
      for (const [i, arm] of this.arms.entries()) {
        this.rows.set(shoulders[i], (frame + arm.chain[0]) * 16);
        this.limp(frame, arm, wrists[i], turned, fall.laid);
      }
    const down = this.build.bounds ? this.arms.map(arm => this.read(frame, arm)) : [];
    if (this.build.bounds) {
      this.compose(frame, still, still, still);
      for (const arm of this.arms) this.reach(frame, arm, { target: planted(arm.sign), lift: 0 });
    }
    return { wrists, hang: down.map((lies, i) => [this.read(frame, this.arms[i]), lies]) };
  }
  /** One moment of a fall: the body turned down onto the floor, the arms after it. */
  fallRow(frame: number, name: string, t: number, lying: Lying): void {
    const rise = name === 'infection-rise' || name === 'get-up',
      thrown = name === 'knockdown' || name === 'flung',
      s = rise ? 1 - ease(0.1, 0.9, t) : ease(thrown ? 0 : 0.08, thrown ? 0.88 : 0.78, t),
      rear = rise ? 0 : lying.fall.rear * Math.sin(Math.PI * Math.min(1, t / 0.45));
    const part = (q: Quaternion) => new Quaternion().slerp(q, s);
    this.compose(
      frame,
      this.trunkOf(lying.fall, s, rear),
      new Matrix4(),
      new Matrix4().makeRotationFromQuaternion(part(lying.skull)),
      lying.swings.map(part),
      this.tail < 0 ? undefined : new Matrix4().makeRotationFromQuaternion(part(lying.curl)),
    );
    this.sink(
      frame,
      this.lowest(frame, p => !this.armParts.has(p)),
    );
    for (const [i, arm] of this.arms.entries()) {
      if (lying.hang[i]) {
        // Dying, the arms come to rest a little after the body.
        this.drop(frame, arm, lying.hang[i], rise || thrown ? s : ease(0.08, 0.98, t));
        continue;
      }
      const goal: Pose = { target: planted(arm.sign).lerp(lying.wrists[i], s), lift: s };
      // A limb on its way down gives way at the floor.
      for (let k = 0; k < 3; k++) {
        this.reach(frame, arm, goal);
        const low = this.lowest(frame, p => p === arm.chain[1] || p === arm.chain[2]);
        if (low > -0.004) break;
        goal.target.y -= low;
      }
    }
    if (name === 'flung') this.sink(frame, -0.34 * Math.sin(Math.PI * Math.min(1, t / 0.6)));
  }
  /** One moment on four limbs. */
  standRow(frame: number, name: string, t: number, gait: Gaits[string] | undefined): void {
    const trunk = this.build.trunk?.(name, t) ?? standing(name, t),
      curl = this.build.tail && new Matrix4().makeRotationFromEuler(this.build.tail(name, t));
    if (trunk) {
      const crouch = this.build.crouch?.(name) ?? 0;
      this.compose(frame, new Matrix4().makeTranslation(0, -crouch, 0), euler(trunk.roll, trunk.yaw, trunk.pitch), euler(0, trunk.look, trunk.nod), undefined, curl);
      if (crouch) for (const leg of this.hind) this.reach(frame, leg, { target: this.joint(leg.chain[2]), lift: 0 });
    }
    else if (name === 'crawl') this.crawlRow(frame, t, gait!, curl);
    else if (gait) this.gaitRow(frame, name, t, gait, curl);
    for (const [i, arm] of this.arms.entries()) {
      const goal: Pose = { target: planted(arm.sign), lift: 0 };
      if (gait) goal.target = step((t + 1 - i * gait.lag) % 1, gait, arm.sign);
      else if (this.build.hand?.(name, t, arm.sign)) Object.assign(goal, this.build.hand(name, t, arm.sign));
      else if ((name === 'windup' || name === 'swing') && arm.sign > 0) keyed(name === 'windup' ? cocked : strike, t, 1, goal.target);
      if (!goal.lift) goal.lift = raised(goal.target.y);
      this.reach(frame, arm, goal);
    }
  }
  private crawlRow(frame: number, t: number, gait: Gaits[string], curl?: Matrix4): void {
    const sway = Math.sin(t * Math.PI * 2);
    const low = about(this.joint(this.hip), euler(0.05 * sway, 0, -0.5)),
      drag = [1, -1].map(side => Q(euler(0, 0, -0.72 + 0.07 * side * sway)));
    this.compose(frame, low, euler(0.09 * (this.build.bounds ? sway : 0), 0, 0), euler(0, 0.08 * sway, 0.42), drag, curl);
    this.sink(
      frame,
      this.lowest(frame, p => !this.armParts.has(p)),
    );
    // The hind feet push in turn with the opposite hand.
    if (this.build.bounds)
      for (const [i, leg] of this.hind.entries()) {
        const u = (t + 0.5 + i * 0.5) % 1,
          s = Math.max(0, (u - gait.duty) / (1 - gait.duty)),
          x = u < gait.duty ? 0.5 - u / gait.duty : -0.5 + s * s * (3 - 2 * s),
          ankle = this.joint(leg.chain[2]).add(new Vector3(-0.22 + gait.travel * x, 0.1 * Math.sin(Math.PI * s), 0.1 * leg.sign));
        this.reach(frame, leg, { target: ankle, lift: 0.5 * Math.sin(Math.PI * s) });
      }
  }
  /** A trunk that sways over the loaded fist, with the hind feet planted under it. */
  private gaitRow(frame: number, name: string, t: number, gait: Gaits[string], curl?: Matrix4): void {
    const beat = t * Math.PI * 2,
      bounds = gait.lag !== 0.5,
      walks = bounds ? 0.3 : (gait.sway ?? 1),
      own = this.build.bounds?.[name],
      leap = Math.cos((t - 0.17) * Math.PI * 2),
      { sink: drop, pitch } = own ? { sink: 0.13 + (own.low ?? 0) + own.hop * leap, pitch: (own.lean ?? 0) - own.pitch * leap } : bounds ? gallop(t) : { sink: 0.055 + 0.012 * Math.cos(2 * beat), pitch: 0 };
    const body = new Matrix4().makeTranslation(0, -drop, 0);
    this.compose(
      frame,
      body,
      euler(-(own?.sway ?? 0.05 * walks) * Math.cos(beat - 1.95), 0.05 * walks * Math.sin(beat), 0.02 * walks * Math.sin(2 * beat) + pitch),
      euler(0.03 * walks * Math.cos(beat - 1.95), 0, 0.03 * Math.sin(2 * beat - 0.6) - pitch * 0.7 + (own?.nod ?? gait.hang ?? 0)),
      undefined,
      curl,
    );
    const push = own ? { travel: own.travel * 0.8, duty: gait.duty * 0.8, lag: own.rear, start: 0.47, lift: 0.17 + own.hop } : treads(name, gait);
    for (const [i, leg] of this.hind.entries()) {
      const u = (t + 2 - push.start - i * push.lag) % 1,
        s = Math.max(0, (u - push.duty) / (1 - push.duty)),
        x = u < push.duty ? 0.5 - u / push.duty : -0.5 + s * s * (3 - 2 * s),
        ankle = this.joint(leg.chain[2]).add(new Vector3(0.05 + push.travel * x, push.lift * Math.sin(Math.PI * s), 0));
      this.reach(frame, leg, { target: ankle, lift: 0.35 * Math.sin(Math.PI * s) });
    }
  }
}

/**
 * A knuckle walker stands, walks and falls on its fists. Its clips are posed from its own stance (the gaits keep the
 * donor's legs) and every arm is solved from the shoulder to a fist on the floor or on the path of its strike.
 */
export function settleKnuckles(clip: CrowdClip, geometry: BufferGeometry, names: readonly string[], build: Build = {}): void {
  const { size = 1, gaits = apeGaits, falls = apeFalls } = build;
  if (size !== 1) {
    // Pose it at the gorilla's size: only distances change.
    const small = (clip.binds as Float32Array).slice(),
      grow = (m: Float32Array, by: number) => m.forEach((v, i) => i % 16 > 11 && i % 16 < 15 && (m[i] = v * by)),
      big = geometry.clone().scale(1 / size, 1 / size, 1 / size);
    grow(clip.binds as Float32Array, 1 / size);
    grow(clip.matrices as Float32Array, 1 / size);
    settleKnuckles(clip, big, names, { ...build, size: 1 });
    big.dispose();
    (clip.binds as Float32Array).set(small);
    grow(clip.matrices as Float32Array, size);
    return;
  }
  const walker = new KnuckleWalker(clip, geometry, build);
  for (const [index, name] of names.entries()) {
    if (/^(npc-|civ-|dog-|zebra-|ally-|parcel-)/.test(name)) continue;
    const P = clip.parts.length,
      start = index * framesPerClip * P,
      lying = falls[name] && walker.lieDown(start + (framesPerClip - 1) * P, falls[name]);
    for (let f = 0; f < framesPerClip; f++) {
      const t = f / (framesPerClip - 1);
      if (lying) walker.fallRow(start + f * P, name, t, lying);
      else walker.standRow(start + f * P, name, t, gaits[name]);
    }
  }
}
