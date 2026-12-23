import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';

const thigh = new Quaternion(),
  foot = new Quaternion(),
  shin = new Quaternion(),
  bound = new Quaternion(),
  knee = new Vector3(),
  ankle = new Vector3(),
  size = new Vector3(),
  span = new Vector3(),
  axis = new Vector3(),
  m = new Matrix4(),
  rest = new Matrix4();

/** A rig whose knee pivot sits just above the ankle (`softShins`): folding a fast leg spins that stub of a shin right round, and
 * the skin on it turns inside out. Drawn, it bends no more than about 57 degrees from the middle between thigh and foot, and
 * eases back to that middle as the solved one turns over. Thigh and foot stay as solved. */
export function easeShins(row: Float32Array, { parts, binds }: CrowdClip): void {
  if (!binds) return;
  const turned = (part: number, q: Quaternion, at: Vector3) => {
    m.fromArray(row, part * 16).multiply(rest.fromArray(binds, part * 16)).decompose(at, q, size);
    at.setFromMatrixPosition(m.fromArray(row, part * 16));
  };
  for (const side of ['L', 'R']) {
    const [l, s, f] = ['leg', 'shin', 'foot'].map(name => parts.indexOf(name + side));
    if (l < 0 || s < 0 || f < 0) continue;
    turned(l, thigh, knee);
    turned(f, foot, ankle);
    turned(s, shin, knee);
    const middle = thigh.slerp(foot, 0.5);
    shin.multiply(foot.copy(middle).invert());
    if (shin.w < 0) shin.set(-shin.x, -shin.y, -shin.z, -shin.w);
    const bend = 2 * Math.acos(Math.min(1, shin.w));
    axis.set(shin.x, shin.y, shin.z);
    if (axis.lengthSq() < 1e-12) continue;
    shin.setFromAxisAngle(axis.normalize(), Math.sin(bend)).multiply(middle);
    // Between knee and ankle: what the shorter bend leaves open is shared by both ends.
    rest.fromArray(binds, f * 16).invert();
    span.setFromMatrixPosition(rest);
    rest.fromArray(binds, s * 16).invert().decompose(axis, bound, size);
    span.sub(axis).applyQuaternion(shin);
    knee.add(ankle).sub(span).multiplyScalar(0.5);
    m.compose(knee, shin.multiply(bound), size).toArray(row, s * 16);
  }
}
