import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';

type Point = readonly [number, number, number];
/** Hip, knee and ankle of each drawn leg in the rest pose (m). */
export interface LegSockets {
  readonly L: readonly [Point, Point, Point];
  readonly R: readonly [Point, Point, Point];
}

/** Hang both legs from the joints of the drawn body (`legSockets`). The donor's knee sits down in the shoe, so a bent leg
 * folded its shin flat onto the shoe top. The shoes stay where the clip puts them; thigh and shin reach them at length. */
export function seatLegs<T extends CrowdClip>(clip: T, sockets: LegSockets): T {
  if (!clip.binds) return clip;
  const stride = clip.parts.length * 16,
    matrices = Float32Array.from(clip.matrices),
    binds = Float32Array.from(clip.binds);
  const bind = (part: number) => new Matrix4().fromArray(clip.binds!, part * 16);
  const hipPart = clip.parts.indexOf('hip'),
    hipBind = bind(hipPart),
    trunk = new Matrix4(),
    skin = new Matrix4(),
    [hip, knee, ankle, way, bend, to] = Array.from({ length: 6 }, () => new Vector3()),
    turn = new Quaternion(),
    swing = new Quaternion();
  for (const side of ['L', 'R'] as const) {
    const parts = ['leg', 'shin', 'foot'].map(name => clip.parts.indexOf(name + side)),
      joints = sockets[side].map(p => new Vector3(...p)),
      old = parts.map(bind),
      rest = old.map((m, i) => m.clone().invert().setPosition(joints[i])),
      thigh = joints[1].clone().sub(joints[0]),
      calf = joints[2].clone().sub(joints[1]),
      a = thigh.length(),
      b = calf.length();
    for (const [i, part] of parts.entries()) rest[i].clone().invert().toArray(binds, part * 16);
    const place = (base: number, i: number, at: Vector3) => {
      skin.makeRotationFromQuaternion(turn).setPosition(at.clone().sub(to.copy(joints[i]).applyQuaternion(turn)));
      skin.multiply(rest[i]).toArray(matrices, base + parts[i] * 16);
    };
    for (let base = 0; base < matrices.length; base += stride) {
      hip.copy(joints[0]).applyMatrix4(trunk.fromArray(matrices, base + hipPart * 16).multiply(hipBind));
      ankle.copy(joints[2]).applyMatrix4(skin.fromArray(matrices, base + parts[2] * 16).multiply(old[2]));
      way.copy(ankle).sub(hip);
      const span = Math.max(Math.abs(a - b) + 0.012, Math.min((a + b) * 0.999, way.length()));
      way.normalize();
      ankle.copy(hip).addScaledVector(way, span);
      turn.setFromRotationMatrix(skin.extractRotation(trunk.fromArray(matrices, base + parts[0] * 16).multiply(old[0])));
      // The knee points where the front of the thigh does.
      bend.set(1, 0, 0).applyQuaternion(turn);
      bend.addScaledVector(way, -bend.dot(way)).normalize();
      const along = (a * a + span * span - b * b) / (2 * span);
      knee.copy(hip).addScaledVector(way, along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
      turn.premultiply(swing.setFromUnitVectors(bend.copy(thigh).applyQuaternion(turn).normalize(), to.copy(knee).sub(hip).normalize()));
      place(base, 0, hip);
      turn.premultiply(swing.setFromUnitVectors(bend.copy(calf).applyQuaternion(turn).normalize(), to.copy(ankle).sub(knee).normalize()));
      place(base, 1, knee);
      turn.setFromRotationMatrix(skin.extractRotation(trunk.fromArray(matrices, base + parts[2] * 16).multiply(old[2])));
      place(base, 2, ankle);
    }
  }
  return { ...clip, matrices, binds };
}

/** The rest skeleton the foot solver measures, with its leg joints, or all of them (`nearRest`), where the clip's binds have them. */
export function seatedRest(model: Object3D, clip: CrowdClip): Object3D {
  const copy = model.clone(true),
    m = new Matrix4();
  copy.updateMatrixWorld(true);
  const root = copy.getObjectByName('root'),
    soles = root?.userData.soleBounds as number[][] | undefined;
  const seat = (name: string) => {
    const node = copy.getObjectByName(name);
    if (!node?.parent) return;
    m.copy(node.parent.matrixWorld)
      .invert()
      .multiply(new Matrix4().fromArray(clip.binds!, clip.parts.indexOf(name) * 16).invert());
    m.decompose(node.position, node.quaternion, node.scale);
    node.updateWorldMatrix(false, true);
  };
  // Parents stand before their children in the list.
  if (clip.nearRest) clip.parts.forEach(seat);
  for (const [i, side] of ['L', 'R'].entries()) {
    const before = clip.soleRest && new Matrix4().fromArray(clip.soleRest[i]).invert();
    for (const name of ['leg', 'shin', 'foot']) {
      if (!clip.nearRest) seat(name + side);
      if (name !== 'foot' || !soles || !before) continue;
      const node = copy.getObjectByName(name + side)!;
      // The sole box is stored in the shoe's own frame.
      const [x0, y0, z0, x1, y1, z1] = soles[i],
        shift = m.copy(node.matrixWorld).invert().multiply(before),
        [low, high] = [new Vector3(x0, y0, z0), new Vector3(x1, y1, z1)].map(p => p.applyMatrix4(shift));
      root!.userData.soleBounds = (root!.userData.soleBounds as number[][]).map((box, j) => (j === i ? [...low.toArray(), ...high.toArray()] : box));
    }
  }
  return copy;
}

/** A shoe of a falling body turns on its ankle, but no further than `fold` (rad) off the shin. */
export function limitAnkles({ parts, matrices, binds }: CrowdClip, frame: number, fold = 0.75): void {
  const rows = matrices as Float32Array,
    base = frame * parts.length * 16,
    a = new Quaternion(),
    b = new Quaternion(),
    turn = new Matrix4();
  for (const side of ['L', 'R']) {
    const [shin, foot] = ['shin', 'foot'].map(name => parts.indexOf(name + side));
    const skin = (part: number) => new Matrix4().fromArray(rows, base + part * 16).multiply(new Matrix4().fromArray(binds!, part * 16));
    a.setFromRotationMatrix(turn.extractRotation(skin(shin)));
    b.setFromRotationMatrix(turn.extractRotation(skin(foot)));
    const angle = a.angleTo(b);
    if (angle <= fold) continue;
    const m = new Matrix4().fromArray(rows, base + foot * 16),
      at = new Vector3().setFromMatrixPosition(m);
    m.premultiply(turn.makeRotationFromQuaternion(a.slerp(b, fold / angle).multiply(b.invert()))).setPosition(at).toArray(rows, base + foot * 16);
  }
}
