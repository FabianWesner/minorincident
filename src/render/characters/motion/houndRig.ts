import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { LimbIK } from '../LimbIK';

/** Angles in radians and offsets in metres from the standing bind. +X is the heading, Y up, Z the dog's right.
 * Positive pitch lifts the nose, positive yaw turns left, positive roll leans right. */
export const stand = {
  x: 0,
  y: 0,
  z: 0,
  pitch: 0,
  yaw: 0,
  roll: 0,
  /** Chest against the pelvis. */
  bend: 0,
  bendYaw: 0,
  bendRoll: 0,
  neck: 0,
  neckYaw: 0,
  neckRoll: 0,
  head: 0,
  headYaw: 0,
  headRoll: 0,
  /** Positive closes the mouth; the bind pose already gapes. */
  jaw: 0,
  tail: 0,
  tailYaw: 0,
  tailRoll: 0,
  /** The whole dog, legs included, turned about its middle after the legs are placed. */
  tipRoll: 0,
  tipPitch: 0,
  tipYaw: 0,
  /** Paws from their standing spots: ahead, up, right and heel lift. */
  FLx: 0,
  FLy: 0,
  FLz: 0,
  FLt: 0,
  FRx: 0,
  FRy: 0,
  FRz: 0,
  FRt: 0,
  BLx: 0,
  BLy: 0,
  BLz: 0,
  BLt: 0,
  BRx: 0,
  BRy: 0,
  BRz: 0,
  BRt: 0,
};
export type HoundPose = typeof stand;
export const paws = ['FL', 'FR', 'BL', 'BR'] as const;

export function blend(a: HoundPose, b: HoundPose, t: number): HoundPose {
  const out = { ...a };
  for (const key of Object.keys(out) as (keyof HoundPose)[]) out[key] += (b[key] - a[key]) * t;
  return out;
}

const lateral = new Vector3(0, 0, 1);
/** The jaw joint sits out at the chin. Swing it from the corner of the mouth, or the lips never meet. */
const hinge = new Vector3(-0.1, 0.035, 0);

/** The shipped dog skeleton. Paws are solved on two-bone legs, so a leg always stays in its socket. */
export class HoundRig {
  private readonly nodes = new Map<string, Object3D>();
  private readonly anchor: Vector3;
  private readonly chin: Vector3;
  private readonly legs;
  private readonly euler = new Euler();
  private readonly target = new Vector3();
  private readonly flat = new Quaternion();
  private readonly tip = new Matrix4();
  private readonly world = new Matrix4();
  constructor(
    private readonly parts: readonly string[],
    binds: Float32Array | readonly number[],
  ) {
    const rest = (name: string) =>
      new Vector3().setFromMatrixPosition(new Matrix4().fromArray(binds as number[], parts.indexOf(name) * 16).invert());
    const link = (name: string, parent?: string) => {
      const joint = new Object3D();
      joint.position.copy(rest(name));
      if (parent) {
        joint.position.sub(rest(parent));
        this.nodes.get(parent)!.add(joint);
      }
      this.nodes.set(name, joint);
      return joint;
    };
    this.anchor = link('hip').position.clone();
    link('torso', 'hip');
    link('body', 'torso');
    link('neck', 'body');
    link('head', 'neck');
    this.chin = link('jaw', 'head').position.clone();
    link('tail', 'hip');
    this.legs = paws.map(corner => {
      const front = corner[0] === 'F',
        side = corner[1];
      const pivot = (front ? 'arm' : 'leg') + side,
        shin = (front ? 'foreArm' : 'shin') + side,
        ankle = (front ? 'hand' : 'foot') + side;
      link(pivot, front ? 'torso' : 'hip');
      const ik = new LimbIK(link('leg' + corner, pivot), link(shin, 'leg' + corner), link(ankle, shin));
      link('paw' + corner, ankle);
      // Elbows point back, stifles forward.
      return { corner, ik, neutral: rest(ankle), pole: new Vector3(front ? -1 : 1, 0, side === 'R' ? 0.13 : -0.13) };
    });
  }
  private turn(name: string, x: number, y: number, z: number): void {
    this.nodes.get(name)!.rotation.set(x, y, z, 'YXZ');
  }
  write(p: HoundPose, matrices: Float32Array, row: number): void {
    const hip = this.nodes.get('hip')!;
    hip.position.copy(this.anchor);
    hip.position.x += p.x;
    hip.position.y += p.y;
    hip.position.z += p.z;
    this.turn('hip', p.roll, p.yaw, p.pitch);
    this.turn('torso', p.bendRoll, p.bendYaw, p.bend);
    this.turn('neck', p.neckRoll, p.neckYaw, p.neck);
    this.turn('head', p.headRoll, p.headYaw, p.head);
    this.turn('jaw', 0, 0, p.jaw);
    const jaw = this.nodes.get('jaw')!;
    jaw.position.copy(hinge).applyQuaternion(jaw.quaternion).negate().add(hinge).add(this.chin);
    this.turn('tail', p.tailRoll, p.tailYaw, p.tail);
    hip.updateMatrixWorld(true);
    for (const { corner, ik, neutral, pole } of this.legs) {
      this.target.set(p[`${corner}x`], p[`${corner}y`], p[`${corner}z`]).add(neutral);
      ik.solve(this.target, pole, this.flat.setFromAxisAngle(lateral, p[`${corner}t`]), 1, true);
    }
    const tipped = p.tipRoll || p.tipPitch || p.tipYaw;
    if (tipped) {
      this.tip.makeRotationFromEuler(this.euler.set(p.tipRoll, p.tipYaw, p.tipPitch, 'YXZ'));
      this.tip.multiply(this.world.makeTranslation(0, -0.45, 0)).premultiply(this.world.makeTranslation(0, 0.45, 0));
    }
    for (const [j, part] of this.parts.entries()) {
      const node = this.nodes.get(part);
      if (!node) continue;
      if (tipped) this.world.multiplyMatrices(this.tip, node.matrixWorld).toArray(matrices, row + j * 16);
      else node.matrixWorld.toArray(matrices, row + j * 16);
    }
  }
}
