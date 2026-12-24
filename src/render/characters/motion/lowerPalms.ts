import { Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { palmLow } from '../handHull';
import { armsOf, moveHand } from '../PalmContacts';
import { puppet } from './slightAlpha';

const across = new Vector3(0, 0, 1);
/** How far the chest of a short-armed body may come down for its palms (rad). */
const bow = 0.6;

/** Once per body: a crawl whose palms pass over the road comes down until each touches it, the chest first where the arms are short. */
export function lowerPalms(clip: CrowdClip, names: readonly string[]): void {
  const { palms } = clip,
    first = names.indexOf('crawl') * framesPerClip,
    arms = armsOf(clip.parts);
  // One long bone down to the palm turns over at the shoulder when the chest sinks.
  if (!palms || first < 0 || arms.length < 2 || clip.kneeCrawl?.straight) return;
  const size = clip.parts.length * 16,
    matrices = clip.matrices as Float32Array;
  const place = (joint: number) => new Vector3().fromArray(matrices, first * size + joint + 12);
  if (arms.some(([arm, fore, hand]) => place(hand).distanceTo(place(fore)) < 0.28 * place(fore).distanceTo(place(arm)))) return;
  const gap = (i: number) => {
    let low = Infinity;
    for (let f = 0; f < framesPerClip; f++) low = Math.min(low, palmLow(palms[i], matrices, arms[i], (first + f) * size));
    return low;
  };
  const down = new Vector3();
  let bent = 0;
  for (let pass = 0; pass < 4; pass++) {
    for (const [i, joints] of arms.entries()) {
      const short = gap(i);
      // The chest may bring the longer arm down too far.
      if (short > 0.4 || (bent ? Math.abs(short) : short) < 0.004) continue;
      for (let f = 0; f < framesPerClip; f++)
        moveHand(matrices.subarray((first + f) * size, (first + f + 1) * size), joints, down.set(0, -short, 0));
    }
    // What the straight arm still lacks comes from the chest.
    const short = Math.max(gap(0), gap(1)),
      angle = Math.min(bow - bent, short / 0.3);
    if (short < 0.008 || short > 0.4 || angle < 0.01) break;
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
  // Blows then brace the palms at their new height.
  if (clip.kneeCrawl)
    for (const joints of arms)
      for (let f = 0; f < framesPerClip; f++)
        clip.kneeCrawl.palm = Math.min(clip.kneeCrawl.palm, matrices[(first + f) * size + joints[2] + 13]);
}
const turnedDown = (angle: number) => new Quaternion().setFromAxisAngle(across, -angle);
