import { Matrix4, Quaternion, Vector3 } from 'three';

/** Angles in radians and offsets in metres from the standing bind. +X is the heading, Y up, Z the bird's right.
 * Positive pitch lifts the beak, positive yaw turns left, positive roll leans right. */
export const stand = {
  x: 0,
  y: 0,
  pitch: 0,
  roll: 0,
  yaw: 0,
  neck: 0,
  neckYaw: 0,
  neckRoll: 0,
  head: 0,
  headYaw: 0,
  headRoll: 0,
  tail: 0,
  tailYaw: 0,
  /** Wings: opened away from the flank, raised, turned around the arm, the wrist's own opening, and the flight
   * feathers rolled past the wrist. */
  openL: 0,
  openR: 0,
  liftL: 0,
  liftR: 0,
  sweepL: 0,
  sweepR: 0,
  wristL: 0,
  wristR: 0,
  tuckL: 0,
  tuckR: 0,
  thighL: 0,
  thighR: 0,
  kneeL: 0,
  kneeR: 0,
  footL: 0,
  footR: 0,
  splayL: 0,
  splayR: 0,
};
export type BirdPose = typeof stand;
export type Side = 'L' | 'R';
export const sides = ['L', 'R'] as const;

const parents: Record<string, string> = {
  hip: 'root',
  torso: 'hip',
  body: 'torso',
  neck: 'torso',
  head: 'neck',
  tail: 'body',
  armL: 'torso',
  armR: 'torso',
  wingL: 'armL',
  wingR: 'armR',
  foreArmL: 'wingL',
  foreArmR: 'wingR',
  handL: 'foreArmL',
  handR: 'foreArmR',
  legL: 'hip',
  legR: 'hip',
  shinL: 'legL',
  shinR: 'legR',
  footL: 'shinL',
  footR: 'shinR',
};
const order = ['root', ...Object.keys(parents)];
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);

export function blend(a: BirdPose, b: BirdPose, t: number): BirdPose {
  const out = { ...a };
  for (const key of Object.keys(out) as (keyof BirdPose)[]) out[key] += (b[key] - a[key]) * t;
  return out;
}

const turned = new Quaternion(),
  part = new Quaternion();
/** Apply turns from the outermost axis inwards. The result is shared scratch. */
function spin(...turns: [Vector3, number][]): Quaternion {
  turned.identity();
  for (const [axis, angle] of turns) if (angle) turned.multiply(part.setFromAxisAngle(axis, angle));
  return turned;
}
/** The local turn of one joint, away from its unrotated bind. `arm` runs from the shoulder to the wing tip. */
export function birdJoint(name: string, p: BirdPose, arm: Vector3): Quaternion {
  const side = name.endsWith('L') ? 'L' : 'R',
    out = side === 'L' ? -1 : 1;
  switch (name.replace(/[LR]$/, '')) {
    case 'hip':
      return spin([Y, p.yaw], [X, p.roll], [Z, p.pitch]);
    case 'neck':
      return spin([Y, p.neckYaw], [X, p.neckRoll], [Z, p.neck]);
    case 'head':
      return spin([Y, p.headYaw], [X, p.headRoll], [Z, p.head]);
    case 'tail':
      return spin([Y, p.tailYaw], [Z, p.tail]);
    case 'arm':
      return spin([X, -out * p[`lift${side}`] * 0.7], [Y, out * p[`open${side}`] * 0.7]);
    case 'wing':
      return spin([X, -out * p[`lift${side}`] * 0.3], [Y, out * p[`open${side}`] * 0.3], [arm, out * p[`sweep${side}`]]);
    case 'foreArm':
      return spin([Y, out * p[`wrist${side}`]], [X, -out * p[`lift${side}`] * 0.18], [arm, out * p[`tuck${side}`]]);
    case 'leg':
      return spin([X, p[`splay${side}`]], [Z, p[`thigh${side}`]]);
    case 'shin':
      return spin([Z, p[`knee${side}`]]);
    case 'foot':
      return spin([Z, p[`foot${side}`]], [X, -p[`splay${side}`] - p.roll]);
    default:
      return spin();
  }
}

/** Forward kinematics on the bind pivots: every joint turns about the point where the drawn body hinges. */
export class BirdRig {
  private readonly rest = new Map<string, Matrix4>();
  private readonly pivot = new Map<string, Vector3>();
  private readonly moved = new Map<string, Matrix4>();
  private readonly at = new Matrix4();
  private readonly back = new Matrix4();
  private readonly arms: Record<Side, Vector3>;
  constructor(
    private readonly parts: string[],
    binds: ArrayLike<number>,
  ) {
    parts.forEach((name, i) => {
      const rest = new Matrix4().fromArray(binds, i * 16).invert();
      this.rest.set(name, rest);
      this.pivot.set(name, new Vector3().setFromMatrixPosition(rest));
      this.moved.set(name, new Matrix4());
    });
    const arm = (side: Side) =>
      this.point(`hand${side}`)
        .clone()
        .sub(this.point(`wing${side}`))
        .normalize();
    this.arms = { L: arm('L'), R: arm('R') };
  }
  point(name: string): Vector3 {
    return this.pivot.get(name)!;
  }
  write(p: BirdPose, target: Float32Array, row: number): void {
    for (const name of order) {
      const moved = this.moved.get(name);
      if (!moved) continue;
      const parent = this.moved.get(parents[name]);
      if (parent) moved.copy(parent);
      else moved.identity();
      const at = this.point(name);
      if (name === 'hip') moved.multiply(this.at.makeTranslation(p.x, p.y, 0));
      moved
        .multiply(this.at.makeRotationFromQuaternion(birdJoint(name, p, this.arms[name.endsWith('L') ? 'L' : 'R'])).setPosition(at))
        .multiply(this.back.makeTranslation(-at.x, -at.y, -at.z));
    }
    this.parts.forEach((name, i) => this.at.multiplyMatrices(this.moved.get(name)!, this.rest.get(name)!).toArray(target, row + i * 16));
  }
  /** Bend one leg so its ankle reaches a point given from the bind ankle. The hock always folds backwards. */
  plant(p: BirdPose, side: Side, x: number, y: number, z: number, toes = 0): void {
    const hip = this.point('hip'),
      leg = this.point(`leg${side}`),
      shin = this.point(`shin${side}`),
      foot = this.point(`foot${side}`);
    const turn = spin([Y, p.yaw], [X, p.roll], [Z, p.pitch]).clone();
    const socket = leg.clone().sub(hip).applyQuaternion(turn).add(hip);
    socket.x += p.x;
    socket.y += p.y;
    const reach = foot
      .clone()
      .add(new Vector3(x, y, z))
      .sub(socket)
      .applyQuaternion(turn.invert());
    const down = Math.hypot(reach.y, reach.z),
      upper = Math.hypot(shin.x - leg.x, shin.y - leg.y),
      lower = Math.hypot(foot.x - shin.x, foot.y - shin.y);
    const length = Math.min(upper + lower - 1e-4, Math.max(Math.abs(upper - lower) + 0.05, Math.hypot(reach.x, down)));
    const line = Math.atan2(reach.x, down),
      corner = (a: number, b: number) => Math.acos(Math.max(-1, Math.min(1, (a * a + length * length - b * b) / (2 * a * length))));
    const thigh = line - corner(upper, lower) - Math.atan2(shin.x - leg.x, leg.y - shin.y),
      shank = line + corner(lower, upper) - Math.atan2(foot.x - shin.x, shin.y - foot.y);
    p[`splay${side}`] = Math.atan2(-reach.z, -reach.y);
    p[`thigh${side}`] = thigh;
    p[`knee${side}`] = shank - thigh;
    p[`foot${side}`] = toes - p.pitch - shank;
  }
}
