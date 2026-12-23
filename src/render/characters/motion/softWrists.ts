import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';

const m = new Matrix4(),
  at = new Vector3(),
  size = new Vector3(),
  offset = new Vector3(),
  upper = new Quaternion(),
  lower = new Quaternion(),
  bend = new Quaternion(),
  still = new Quaternion();

/** The arm solver takes the forearm joint for an elbow. Where that joint sits in the palm (`palmForeArm`), its folds would turn the
 * hand inside out: past `wristBend` (rad) the hand follows only half a radian more. `row` holds one figure's joint matrices. */
export function softenWrists(row: Float32Array, { parts, wristBend }: CrowdClip, base = 0): void {
  if (!wristBend) return;
  for (const side of ['L', 'R']) {
    const [arm, palm, hand] = ['arm', 'foreArm', 'hand'].map(name => parts.indexOf(name + side) * 16 + base);
    if (arm < base || palm < base || hand < base) continue;
    m.fromArray(row, arm).decompose(at, upper, size);
    m.fromArray(row, palm).decompose(at, lower, size);
    if (size.x < 0.5) continue; // Folded away by a cut.
    bend.copy(upper).invert().multiply(lower);
    const angle = 2 * Math.acos(Math.min(1, Math.abs(bend.w)));
    if (angle <= wristBend) continue;
    const eased = wristBend + 0.5 * (1 - Math.exp((wristBend - angle) / 0.5));
    upper.multiply(bend.slerpQuaternions(still.identity(), bend, eased / angle));
    // The fingers turn along about the palm.
    bend.copy(upper).multiply(lower.invert());
    m.compose(at, upper, size).toArray(row, palm);
    m.fromArray(row, hand).decompose(offset, lower, size);
    offset.sub(at).applyQuaternion(bend).add(at);
    m.compose(offset, lower.premultiply(bend), size).toArray(row, hand);
  }
}

/** Past `elbowTwist` (rad) the upper arm turns about its own length with the forearm. No joint moves, and a second pass changes nothing. */
export function unwindElbows(row: Float32Array, { parts, binds, elbowTwist }: CrowdClip, base = 0): void {
  if (!elbowTwist || !binds) return;
  for (const side of ['L', 'R']) {
    const [arm, fore] = ['arm', 'foreArm'].map(name => parts.indexOf(name + side) * 16);
    if (arm < 0 || fore < 0) continue;
    m.fromArray(row, base + fore).decompose(offset, lower, size);
    if (size.x < 0.5) continue; // Folded away by a cut.
    lower.multiply(bend.setFromRotationMatrix(m.fromArray(binds, fore)));
    m.fromArray(row, base + arm).decompose(at, upper, size);
    still.copy(upper).multiply(bend.setFromRotationMatrix(m.fromArray(binds, arm)));
    // The turn between both since the rest pose, about the bone.
    lower.multiply(still.invert());
    offset.sub(at).normalize();
    const twist = 2 * Math.atan2(lower.x * offset.x + lower.y * offset.y + lower.z * offset.z, lower.w),
      turn = twist - 2 * Math.PI * Math.round(twist / (2 * Math.PI)),
      excess = Math.sign(turn) * Math.max(0, Math.abs(turn) - elbowTwist);
    if (excess) m.compose(at, upper.premultiply(bend.setFromAxisAngle(offset, excess)), size).toArray(row, base + arm);
  }
}
