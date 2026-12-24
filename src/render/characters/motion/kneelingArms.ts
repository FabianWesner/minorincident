import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { hullLow } from '../handHull';
import { LimbIK } from '../LimbIK';
import { ease } from './pose';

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
  cuff = 0.08,
  /** Depth (m) under the planted palm at which an eased elbow is fully turned out. */
  bendDepth = 0.06;

/** A blow, a flinch or a lost leg tips the chest of a knee crawl over its planted arms. Bend the elbows outward instead
 * of driving a palm into the road. `row` holds one figure's joint matrices. */
export function bracePalms(row: Float32Array, clip: CrowdClip): void {
  const { parts, kneeCrawl, hands } = clip;
  if (!kneeCrawl && !hands) return;
  const palm = kneeCrawl?.palm ?? -Infinity;
  // Solved from the chest, as rows of a planted crawl are: from the world the upper arm would twist whenever this sets in.
  const from = !kneeCrawl || kneeCrawl.planted ? parts.indexOf('torso') : -1;
  if (from >= 0) chest.matrixWorld.fromArray(row, from * 16);
  else chest.matrixWorld.identity();
  for (const [i, side] of ['L', 'R'].entries()) {
    const joints = ['arm', 'foreArm', 'hand'].map(name => parts.indexOf(name + side) * 16);
    // The rolled cuff hangs below the elbow, so that keeps more room than the wrist.
    if (joints.some(i => i < 0)) continue;
    // A blow also tips the hand: then its fingers would go under before the wrist does. The crawl itself presses it down by a centimetre.
    const sunk = Math.max(
      palm - row[joints[2] + 13],
      palm + cuff - row[joints[1] + 13],
      hands ? -0.01 - hullLow(hands[i], row, joints[2]) : 0,
    );
    if (sunk <= 1e-4) continue;
    for (const [i, node] of chain.entries()) {
      node.matrixWorld.fromArray(row, joints[i]);
      local.copy(node.parent!.matrixWorld).invert().multiply(node.matrixWorld).decompose(node.position, node.quaternion, node.scale);
    }
    end.matrixWorld.decompose(target, facing, elbow);
    target.y += sunk;
    elbow.set(-0.6, 1.2, side === 'L' ? -1 : 1);
    // Eased: an elbow turns out as its arm sinks, instead of hopping there and back in one frame.
    arm.solve(target, elbow, facing, kneeCrawl?.eased ? ease(0, bendDepth, sunk) : 1, true);
    for (const [i, node] of chain.entries()) node.matrixWorld.toArray(row, joints[i]);
  }
  // What a half-turned elbow leaves under the road is raised from the shoulder.
  if (kneeCrawl?.eased) raisePalms(row, clip, [Infinity, Infinity, -Infinity, -Infinity]);
}

const shoulder = new Vector3(),
  tip = new Vector3(),
  bone = new Vector3(),
  axis = new Vector3(),
  turn = new Matrix4();
/** From the wrist back along the resting forearm and across the palm (m). */
const palmCorners = [
  [-0.2, -0.1],
  [-0.2, 0.1],
  [-0.02, -0.1],
  [-0.02, 0.1],
] as const;
/** Height of the lowest corner of the spread hand, at the depth of its hooked fingertips. */
function knuckleHeight(row: Float32Array, { parts, binds }: CrowdClip, side: string): number {
  const hand = parts.indexOf('hand' + side) * 16,
    fore = parts.indexOf('foreArm' + side) * 16;
  if (!binds || hand < 0 || fore < 0) return 0;
  const wrist = shoulder.setFromMatrixPosition(local.fromArray(binds, hand).invert());
  const reach = bone.setFromMatrixPosition(local.fromArray(binds, fore).invert()).sub(wrist).normalize();
  wrist.y -= 0.08;
  axis.set(-reach.z, 0, reach.x).normalize();
  turn.fromArray(row, hand).multiply(local.fromArray(binds, hand));
  return Math.min(
    ...palmCorners.map(([along, across]) => tip.copy(wrist).addScaledVector(reach, along).addScaledVector(axis, across).applyMatrix4(turn).y),
  );
}

/** Heights of both elbows, then of both hands' knuckles, in a joint row. */
export const elbowHeights = (row: Float32Array, clip: CrowdClip): number[] => [
  ...['L', 'R'].map(side => row[clip.parts.indexOf('foreArm' + side) * 16 + 13]),
  ...['L', 'R'].map(side => knuckleHeight(row, clip, side)),
];

/** The same room for a palm, made by raising the straight arm from the shoulder. It grows with the depth from nothing, and an
 * elbow and the knuckles of a tipped hand come as low as the crawl itself carries them (`authored`), so no arm hops when a blow starts, crosses the road or ends.
 * An arm that is one long bone down to the palm (`wristBend`) swings under its shoulder in a blow: it always rises ahead and
 * outward, or it would flip over as it passes the shoulder. */
export function raisePalms(row: Float32Array, clip: CrowdClip, authored: readonly number[]): void {
  const { parts, kneeCrawl } = clip;
  if (!kneeCrawl) return;
  // Twice: the hand tips with the arm that lifts it.
  for (const [i, side] of ['L', 'R', 'L', 'R'].entries()) {
    const joints = ['arm', 'foreArm', 'hand'].map(name => parts.indexOf(name + side) * 16);
    if (joints.some(j => j < 0)) continue;
    const sunk = authored[(i % 2) + 2] - knuckleHeight(row, clip, side);
    shoulder.fromArray(row, joints[0] + 12);
    let angle = 0;
    const x = 0.5,
      z = side === 'L' ? -0.866 : 0.866;
    for (const [joint, floor] of [
      [joints[1], Math.min(kneeCrawl.palm + cuff, authored[i % 2])],
      [joints[2], Math.max(kneeCrawl.palm, row[joints[2] + 13] + sunk)],
    ]) {
      const y = row[joint + 13];
      if (y >= floor) continue;
      if (clip.wristBend) {
        const along = (row[joint + 12] - shoulder.x) * x + (row[joint + 14] - shoulder.z) * z,
          reach = Math.hypot(along, y - shoulder.y);
        angle = Math.max(angle, Math.asin(Math.max(-1, Math.min(1, (floor - shoulder.y) / reach))) - Math.atan2(y - shoulder.y, along));
        continue;
      }
      const length = target.fromArray(row, joint + 12).distanceTo(shoulder),
        pitch = (height: number) => Math.asin(Math.max(-1, Math.min(1, (height - shoulder.y) / length)));
      angle = Math.max(angle, pitch(floor) - pitch(y));
    }
    if (angle < 1e-4) continue;
    axis.fromArray(row, joints[2] + 12).sub(shoulder);
    axis.set(-axis.z, 0, axis.x).normalize();
    if (clip.wristBend) axis.set(-z, 0, x);
    facing.setFromAxisAngle(axis, angle);
    turn.makeRotationFromQuaternion(facing).setPosition(target.copy(shoulder).sub(elbow.copy(shoulder).applyQuaternion(facing)));
    for (const joint of joints) local.fromArray(row, joint).premultiply(turn).toArray(row, joint);
  }
}
