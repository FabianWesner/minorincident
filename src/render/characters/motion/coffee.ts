import { Matrix4, Vector3 } from 'three';
import { ease } from './pose';

// Head-local centre of the painted lip, sampled where the face shader's
// mouth line (h = 0.22 in faceBands) meets each LOD0 surface.
export const coffeeLips: Record<string, readonly [number, number]> = {
  'npc.civilian-man-a': [0.0785, 0.1048],
  'npc.civilian-man-b': [0.0916, 0.117],
  'npc.civilian-woman-a': [0.1152, 0.1253],
  'npc.civilian-woman-b': [0.1456, 0.1327],
  'npc.civilian-elderly': [0.1382, 0.181],
  'npc.national-guard': [0.0897, 0.1091],
};
export const cupSocket: Record<'R' | 'L', [number, number, number]> = {
  R: [0.08, -0.02, -0.058],
  L: [0.08, -0.02, 0.058],
};
export const cupRadius = 0.044;
export const rimHeight = 0.07;
export const cupSide = (id: number) => (id % 2 ? 'R' : 'L');
export const tilt = (sip: number) => 0.39 * ease(0.7, 1, sip);

const target = new Vector3();
const rotation = new Matrix4();
export function sipTarget(pose: Float32Array, parts: readonly string[], lip: readonly [number, number], side: 'L' | 'R', sip: number) {
  if (!sip) return;
  const hand = parts.indexOf('hand' + side) * 16;
  const scale = Math.hypot(pose[hand], pose[hand + 1], pose[hand + 2]);
  const a = tilt(sip);
  const socket = cupSocket[side],
    x = socket[0] - cupRadius,
    y = socket[1] + rimHeight;
  target.set(lip[0], lip[1], 0).applyMatrix4(rotation.fromArray(pose, parts.indexOf('head') * 16));
  target.x -= scale * (x * Math.cos(a) - y * Math.sin(a));
  target.y -= scale * (x * Math.sin(a) + y * Math.cos(a));
  target.z -= scale * socket[2];
  return target;
}

export function tipCup(pose: Float32Array, hand: Matrix4, index: number, sip: number) {
  if (sip > 0.7) hand.multiply(rotation.makeRotationZ(tilt(sip))).toArray(pose, index * 16);
}
