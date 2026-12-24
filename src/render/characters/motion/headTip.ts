import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip, infectedClips } from '../crowdClipNames';
import { ease } from './pose';
import { lyingAt } from './restLimbs';

/** The side each fall tips the head to; rows that run on from one another share it. */
const sides: Record<string, 1 | -1> = {
  die: -1,
  'death-back': -1,
  'death-side': 1,
  'death-crumple': -1,
  knockdown: 1,
  flung: 1,
  'get-up': 1,
  'infection-collapse': -1,
  'infection-rise': -1,
};
/** Cheek to one side and ear to the shoulder (rad). */
const look = 0.7,
  tilt = 0.45;

/** A broad body lying on its back holds the neck high above the road, and the head hangs down behind the shoulders: seen from
 * the feet the corpse has none. Its head rests on the chest instead (`nod`, rad), turned to one side. */
export function tipHead(clip: CrowdClip, nod: number): void {
  const names: readonly string[] | undefined = [infectedClips, alphaCrowdClips].find(list => list.length * framesPerClip === clip.frames);
  if (!names || !clip.binds) return;
  const matrices = clip.matrices as Float32Array,
    stride = clip.parts.length * 16,
    [head, hip, torso] = ['head', 'hip', 'torso'].map(name => clip.parts.indexOf(name) * 16),
    bind = (offset: number) => new Matrix4().fromArray(clip.binds!, offset),
    headBind = bind(head),
    chestBind = bind(torso);
  const pose = new Matrix4(),
    turn = new Matrix4(),
    now = new Quaternion(),
    rest = new Quaternion(),
    spin = new Quaternion(),
    neck = new Vector3(),
    along = new Vector3(),
    side = new Vector3(),
    chest = new Vector3(),
    p = new Vector3(),
    up = new Vector3(0, 1, 0);
  /** Reads how the trunk of a row lies: which way its chest looks and which way its head points. */
  const read = (row: number) => {
    neck.fromArray(matrices, row + head + 12);
    along
      .copy(neck)
      .sub(p.fromArray(matrices, row + hip + 12))
      .setY(0)
      .normalize();
    side.crossVectors(along, up);
    chest.set(1, 0, 0).transformDirection(pose.fromArray(matrices, row + torso).multiply(chestBind));
  };
  for (const [name, way] of Object.entries(sides)) {
    const first = names.indexOf(name) * framesPerClip;
    if (first < 0) continue;
    for (let frame = first; frame < first + framesPerClip; frame++) {
      const row = frame * stride;
      read(row);
      const down = lyingAt(clip, frame) * ease(0.1, 0.6, chest.y);
      if (!down) continue;
      pose.fromArray(matrices, row + head);
      now.setFromRotationMatrix(turn.copy(pose).multiply(headBind));
      // Face up and the crown away from the body, then cheek, chin and ear.
      rest
        .setFromRotationMatrix(turn.makeBasis(up, along, p.crossVectors(up, along)))
        .premultiply(spin.setFromAxisAngle(along, look * way))
        .premultiply(spin.setFromAxisAngle(side, nod))
        .premultiply(spin.setFromAxisAngle(up, tilt * way));
      rest.slerpQuaternions(now, rest.clone(), down).multiply(now.invert());
      turn.makeRotationFromQuaternion(rest).setPosition(p.copy(neck).applyQuaternion(rest).negate().add(neck));
      turn.multiply(pose).toArray(matrices, row + head);
    }
  }
}
