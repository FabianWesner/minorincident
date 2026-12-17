import { Matrix4, MathUtils, Vector3 } from 'three';
import type { PreparedCivilian } from './prepareCivilianGeometry';

/** Some scanned figures already hold their hands forward. Remove that baked
 * flexion before applying the clip's elbow rotation. Work on the local copy
 * so the atlas, sockets and shared bind data remain unchanged. */
export function fitForearms({ geometry, clip }: PreparedCivilian) {
  const { position, normal, _parts: parts, _gripPosition: alternate } = geometry.attributes;
  const joint = (index: number) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.binds!, index * 16).invert());
  const point = new Vector3();
  for (const side of ['L', 'R']) {
    const elbow = clip.parts.indexOf('foreArm' + side);
    const wrist = clip.parts.indexOf('hand' + side);
    if (elbow < 0 || wrist < 0) continue;
    const pivot = joint(elbow);
    const bone = joint(wrist).sub(pivot);
    const palm = new Vector3();
    let count = 0;
    for (let i = 0; i < position.count; i++) {
      if (parts.getX(i) !== wrist) continue;
      palm.add(point.fromBufferAttribute(position, i));
      count++;
    }
    if (!count) continue;
    palm.divideScalar(count).sub(pivot);
    const bend = Math.atan2(palm.x, -palm.y) - Math.atan2(bone.x, -bone.y);
    // Keep a relaxed ten-degree curl, even on a fully extended reach.
    const correction = Math.min(0.94, bend - Math.PI / 18);
    if (correction <= 0) continue;
    for (let i = 0; i < position.count; i++) {
      const part = parts.getX(i);
      if (part !== elbow && part !== wrist) continue;
      point.fromBufferAttribute(position, i).sub(pivot);
      const angle = -correction * MathUtils.smoothstep(point.length(), bone.length() * 0.32, bone.length() * 0.94);
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const x = pivot.x + c * point.x - s * point.y,
        y = pivot.y + s * point.x + c * point.y;
      position.setXY(i, x, y);
      alternate.setXY(i, x, y);
      normal.setXY(i, c * normal.getX(i) - s * normal.getY(i), s * normal.getX(i) + c * normal.getY(i));
    }
  }
}
