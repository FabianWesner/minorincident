import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { ease } from './pose';

const limbs = ['L', 'R'].flatMap(s => [
  { chain: ['arm', 'foreArm', 'hand', 'weaponSocket'].map(n => n + s), rest: [0.085, 0.065] },
  { chain: ['leg', 'shin', 'foot'].map(n => n + s), rest: [0.12, 0.18] },
]);

/** How far the trunk of a frame has tipped over: 0 upright, 1 flat on the road. */
export function lyingAt(clip: CrowdClip, frame: number): number {
  const base = frame * clip.parts.length * 16,
    head = base + clip.parts.indexOf('head') * 16 + 12,
    hip = base + clip.parts.indexOf('hip') * 16 + 12;
  const m = clip.matrices,
    y = m[head + 1] - m[hip + 1],
    length = Math.hypot(m[head] - m[hip], y, m[head + 2] - m[hip + 2]);
  if (!length) return 0;
  // Bent double over both boots he is getting up, not lying: his legs must stay under him.
  const foot = clip.limpFalls === 'sprawled' ? base + clip.parts.indexOf('footL') * 16 + 12 : -1,
    down = foot < base ? 1 : 1 - ease(0.2, 0.34, m[hip + 1] - m[foot + 1]);
  return down * ease(0.25, 0.8, 1 - Math.max(0, y / length));
}

/** A body that lies on the road lets its limbs fall: the elbow and wrist (knee and ankle) of a limb held in the air
 * come down about the joint above, keeping their compass heading. Weighted by how far the trunk has tipped over. */
export function restLimbs(clip: CrowdClip, names: readonly string[], rows: readonly string[]): void {
  const stride = clip.parts.length * 16,
    m = new Matrix4(),
    turn = new Matrix4(),
    q = new Quaternion(),
    none = new Quaternion(),
    pivot = new Vector3(),
    from = new Vector3(),
    to = new Vector3(),
    shin = new Vector3();
  if (!clip.parts.includes('hip') || !clip.parts.includes('head')) return;
  for (const name of rows) {
    const first = names.indexOf(name) * framesPerClip;
    if (first < 0 || first + framesPerClip > clip.frames) continue;
    for (let frame = first; frame < first + framesPerClip; frame++) {
      const base = frame * stride,
        at = (part: number, out: Vector3) => out.fromArray(clip.matrices, base + part * 16 + 12);
      const lying = lyingAt(clip, frame);
      if (!lying) continue;
      for (const { chain, rest } of limbs) {
        const parts = chain.map(part => clip.parts.indexOf(part));
        for (let joint = 0; joint < 2; joint++) {
          if (parts[joint] < 0 || parts[joint + 1] < 0) break;
          at(parts[joint], pivot);
          from.copy(at(parts[joint + 1], to)).sub(pivot);
          const length = from.length();
          if (length < 1e-4) continue;
          from.divideScalar(length);
          // A bulky body's legs lie straight: the thigh already aims for where the ankle will rest.
          const whole = clip.kneeCrawl?.bulky && joint === 0 && chain[0].startsWith('leg') && parts[2] >= 0,
            span = whole ? length + to.distanceTo(at(parts[2], shin)) : length;
          const y = Math.max(-0.98, Math.min(0.98, (rest[whole ? 1 : joint] - pivot.y) / span)),
            flat = Math.hypot(from.x, from.z),
            reach = Math.sqrt(1 - y * y);
          to.set(flat > 1e-4 ? (from.x / flat) * reach : reach, y, flat > 1e-4 ? (from.z / flat) * reach : 0).normalize();
          q.setFromUnitVectors(from, to).slerp(none, 1 - lying);
          turn.makeRotationFromQuaternion(q).setPosition(from.copy(pivot).sub(to.copy(pivot).applyQuaternion(q)));
          for (let i = joint; i < parts.length; i++)
            if (parts[i] >= 0) m.fromArray(clip.matrices, base + parts[i] * 16).premultiply(turn).toArray(clip.matrices, base + parts[i] * 16);
        }
      }
    }
  }
}
