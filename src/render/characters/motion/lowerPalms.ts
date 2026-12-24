import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { hullLow, palmLow } from '../handHull';
import { armsOf, moveHand } from '../PalmContacts';
import { puppet } from './slightAlpha';

const across = new Vector3(0, 0, 1);
/** How far the chest of a short-armed body may come down for its palms (rad). */
const bow = 0.6;

/** Once per body: a crawl whose palms pass over the road comes down until each touches it, the chest first where the arms are short.
 * `cloth` lays a skirt or an apron again, whose joint hangs on the trunk and has gone down with it. */
export function lowerPalms(clip: CrowdClip, names: readonly string[], cloth?: (matrices: Float32Array, base: number) => void): void {
  const { palms } = clip,
    first = names.indexOf('crawl') * framesPerClip,
    arms = armsOf(clip.parts);
  if (!palms || first < 0 || arms.length < 2) return;
  const straight = !!clip.kneeCrawl?.straight;
  const size = clip.parts.length * 16,
    matrices = clip.matrices as Float32Array;
  const place = (joint: number) => new Vector3().fromArray(matrices, first * size + joint + 12);
  // One long bone down to the palm cannot reach: it only comes down with the chest.
  const stiff = straight || arms.some(([arm, fore, hand]) => place(hand).distanceTo(place(fore)) < 0.35 * place(fore).distanceTo(place(arm)));
  const gap = (i: number) => {
    let low = Infinity;
    for (let f = 0; f < framesPerClip; f++) low = Math.min(low, palmLow(palms[i], matrices, arms[i], (first + f) * size));
    return low;
  };
  // Such a chest stops where the first arm touches, be it with the elbow.
  const firstTouch = (arm = /^(foreArm|hand)/) => {
    let low = Infinity;
    for (const { part, offset, hull } of clip.bearing ?? [])
      if (arm.test(part)) for (let f = 0; f < framesPerClip; f++) low = Math.min(low, hullLow(hull, matrices, (first + f) * size + offset));
    return low;
  };
  // A crawl on straight arms was fitted by its blows; only one that hangs far off the road is worth unsettling.
  if (straight && firstTouch() < 0.06) return;
  const down = new Vector3();
  let bent = 0;
  for (let pass = 0; pass < (stiff ? 6 : 4); pass++) {
    for (const [i, joints] of stiff ? [] : arms.entries()) {
      const short = gap(i);
      // The chest may bring the longer arm down too far.
      if (short > 0.4 || (bent ? Math.abs(short) : short) < 0.004) continue;
      for (let f = 0; f < framesPerClip; f++)
        moveHand(matrices.subarray((first + f) * size, (first + f + 1) * size), joints, down.set(0, -short, 0));
    }
    // What the straight arm still lacks comes from the chest.
    const short = stiff ? firstTouch() : Math.max(gap(0), gap(1)),
      angle = Math.min(bow - bent, short / 0.3);
    // A stiff arm that went under comes up with the chest again.
    if (stiff ? Math.abs(short) < 0.008 || Math.abs(angle) < 0.01 : short < 0.008 || angle < 0.01) break;
    if (short > 0.4) break;
    bent += angle;
    const rig = puppet(clip, matrices),
      torso = rig.nodes.get('torso')!,
      head = rig.nodes.get('head')!;
    for (let f = 0; f < framesPerClip; f++) {
      rig.load(first + f);
      const face = rig.facing('head');
      torso.quaternion.premultiply(
        rig
          .facing('hip')
          .invert()
          .multiply(rig.facing('hip').premultiply(turnedDown(angle))),
      );
      torso.updateWorldMatrix(false, true);
      // The face stays on its prey.
      head.quaternion.copy(rig.facing('torso').invert()).multiply(face);
      rig.store(first + f);
    }
  }
  if (bent && cloth) for (let f = 0; f < framesPerClip; f++) cloth(matrices, (first + f) * size);
  // An arm that is still up follows from the shoulder.
  for (const [i, joints] of arms.entries())
    for (let pass = 0; pass < 3; pass++) {
      const short = firstTouch(i ? /^(foreArm|hand)R/ : /^(foreArm|hand)L/);
      if (short < (pass ? 0.004 : 0.025) || short > 0.15) break;
      for (let f = 0; f < framesPerClip; f++) swingDown(matrices.subarray((first + f) * size, (first + f + 1) * size), joints, short);
    }
  // Blows then brace the palms at their new height.
  if (clip.kneeCrawl)
    for (const joints of arms)
      for (let f = 0; f < framesPerClip; f++)
        clip.kneeCrawl.palm = Math.min(clip.kneeCrawl.palm, matrices[(first + f) * size + joints[2] + 13]);
}
const shoulder = new Vector3(),
  wrist = new Vector3(),
  turn = new Matrix4(),
  joint = new Matrix4();
/** Turns a whole arm at the shoulder until its wrist is about this much lower. */
function swingDown(row: Float32Array, joints: readonly number[], by: number) {
  shoulder.fromArray(row, joints[0] + 12);
  wrist.fromArray(row, joints[2] + 12).sub(shoulder);
  // Straight down it cannot come lower: the turn fades out there.
  turn.makeRotationZ((-by * wrist.x) / (wrist.x * wrist.x + 0.02));
  turn.setPosition(wrist.copy(shoulder).applyMatrix4(turn).negate().add(shoulder));
  for (const offset of joints) joint.fromArray(row, offset).premultiply(turn).toArray(row, offset);
}
const turnedDown = (angle: number) => new Quaternion().setFromAxisAngle(across, -angle);
