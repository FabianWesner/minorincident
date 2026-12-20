import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { CharacterRig } from '../rig';
import type { CrowdPosePalette } from '../CrowdPosePalette';

const chains = {
  torso: /^(?!root|hip|leg|shin|foot|toes)/,
  head: /^(head|eye|jaw|hair|hat|face)/,
  armL: /^(arm|foreArm|hand|weaponSocket)L/,
  armR: /^(arm|foreArm|hand|weaponSocket)R/,
  foreArmL: /^(foreArm|hand|weaponSocket)L/,
  foreArmR: /^(foreArm|hand|weaponSocket)R/,
  legL: /^(leg|shin|foot|toes)L/,
  legR: /^(leg|shin|foot|toes)R/,
  shinL: /^(shin|foot|toes)L/,
  shinR: /^(shin|foot|toes)R/,
};
export type Link = keyof typeof chains;
const links = Object.keys(chains) as Link[];
const layouts = new WeakMap<readonly string[], { joint: number; children: number[] }[]>();
const offset = new Vector3(),
  relative = new Quaternion();
const rotation = new Quaternion(),
  euler = new Euler(),
  pivot = new Vector3(),
  m = new Matrix4(),
  delta = new Matrix4();

/** Same local-space additive rotations for the courier skeleton and the crowd's absolute joint rows. */
export class JointOffsets {
  private readonly rotations = links.map(() => new Quaternion());
  private readonly active = new Set<number>();
  clear() {
    this.active.clear();
  }
  add(name: Link, x: number, y: number, z: number) {
    this.rotate(name, rotation.setFromEuler(euler.set(x, y, z, 'YXZ')));
  }
  rotate(name: Link, q: Quaternion) {
    const i = links.indexOf(name);
    if (this.active.has(i)) this.rotations[i].multiply(q);
    else this.rotations[i].copy(q);
    this.active.add(i);
  }
  apply(rig: CharacterRig) {
    for (const i of this.active) rig[links[i]].quaternion.multiply(this.rotations[i]);
  }
  crowd(id: number, poses: CrowdPosePalette, frame: number, blend: [number, number]) {
    if (!this.active.size) return frame;
    const { parts } = poses.clip;
    let layout = layouts.get(parts);
    if (!layout) {
      layout = links.map(name => ({
        joint: parts.indexOf(name),
        children: parts.flatMap((part, i) => (chains[name].test(part) ? [i * 16] : [])),
      }));
      layouts.set(parts, layout);
    }
    const result = poses.correct(id, frame, ...blend, row => {
      for (const i of this.active) {
        const { joint, children } = layout[i];
        if (joint < 0) continue;
        m.fromArray(row, joint * 16);
        pivot.setFromMatrixPosition(m);
        rotation.setFromRotationMatrix(delta.extractRotation(m));
        delta.makeRotationFromQuaternion(relative.copy(rotation).multiply(this.rotations[i]).multiply(rotation.invert()));
        delta.setPosition(offset.copy(pivot).sub(pivot.applyMatrix4(delta)));
        for (const start of children) m.fromArray(row, start).premultiply(delta).toArray(row, start);
      }
    });
    blend[1] = 1;
    return result;
  }
}
