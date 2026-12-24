import { type BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { type CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { premultiplyRow } from '../skinnedCrowd';
import { ease } from './pose';
import { supportHeight } from './animalRecovery';

/**
 * Whole-body posing of four-legged atlas rows, joint by joint from the standing idle pose (+x forward, +y up,
 * +z right; positive pitch = nose up / foot forward), with solved legs. Used by the infected elephant and lion.
 */

export const legs = ['FL', 'FR', 'BL', 'BR'] as const;
export type Leg = (typeof legs)[number];
/** arch: the back hollows (positive) or rounds, turning chest and hips against each other; twist: chest yaw over the hips.
 * low: a gait (> 0); the body comes down by this share of what the legs need to reach their spots on the road, and a hanging foot (t < 0)
 * turns over its toes.
 * x/y: foot offset from its standing spot; a/b: folded upper/lower angles, blended in by k; t: foot pitch; s: splay. */
type Field =
  | 'x' | 'y' | 'z' | 'pitch' | 'roll' | 'yaw' | 'fall' | 'air' | 'seat' | 'arch' | 'twist'
  | 'np' | 'ny' | 'nr' | 'hp' | 'hy' | 'jaw'
  | 'tp' | 'ty' | 'cp' | 'cy'
  | 'ear' | 'fold' | 'wp' | 'wy'
  | 'low'
  | `${Leg}${'x' | 'y' | 'a' | 'b' | 'k' | 't' | 's'}`;
export type Pose = Partial<Record<Field, number>>;
export type Keys = readonly (readonly [number, Pose])[];

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const wrap = (t: number) => t - Math.floor(t);

/** Monotone cubic through keyed poses: no overshoot, no velocity jumps. */
export function keyed(keys: Keys, t: number): Pose {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i],
    [t1, b] = keys[i + 1];
  const h = t1 - t0,
    u = clamp((t - t0) / h);
  const out: Pose = {};
  for (const f of new Set(keys.flatMap(([, pose]) => Object.keys(pose) as Field[]))) {
    const v0 = a[f] ?? 0,
      v1 = b[f] ?? 0,
      d = (v1 - v0) / h;
    const tangent = (before: number, after: number) => (before * after <= 0 ? 0 : (2 * before * after) / (before + after));
    const m0 = i ? tangent((v0 - (keys[i - 1][1][f] ?? 0)) / (t0 - keys[i - 1][0]), d) : 0;
    const m1 = i + 2 < keys.length ? tangent(d, ((keys[i + 2][1][f] ?? 0) - v1) / (keys[i + 2][0] - t1)) : 0;
    const u2 = u * u,
      u3 = u2 * u;
    out[f] = (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * v1 + (u3 - u2) * h * m1;
  }
  return out;
}

export function each(names: readonly Leg[], values: Partial<Record<'x' | 'y' | 'a' | 'b' | 'k' | 't' | 's', number>>): Pose {
  const out: Pose = {};
  for (const leg of names) for (const [key, v] of Object.entries(values)) out[`${leg}${key}` as Field] = v;
  return out;
}
export const front = ['FL', 'FR'] as const,
  hind = ['BL', 'BR'] as const,
  left = ['FL', 'BL'] as const,
  right = ['FR', 'BR'] as const;
export const folded = (frontA: number, frontB: number, hindA: number, hindB: number): Pose => ({
  ...each(front, { k: 1, a: frontA, b: frontB }),
  ...each(hind, { k: 1, a: hindA, b: hindB }),
});

const parentOf: Record<string, string> = {
  hip: 'root', torso: 'hip', body: 'torso', neck: 'body', head: 'neck', trunk: 'head', trunkTip: 'trunk', jaw: 'head',
  earL: 'head', earR: 'head', tail: 'hip', backpackSocket: 'torso', stump_head: 'neck',
  ...Object.fromEntries(
    ['L', 'R'].flatMap(s => [
      [`arm${s}`, 'torso'], [`legF${s}`, `arm${s}`], [`foreArm${s}`, `legF${s}`], [`hand${s}`, `foreArm${s}`], [`pawF${s}`, `hand${s}`],
      [`leg${s}`, 'hip'], [`legB${s}`, `leg${s}`], [`shin${s}`, `legB${s}`], [`foot${s}`, `shin${s}`], [`pawB${s}`, `foot${s}`],
      [`stump_arm${s}`, 'torso'], [`stump_foreArm${s}`, `legF${s}`], [`stump_leg${s}`, 'hip'],
    ]),
  ),
};

/** The leg swings sideways at the hip, or its foot would slide along as the body sways over it. Lays `reach` (hip to foot) into the
 * plane the leg folds in, `aside` of the hip, and returns the roll of that plane. */
export function swingAside(reach: Vector3, aside: number, weight: number): number {
  const down = -Math.sqrt(Math.max(0, reach.y * reach.y + reach.z * reach.z - aside * aside)),
    roll = Math.atan2(reach.z, -reach.y) - Math.atan2(aside, -down);
  reach.set(reach.x, reach.y + (down - reach.y) * weight, 0);
  return roll * weight;
}

export type Build = {
  poseOf: (name: string, t: number) => Pose | undefined;
  /** Which way each leg's middle joint folds (1 forward, -1 back) from its true standing angles; without it the
   * legs count as straight pillars whose knees fold forward. */
  knees?: Record<Leg, 1 | -1>;
  /** Shortest foot-to-hip distance beyond the difference of the two leg bones. */
  slack?: number;
  /** How far (m) a shoulder or hip may ride up in the body so that the leg under it stands straight. */
  girdle?: number;
};
const frontHalf = /^(torso|body|neck|head|jaw|ear[LR]|trunk|trunkTip|arm[LR]|legF[LR]|foreArm[LR]|hand[LR]|pawF[LR]|backpackSocket|stump_(arm|foreArm)[LR]|stump_head)$/;

/** Joints of each leg: root, upper and lower bone, ankle, paw. */
export const legChains = {
  FL: ['armL', 'legFL', 'foreArmL', 'handL', 'pawFL'],
  FR: ['armR', 'legFR', 'foreArmR', 'handR', 'pawFR'],
  BL: ['legL', 'legBL', 'shinL', 'footL', 'pawBL'],
  BR: ['legR', 'legBR', 'shinR', 'footR', 'pawBR'],
} as const;

/** Every part after the one it hangs on. */
function fromTheRoot(parents: readonly number[]): number[] {
  const order: number[] = [];
  const visit = (i: number) => {
    if (order.includes(i)) return;
    if (parents[i] >= 0) visit(parents[i]);
    order.push(i);
  };
  parents.forEach((_, i) => visit(i));
  return order;
}

const x = new Vector3(1, 0, 0),
  z = new Vector3(0, 0, 1),
  frame = new Matrix4(),
  euler = new Euler(),
  tip = new Vector3();
const angle = (v: Vector3) => Math.atan2(v.y, v.x);
/** How much a foot still belongs to the road: a lifted one neither pulls the body down nor turns over its toes. */
const grounded = (y: number) => 1 - ease(0, 0.12, y);

/** The skeleton of one baked figure, posed row by row from its standing frame. */
class Quadruped {
  private readonly parts: CrowdClip['parts'];
  private readonly binds: NonNullable<CrowdClip['binds']>;
  private readonly rest: readonly Matrix4[];
  private readonly parents: readonly number[];
  private readonly order: readonly number[];
  /** How far the toes stand out in front of the ankle, and the ankle above them. */
  private readonly toes: Record<string, { front: number; height: number }>;
  private readonly ahead: readonly boolean[];
  private readonly world: readonly Matrix4[];
  private readonly pivot: Vector3;
  private readonly skin: Float32Array;
  private readonly body = new Matrix4();
  private readonly inverse = new Matrix4();
  private readonly chest = new Matrix4();
  private readonly rump = new Matrix4();
  private readonly lifted = new Vector3();
  private readonly turns = new Map<number, Quaternion>();
  private readonly placed = new Map<number, Matrix4>();
  private readonly knees: Build['knees'];
  private readonly slack: number;
  private readonly girdle: number;

  constructor(
    clip: CrowdClip,
    private readonly matrices: Float32Array,
    private readonly geometry: BufferGeometry,
    { knees, slack = 0.25, girdle = 0 }: Build,
  ) {
    this.knees = knees;
    this.slack = slack;
    this.girdle = girdle;
    const { parts } = clip,
      width = parts.length * 16;
    this.parts = parts;
    this.binds = clip.binds!;
    this.skin = new Float32Array(width);
    // The standing frame of the baked idle is what every row is posed from.
    const idle = clip.matrices.slice(infectedClips.indexOf('idle') * framesPerClip * width).slice(0, width) as Float32Array;
    this.rest = parts.map((_, i) => new Matrix4().fromArray(idle, i * 16));
    this.parents = parts.map(name => this.index(parentOf[name] ?? (name === 'root' ? '' : 'root')));
    this.order = fromTheRoot(this.parents);
    this.world = parts.map(() => new Matrix4());
    this.ahead = parts.map(name => frontHalf.test(name));
    this.pivot = new Vector3(-0.1, this.at('torso').y, 0);
    this.toes = this.measureToes();
  }
  private index(name: string): number {
    return this.parts.indexOf(name);
  }
  private at(name: string): Vector3 {
    return new Vector3().setFromMatrixPosition(this.rest[this.index(name)]);
  }
  private measureToes() {
    const { position } = this.geometry.attributes,
      owner = this.geometry.attributes._parts ?? this.geometry.attributes._part_index;
    return Object.fromEntries(
      legs.map(leg => {
        const paw = this.index(legChains[leg][4]),
          ankle = this.at(legChains[leg][3]);
        const drawn = new Matrix4().fromArray(this.binds, paw * 16).premultiply(this.rest[paw]);
        let front = 0;
        for (let i = 0; i < position.count; i++)
          if (owner.getX(i) === paw && tip.fromBufferAttribute(position, i).applyMatrix4(drawn).y < 0.04)
            front = Math.max(front, tip.x - ankle.x);
        return [leg, { front, height: ankle.y }];
      }),
    );
  }
  /** Where an ankle goes as its foot turns over the toes. */
  private tiptoe(leg: Leg, t: number, out: Vector3): Vector3 {
    const { front, height } = this.toes[leg],
      s = Math.sin(-t),
      c = 1 - Math.cos(t);
    return t < 0 ? out.set(front * c + height * s, front * s - height * c, 0) : out.set(0, 0, 0);
  }
  /** Poses one row and seats it on the road. */
  pose(row: number, p: Pose): void {
    const v = (f: Field) => p[f] ?? 0,
      { parts, matrices } = this;
    this.placeBody(v);
    if (v('low')) this.lowerBody(v);
    this.turnParts(v);
    for (const leg of legs) this.placeLeg(leg, v);
    this.followParents();
    for (let i = 0; i < parts.length; i++) frame.multiplyMatrices(this.body, this.ahead[i] ? this.chest : this.rump).multiply(this.world[i]).toArray(matrices, row + i * 16);
    const seat = clamp(v('seat'));
    premultiplyRow(matrices, this.skin, this.binds, row, parts.length, 0);
    const support = supportHeight(this.geometry, this.skin, true);
    // A fallen body rests on its drawn surface; a standing one never pushes a sole or tusk under the road.
    const lift = v('air') - (support > 0 ? support * seat : support);
    for (let j = 13; j < parts.length * 16; j += 16) matrices[row + j] += lift;
  }
  private placeBody(v: (f: Field) => number): void {
    const { pivot } = this;
    this.body
      .makeTranslation(pivot.x, pivot.y, 0)
      .multiply(frame.makeRotationX(v('fall')))
      .multiply(frame.makeTranslation(v('x'), v('y'), v('z')))
      .multiply(frame.makeRotationFromEuler(euler.set(v('roll'), v('yaw'), v('pitch'), 'YZX')))
      .multiply(frame.makeTranslation(-pivot.x, -pivot.y, 0));
    // Chest and hips turn against each other about the middle of the back.
    const back = this.at('torso');
    for (const [half, way] of [[this.chest, 1], [this.rump, -1]] as const)
      half
        .makeTranslation(back.x, back.y, 0)
        .multiply(frame.makeRotationFromEuler(euler.set(0, way > 0 ? v('twist') : 0, way * v('arch'), 'YZX')))
        .multiply(frame.makeTranslation(-back.x, -back.y, 0));
  }
  /** Brings the body down until the feet that stand reach the road. */
  private lowerBody(v: (f: Field) => number): void {
    for (let pass = 0; pass < 2; pass++) {
      let short = 0;
      for (const leg of legs) {
        const [, upper, lower, ankle] = legChains[leg],
          foot = this.at(ankle);
        const [thigh, shin] = [this.at(upper), this.at(lower)].map((from, i, joints) => (joints[i + 1] ?? foot).clone().sub(from).setZ(0).length());
        const hip = this.at(upper).applyMatrix4(this.inverse.multiplyMatrices(this.body, front.includes(leg as 'FL') ? this.chest : this.rump));
        const near = grounded(v(`${leg}y`));
        foot.addScaledVector(this.tiptoe(leg, v(`${leg}t`), tip), near);
        const aside = foot.x + v(`${leg}x`) - hip.x,
          full = thigh + shin - 0.01;
        short = Math.max(short, near * (hip.y - foot.y - v(`${leg}y`) - Math.sqrt(Math.max(0, full * full - aside * aside))));
      }
      this.body.elements[13] -= short * v('low');
    }
  }
  private turn(name: string, pitch: number, yaw = 0, roll = 0): void {
    const i = this.index(name);
    if (i >= 0 && (pitch || yaw || roll)) this.turns.set(i, new Quaternion().setFromEuler(euler.set(roll, yaw, pitch, 'YZX')));
  }
  private turnParts(v: (f: Field) => number): void {
    this.turns.clear();
    this.placed.clear();
    this.turn('neck', v('np'), v('ny'), v('nr'));
    this.turn('head', v('hp'), v('hy'));
    this.turn('jaw', v('jaw'));
    this.turn('trunk', v('tp'), v('ty'));
    this.turn('trunkTip', v('cp'), v('cy'));
    // `ear` spreads (positive) or lays back the fans; `fold` presses them to the neck of a fallen body.
    this.turn('earL', 0, -0.6 * v('ear') + 0.75 * v('fold'));
    this.turn('earR', 0, 0.6 * v('ear') - 0.75 * v('fold'));
    this.turn('tail', v('wp'), 0, v('wy'));
  }
  private placeLeg(leg: Leg, v: (f: Field) => number): void {
    const [joint, upper, lower, ankle, paw] = legChains[leg];
    const hip = this.at(upper),
      knee = this.at(lower),
      foot = this.at(ankle);
    const u = knee.clone().sub(hip).setZ(0),
      l = foot.clone().sub(knee).setZ(0);
    // Foot targets are on the road; a falling body carries them with it.
    this.inverse.multiplyMatrices(this.body, front.includes(leg as 'FL') ? this.chest : this.rump).invert();
    const target = new Vector3(foot.x + v(`${leg}x`), foot.y + v(`${leg}y`), foot.z)
      .addScaledVector(this.tiptoe(leg, v(`${leg}t`), tip), Math.sign(v('low')) * grounded(v(`${leg}y`)))
      .applyMatrix4(this.inverse);
    const reach = target.sub(hip);
    const k = clamp(v(`${leg}k`)),
      stands = (1 - k) * (1 - clamp(v('seat'))),
      sideways = swingAside(reach, foot.z - hip.z, stands);
    const l1 = u.length(),
      l2 = l.length();
    if (this.girdle) {
      const full = l1 + l2 - 0.004,
        rise = clamp(Math.sqrt(Math.max(0, full * full - reach.x * reach.x)) + reach.y, 0, this.girdle) * stands * grounded(v(`${leg}y`));
      reach.y -= rise;
      this.lifted.set(0, rise, 0);
    }
    const d = clamp(reach.length(), Math.abs(l1 - l2) + this.slack, l1 + l2 - 0.002);
    const bend = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
    const a0 = angle(reach) + bend * (this.knees?.[leg] ?? 1);
    const end = reach.setLength(d),
      elbow = new Vector3(Math.cos(a0) * l1, Math.sin(a0) * l1, 0);
    // The standing legs are not quite straight: solve the change from their own pose.
    const d0 = clamp(foot.clone().sub(hip).setZ(0).length(), 0, l1 + l2 - 0.002);
    const bend0 = Math.acos(clamp((l1 * l1 + d0 * d0 - l2 * l2) / (2 * l1 * d0), -1, 1));
    const a00 = this.knees ? angle(u) : angle(foot.clone().sub(hip)) + bend0;
    const b00 = this.knees ? angle(l) : angle(foot.clone().sub(hip).setZ(0).setLength(d0).sub(new Vector3(Math.cos(a00) * l1, Math.sin(a00) * l1, 0)));
    const a = (a0 - a00) * (1 - k) + v(`${leg}a`) * k;
    const b = (angle(end.sub(elbow)) - b00) * (1 - k) + (v(`${leg}a`) + v(`${leg}b`)) * k;
    const roll = new Quaternion().setFromAxisAngle(x, -v(`${leg}s`) - sideways);
    const qa = roll.clone().multiply(new Quaternion().setFromAxisAngle(z, a)),
      qb = roll.clone().multiply(new Quaternion().setFromAxisAngle(z, b));
    // Joint offsets come from the standing pose; the raised joint carries the whole leg.
    const kneeAt = knee.clone().sub(hip).applyQuaternion(qa).add(hip).add(this.lifted);
    const footAt = foot.clone().sub(knee).applyQuaternion(qb).add(kneeAt);
    // Planted and stepping feet stay level with the road; folded ones follow the shin.
    const qt = new Quaternion()
      .setFromAxisAngle(x, -v(`${leg}s`) - stands * v('roll'))
      .multiply(
        new Quaternion().setFromAxisAngle(
          z,
          v(`${leg}t`) - (v('pitch') + (front.includes(leg as 'FL') ? 1 : -1) * v('arch')) * (1 - k) + k * b * 0.8,
        ),
      );
    const place = (name: string, position: Vector3, q: Quaternion) => {
      const i = this.index(name);
      if (i < 0) return;
      const matrix = this.rest[i].clone();
      matrix.premultiply(frame.makeRotationFromQuaternion(q)).setPosition(position);
      this.placed.set(i, matrix);
    };
    hip.add(this.lifted);
    place(joint, hip, qa);
    place(upper, hip, qa);
    place(lower, kneeAt, qb);
    place(ankle, footAt, qt);
    place(paw, footAt, qt);
  }
  /** Forward kinematics: each part keeps its standing offset from its parent, turned about its own joint. */
  private followParents(): void {
    for (const i of this.order) {
      const parent = this.parents[i];
      const solved = this.placed.get(i);
      if (solved) this.world[i].copy(solved);
      else {
        if (parent >= 0) this.world[i].copy(this.rest[parent]).invert().premultiply(this.world[parent]).multiply(this.rest[i]);
        else this.world[i].copy(this.rest[i]);
        const q = this.turns.get(i);
        if (q) {
          const joint = new Vector3().setFromMatrixPosition(this.world[i]);
          this.world[i].premultiply(frame.makeRotationFromQuaternion(q).setPosition(joint.clone().sub(joint.clone().applyQuaternion(q))));
        }
      }
    }
  }
}

/** Poses every atlas row `poseOf` answers for from the standing frame of the baked idle, and seats it on the road. */
export function poseQuadruped<T extends CrowdClip>(clip: T, matrices: Float32Array, geometry: BufferGeometry, build: Build): T {
  if (!clip.binds) return { ...clip, matrices };
  const figure = new Quadruped(clip, matrices, geometry, build),
    width = clip.parts.length * 16;
  for (let f = 0; f < clip.frames; f++) {
    const name = infectedClips[Math.floor(f / framesPerClip)];
    if (!name) continue;
    const p = build.poseOf(name, (f % framesPerClip) / (framesPerClip - 1));
    if (p) figure.pose(f * width, p);
  }
  return { ...clip, matrices };
}
