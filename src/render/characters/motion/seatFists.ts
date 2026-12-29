import { Matrix4, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { palmHulls, palmLow } from '../handHull';
import { armRest, solveArm } from '../knuckleArms';
import { armsOf, moveHand } from '../PalmContacts';
import { ease } from './pose';

/** Share of the drop a fist takes at this height over the road: all where it bears, none once it is lifted. */
export const bearing = (height: number): number => 1 - ease(0.05, 0.35, height);

/** A knuckle walker's fists were baked a little over the road. Bring them down onto it, in every clip in which they bear. */
export function seatFists(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry): void {
  const hulls = palmHulls(geometry, clip),
    arms = armsOf(clip.parts),
    size = clip.parts.length * 16,
    stand = infectedClips.indexOf('idle') * framesPerClip,
    down = new Vector3();
  if (!hulls || !clip.binds || arms.length < 2) return;
  const drop = Math.min(...hulls.map((hull, i) => palmLow(hull, matrices, arms[i], stand * size)));
  if (!(drop > 0.005 && drop < 0.08)) return;
  clip.fistDrop = drop;
  // The walk's rows were baked with the solver that also plays the signature moves: the elbows stay where it puts them.
  const binds = clip.binds as Float32Array,
    rests = arms.map((joints, i) => {
      const [arm, fore, hand] = joints.map(offset => new Matrix4().fromArray(binds, offset).invert());
      return armRest(i ? 1 : -1, arm, fore, hand);
    }),
    solved: [Matrix4, Matrix4, Matrix4] = [new Matrix4(), new Matrix4(), new Matrix4()],
    shoulder = new Vector3(),
    wrist = new Vector3(),
    elbow = new Vector3();
  const solve = (side: number) => solveArm(rests[side], shoulder, wrist, Math.max(0, Math.min(1, (wrist.y - 0.4) / 0.8)), solved);
  for (let frame = 0; frame < clip.frames; frame++)
    for (const [i, joints] of arms.entries()) {
      const low = palmLow(hulls[i], matrices, joints, frame * size),
        shift = Math.min(drop, low) * bearing(low);
      if (shift <= 1e-4) continue;
      const at = frame * size;
      shoulder.fromArray(matrices, at + joints[0] + 12);
      wrist.fromArray(matrices, at + joints[2] + 12);
      solve(i);
      if (elbow.setFromMatrixPosition(solved[1]).distanceTo(down.fromArray(matrices, at + joints[1] + 12)) < 0.01) {
        wrist.y -= shift;
        solve(i);
        for (const [k, joint] of solved.entries()) joint.toArray(matrices, at + joints[k]);
      } else moveHand(matrices.subarray(frame * size, (frame + 1) * size), joints, down.set(0, -shift, 0));
      // The hand tips with the longer arm.
      const under = -palmLow(hulls[i], matrices, joints, at);
      if (under > 0.005) moveHand(matrices.subarray(at, at + size), joints, down.set(0, under, 0));
    }
}
