import { Quaternion, Vector3, type Object3D } from 'three';
import type { LimbIK } from './LimbIK';
import type { CharacterRig } from './rig';
import { updateWorldTranslation } from './updateWorldTranslation';

const ankle = new Vector3(),
  edge = new Vector3(),
  scale = new Vector3(),
  shoe = new Quaternion(),
  hip = new Vector3(),
  knee = new Vector3(),
  line = new Vector3(),
  pole = new Vector3();

/** How far toe or heel reaches under the floor; leaves the ankle and the turn of the shoe in `ankle` and `shoe`. */
function sunk({ end }: LimbIK, floor: number, sole: number, s: number): number {
  ankle.setFromMatrixPosition(end.matrixWorld);
  end.getWorldQuaternion(shoe);
  let deficit = 0;
  for (const x of [-0.05, 0.085])
    deficit = Math.max(
      deficit,
      floor -
        edge
          .set(x * s, -sole * s, 0)
          .applyQuaternion(shoe)
          .add(ankle).y,
    );
  return deficit;
}

/** Full-body actions keep their authored leg pose: a shoe under the floor lifts the whole body. */
export function raiseSunkBody(rig: CharacterRig, scaleNode: Object3D, sole: number, legs: readonly LimbIK[]): void {
  rig.root.updateWorldMatrix(true, true);
  const floor = edge.setFromMatrixPosition(rig.root.matrixWorld).y,
    s = scaleNode.getWorldScale(scale).y;
  let deficit = 0;
  for (const leg of legs) deficit = Math.max(deficit, sunk(leg, floor, sole, s));
  if (deficit > 1e-4) {
    rig.hip.position.y += deficit / rig.hip.parent!.getWorldScale(scale).y;
    updateWorldTranslation(rig.hip);
  }
}

/** Rising from the front keeps the authored pelvis and knee direction: only the shoe that is under the floor comes up. */
export function raiseSunkShoes(rig: CharacterRig, scaleNode: Object3D, sole: number, legs: readonly LimbIK[]): void {
  rig.root.updateWorldMatrix(true, true);
  const floor = edge.setFromMatrixPosition(rig.root.matrixWorld).y,
    s = scaleNode.getWorldScale(scale).y;
  for (const leg of legs) {
    const deficit = sunk(leg, floor, sole, s);
    if (deficit <= 1e-4) continue;
    hip.setFromMatrixPosition(leg.upper.matrixWorld);
    knee.setFromMatrixPosition(leg.middle.matrixWorld);
    line.copy(ankle).sub(hip).normalize();
    pole.copy(knee).sub(hip).addScaledVector(line, -edge.copy(knee).sub(hip).dot(line)).normalize();
    ankle.y += deficit;
    leg.solve(ankle, pole, shoe, 1, true);
  }
}
