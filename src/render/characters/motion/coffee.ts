import { Matrix4, Vector3 } from 'three';
import { ease } from './pose';

// The cup stays seated in the handle as the hand tips. Its near edge
// includes both the authored socket and the per-mesh finger contact.
export const tilt = (sip: number) => 0.39 * ease(0.7, 1, sip);

const target = new Vector3();
const rotation = new Matrix4();
export function sipTarget(pose: Float32Array, parts: readonly string[], reach: number, sip: number) {
  const lip = parts.indexOf('groveSmile') * 16;
  if (lip < 0 || !sip) return;
  const hand = parts.indexOf('handR') * 16;
  const scale = Math.hypot(pose[hand], pose[hand + 1], pose[hand + 2]);
  const a = tilt(sip);
  const x = reach - 0.03, y = -0.037;
  return target.set(
    pose[lip + 12] + 0.01 - scale * (x * Math.cos(a) - y * Math.sin(a)),
    pose[lip + 13] - 0.01 - scale * (x * Math.sin(a) + y * Math.cos(a)),
    pose[lip + 14] + scale * 0.07,
  );
}

export function tipCup(pose: Float32Array, hand: Matrix4, index: number, sip: number) {
  if (sip > 0.7) hand.multiply(rotation.makeRotationZ(tilt(sip))).toArray(pose, index * 16);
}
