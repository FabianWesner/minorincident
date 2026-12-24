import { Matrix4, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip } from '../crowdClipNames';

/** Where the head and its cap stand in the rest pose (m), and how near the bones of an arm may come. */
export type HeadRoom = readonly [x: number, y: number, z: number, radius: number];

/** The shared swing was made for a slim head: a big one with a cap took the claw through bill and cheek (`headRoom`).
 * The arm turns outward about its shoulder, as far as it needs, and passes in front of the face. */
export function clearHead({ parts, matrices, binds }: CrowdClip, [x, y, z, radius]: HeadRoom): void {
  const first = alphaCrowdClips.indexOf('swing') * framesPerClip,
    size = parts.length * 16,
    rows = matrices as Float32Array;
  if (!binds || first < 0 || (first + framesPerClip) * size > rows.length) return;
  const part = (name: string) => parts.indexOf(name) * 16,
    m = new Matrix4(),
    turn = new Matrix4(),
    head = new Vector3(),
    up = new Vector3(),
    at = new Vector3(),
    probe = new Vector3();
  const joint = (frame: number, name: string) => new Vector3().setFromMatrixPosition(m.fromArray(rows, (first + frame) * size + part(name)));
  for (const [side, way] of [
    ['L', 1],
    ['R', -1],
  ] as const) {
    const chain = ['arm', 'foreArm', 'hand', 'weaponSocket'].map(name => name + side).filter(name => parts.includes(name));
    const turns: number[] = [];
    for (let f = 0; f < framesPerClip; f++) {
      head.set(x, y, z).applyMatrix4(turn.fromArray(binds, part('head'))).applyMatrix4(m.fromArray(rows, (first + f) * size + part('head')));
      up.setFromMatrixColumn(m.fromArray(rows, (first + f) * size + part('torso')), 1).normalize();
      const [shoulder, palm, fingers] = ['arm', 'foreArm', 'hand'].map(name => joint(f, name + side));
      const tip = fingers.clone().lerp(palm, -1);
      const points = [shoulder.clone().lerp(palm, 0.6), shoulder.clone().lerp(palm, 0.8), palm, fingers, tip].map(p => p.sub(shoulder));
      let angle = 0;
      while (angle < 1.4 && points.some(p => probe.copy(p).applyAxisAngle(up, way * angle).add(shoulder).distanceTo(head) < radius)) angle += 0.02;
      turns.push(angle);
    }
    // The arm makes way in good time and comes back gently.
    const wide = turns.map((_, f) => Math.max(...turns.slice(Math.max(0, f - 2), f + 3)));
    const eased = (list: number[]) => list.map((v, f) => (f && f < list.length - 1 ? (list[f - 1] + v + list[f + 1]) / 3 : v));
    for (const [f, angle] of eased(eased(wide)).entries()) {
      if (!angle) continue;
      const base = (first + f) * size;
      up.setFromMatrixColumn(m.fromArray(rows, base + part('torso')), 1).normalize();
      at.copy(joint(f, 'arm' + side));
      turn.makeRotationAxis(up, way * angle);
      turn.setPosition(probe.copy(at).sub(at.applyMatrix4(turn)));
      for (const name of chain) m.fromArray(rows, base + part(name)).premultiply(turn).toArray(rows, base + part(name));
    }
  }
}
