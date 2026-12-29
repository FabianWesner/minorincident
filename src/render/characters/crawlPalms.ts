import { MathUtils, Matrix4, Quaternion, Vector3, type Object3D, type SkinnedMesh } from 'three';
import { moveHand } from './PalmContacts';

/** Wrist over the road when the palm lies on it, and how much of the authored swing the other hand keeps. */
const wrist = 0.05,
  swing = 0.5;
interface Arm {
  joints: [Object3D, Object3D, Object3D];
  /** The hand's turn, in body space, that lays its palm down with the fingers ahead. */
  flat: Quaternion;
}
const arms = new WeakMap<Object3D, Arm[]>();
const row = new Float32Array(48),
  offsets = [0, 16, 32],
  shift = new Vector3(),
  back = new Matrix4(),
  world = new Matrix4(),
  above = new Matrix4(),
  body = new Quaternion(),
  parent = new Quaternion(),
  turn = new Quaternion();

function armsOf(root: Object3D): Arm[] {
  let found = arms.get(root);
  if (found) return found;
  const skin = root.getObjectByName('skin_body') as SkinnedMesh;
  found = ['L', 'R'].map(side => {
    const joints = ['arm', 'foreArm', 'hand'].map(name => root.getObjectByName(name + side)!) as Arm['joints'];
    const inward = side === 'R' ? -1 : 1;
    // At rest the fingers hang down and the palm faces the thigh.
    const rest = new Matrix4().makeBasis(new Vector3(0, -1, 0), new Vector3(0, 0, inward), new Vector3(-inward, 0, 0));
    const down = new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, -1, 0), new Vector3(0, 0, -1));
    const bind = skin.skeleton.boneInverses[skin.skeleton.bones.indexOf(joints[2] as (typeof skin.skeleton.bones)[number])]
      .clone()
      .invert();
    const flat = new Quaternion().setFromRotationMatrix(down.multiply(rest.transpose()));
    return { joints, flat: flat.multiply(new Quaternion().setFromRotationMatrix(bind)) };
  });
  arms.set(root, found);
  return found;
}

/** A crawling survivor bears on flat palms: the lower hand lies on the road, the other one passes just above it. */
export function crawlPalms(root: Object3D): void {
  root.updateMatrixWorld(true);
  back.copy(root.matrixWorld).invert();
  root.getWorldQuaternion(body);
  const both = armsOf(root);
  const heights = both.map(({ joints }) => shift.setFromMatrixPosition(joints[2].matrixWorld).applyMatrix4(back).y);
  const low = Math.min(...heights);
  both.forEach(({ joints, flat }, i) => {
    // Still upright as the crawl fades in: the arms hang.
    const weight = 1 - MathUtils.smoothstep(heights[i], 0.22, 0.45);
    if (!weight) return;
    joints.forEach((joint, j) => world.multiplyMatrices(back, joint.matrixWorld).toArray(row, offsets[j]));
    moveHand(row, offsets, shift.set(0, (wrist + (heights[i] - low) * swing - heights[i]) * weight, 0));
    for (const [j, joint] of joints.slice(0, 2).entries()) {
      world.fromArray(row, offsets[j]).premultiply(root.matrixWorld);
      joint.quaternion.setFromRotationMatrix(world.premultiply(above.copy(joint.parent!.matrixWorld).invert()).extractRotation(world));
      joint.updateMatrixWorld(true);
    }
    const hand = joints[2];
    turn.copy(body).multiply(flat).premultiply(hand.parent!.getWorldQuaternion(parent).invert());
    hand.quaternion.slerp(turn, weight);
    hand.updateMatrixWorld(true);
  });
}
