import { Matrix4, Quaternion, Vector3 } from 'three';

/** Hang both arms from the drawn shoulders (`shoulderPivot`, the right one in the rest pose; m). The shared rig turns them about points
 * up to 14 cm higher, beside the neck, so a raised arm slid out of its armhole and drew the sleeve to a strip. The hands stay where
 * the pose puts them as far as the arm reaches; elbows bend the way they did. Returns the moved binds and the correction of one row. */
export function drawnShoulders(
  rigBinds: Float32Array,
  parts: string[],
  parents: readonly number[],
  pivot: readonly [number, number, number],
) {
  const binds = rigBinds.slice(),
    bind = (part: number) => new Matrix4().fromArray(rigBinds, part * 16),
    torso = parts.indexOf('torso'),
    torsoBind = bind(torso);
  const arms = (['L', 'R'] as const).map(side => {
    const [arm, foreArm, hand] = ['arm', 'foreArm', 'hand'].map(name => parts.indexOf(name + side)),
      rest = [arm, foreArm, hand].map(part => bind(part).invert()),
      shoulder = new Vector3(pivot[0], pivot[1], side === 'L' ? -pivot[2] : pivot[2]),
      elbow = new Vector3().setFromMatrixPosition(rest[1]),
      wrist = new Vector3().setFromMatrixPosition(rest[2]);
    rest[0]
      .setPosition(shoulder)
      .clone()
      .invert()
      .toArray(binds, arm * 16);
    const carried = parts
      .map((_, i) => i)
      .filter(i => {
        for (let p = i; p >= 0; p = parents[p]) if (p === hand) return true;
        return false;
      });
    const upper = elbow.clone().sub(shoulder),
      lower = wrist.clone().sub(elbow);
    return {
      arm,
      foreArm,
      carried,
      hand,
      shoulder,
      elbow,
      upper,
      lower,
      slack: wrist.distanceTo(shoulder) / (upper.length() + lower.length()),
    };
  });
  const skin = new Matrix4(),
    old = [0, 1].map(() => new Matrix4()),
    [at, way, bend, elbowAt, target, moved] = Array.from({ length: 6 }, () => new Vector3()),
    turn = new Quaternion(),
    swing = new Quaternion();
  const correct = (world: Matrix4[]) => {
    for (const { arm, foreArm, hand, carried, shoulder, elbow, upper, lower, slack } of arms) {
      const a = upper.length(),
        b = lower.length(),
        full = a + b;
      at.copy(shoulder).applyMatrix4(skin.multiplyMatrices(world[torso], torsoBind));
      target.setFromMatrixPosition(world[hand]);
      way.copy(target).sub(at);
      const wanted = way.length(),
        // Past the reach of the resting arm it stretches softly, so the elbow never snaps straight.
        soft = Math.min(slack, 0.99) * full,
        room = full * 0.998 - soft,
        span = Math.max(Math.abs(a - b) + 0.01, wanted > soft ? soft + room * (1 - Math.exp((soft - wanted) / room)) : wanted);
      way.normalize();
      bend.setFromMatrixPosition(world[foreArm]).sub(at);
      bend.addScaledVector(way, -bend.dot(way)).normalize();
      const along = (a * a + span * span - b * b) / (2 * span);
      elbowAt
        .copy(at)
        .addScaledVector(way, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
      old[0].copy(world[arm]).multiply(bind(arm));
      old[1].copy(world[foreArm]).multiply(bind(foreArm));
      turn.setFromRotationMatrix(old[0]);
      turn.premultiply(
        swing.setFromUnitVectors(bend.copy(upper).applyQuaternion(turn).normalize(), moved.copy(elbowAt).sub(at).normalize()),
      );
      place(world[arm], turn, shoulder, at, binds, arm);
      moved.copy(at).addScaledVector(way, span);
      turn.setFromRotationMatrix(old[1]);
      turn.premultiply(
        swing.setFromUnitVectors(bend.copy(lower).applyQuaternion(turn).normalize(), target.copy(moved).sub(elbowAt).normalize()),
      );
      place(world[foreArm], turn, elbow, elbowAt, binds, foreArm);
      moved.sub(target.setFromMatrixPosition(world[hand]));
      for (const part of carried) for (const [k, v] of moved.toArray().entries()) world[part].elements[12 + k] += v;
    }
  };
  return { binds, correct };
}
const joint = new Matrix4(),
  offset = new Vector3();
/** Joint matrix of a part whose rest point `from` lies at `to` and whose skin is turned by `turn`. */
function place(out: Matrix4, turn: Quaternion, from: Vector3, to: Vector3, binds: Float32Array, part: number): void {
  out.makeRotationFromQuaternion(turn).setPosition(offset.copy(from).applyQuaternion(turn).negate().add(to));
  out.multiply(joint.fromArray(binds, part * 16).invert());
}
