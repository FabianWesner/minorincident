import { AnimationClip, Euler, type Object3D, Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';

/** Local joint rotations in radians, followed by optional offsets from bind
 * in metres. +X is the actor's heading, Y up, Z to the actor's right. */
export type Joint = [number, number, number, number?, number?, number?];
export type Pose = Record<string, Joint>;
export type Movement = (phase: number) => Pose;
export const tau = 2 * Math.PI;
export function ease(a: number, b: number, t: number) {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}
export function pulse(a: number, peak: number, b: number, t: number) {
  return ease(a, peak, t) * ease(b, peak, t);
}

/** Sample at bind time only. Forty intervals include the exact 20% contact
 * key used by the gameplay animation clock. Keep all keys in one hemisphere. */
export function movementClip(root: Object3D, name: string, duration: number, sample: Movement, upper = false) {
  const times = Array.from({ length: 41 }, (_, i) => (i * duration) / 40);
  const frames = times.map((_, i) => sample(i / 40));
  const names = new Set(frames.flatMap(frame => Object.keys(frame)));
  const tracks = [];
  const euler = new Euler(),
    q = new Quaternion(),
    last = new Quaternion();
  for (const id of names) {
    if (upper && !/^(torso|spine|chest|clavicle|arm|foreArm|hand|neck|head|weaponSocket)/.test(id)) continue;
    const node = root.getObjectByName(id);
    if (!node) continue;
    const angles: number[] = [],
      positions: number[] = [];
    let moved = false;
    for (const frame of frames) {
      const [x, y, z, dx = 0, dy = 0, dz = 0] = frame[id] ?? [0, 0, 0];
      q.setFromEuler(euler.set(x, y, z, 'YXZ'));
      if (!upper) q.premultiply(node.quaternion);
      if (q.dot(last) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      angles.push(q.x, q.y, q.z, q.w);
      last.copy(q);
      moved ||= !!(dx || dy || dz);
      positions.push(dx + node.position.x, dy + node.position.y, dz + node.position.z);
    }
    tracks.push(new QuaternionKeyframeTrack(id + '.quaternion', times, angles));
    if (moved && !upper) tracks.push(new VectorKeyframeTrack(id + '.position', times, positions));
  }
  return new AnimationClip(name, duration, tracks);
}

/** Stride fraction matching stance velocity at toe-off and heel strike. A running
 * touchdown keeps some body speed so shorter legs can still reach the target. */
export function swingTravel(stance: number, run: number, u: number) {
  const match = 1 - 0.5 * run * ease(0.5, 1, u);
  return stance * (ease(0, 1, u) - 0.5) - (1 - stance) * (2 * u * u * u - 3 * u * u + u) * match;
}
