import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { LimbIK } from '../LimbIK';

const chest = new Object3D(),
  upper = new Object3D(),
  middle = new Object3D(),
  end = new Object3D();
chest.add(upper);
upper.add(middle);
middle.add(end);
const arm = new LimbIK(upper, middle, end),
  chain = [upper, middle, end];
const target = new Vector3(),
  elbow = new Vector3(),
  facing = new Quaternion(),
  local = new Matrix4(),
  cuff = 0.08;

/** A blow, a flinch or a lost leg tips the chest of a knee crawl over its planted arms. Bend the elbows outward instead
 * of driving a palm into the road. `row` holds one figure's joint matrices. */
export function bracePalms(row: Float32Array, { parts, kneeCrawl }: CrowdClip): void {
  if (!kneeCrawl) return;
  // Solved from the chest, as rows of a planted crawl are: from the world the upper arm would twist whenever this sets in.
  const from = kneeCrawl.planted ? parts.indexOf('torso') : -1;
  if (from >= 0) chest.matrixWorld.fromArray(row, from * 16);
  else chest.matrixWorld.identity();
  for (const side of ['L', 'R']) {
    const joints = ['arm', 'foreArm', 'hand'].map(name => parts.indexOf(name + side) * 16);
    // The rolled cuff hangs below the elbow, so that keeps more room than the wrist.
    const sunk = Math.max(kneeCrawl.palm - row[joints[2] + 13], kneeCrawl.palm + cuff - row[joints[1] + 13]);
    if (joints.some(i => i < 0) || sunk <= 1e-4) continue;
    for (const [i, node] of chain.entries()) {
      node.matrixWorld.fromArray(row, joints[i]);
      local.copy(node.parent!.matrixWorld).invert().multiply(node.matrixWorld).decompose(node.position, node.quaternion, node.scale);
    }
    end.matrixWorld.decompose(target, facing, elbow);
    target.y += sunk;
    elbow.set(-0.6, 1.2, side === 'L' ? -1 : 1);
    arm.solve(target, elbow, facing, 1, true);
    for (const [i, node] of chain.entries()) node.matrixWorld.toArray(row, joints[i]);
  }
}
