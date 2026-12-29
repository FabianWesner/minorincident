// Puts the pose of a Beast on the joints and faces of a loaded figure (tools/filmlab/figure.ts).
import type { Mesh, Object3D } from 'three/webgpu';
import type { Figure } from '../../filmlab/figure';
import { qrot } from '../core/math';
import { Beast, nature, type Nature } from './beast';

type Told = { joints: Record<string, [number, number, number]>; parents: Record<string, string>; beast?: { nature?: Partial<Nature> } };
export class Puppet {
  readonly beast: Beast;
  private readonly bones: [string, string | undefined, Object3D][] = [];
  private readonly faces: [number[], number, string][] = [];
  constructor(readonly f: Figure, readonly told: Told, seed = 1) {
    this.beast = new Beast(told.joints, told.parents, { ...nature, ...told.beast?.nature }, seed);
    for (const n of ['root', ...Object.keys(told.joints)]) {
      const b = f.bone(n);
      if (b) this.bones.push([n, told.parents[n], b]);
      else console.error(`the figure has no joint ${n}`);
    }
    for (const m of f.meshes as (Mesh & { morphTargetInfluences: number[] })[]) for (const [n, i] of Object.entries(m.morphTargetDictionary ?? {})) if (n in this.beast.face) this.faces.push([m.morphTargetInfluences, i, n]);
  }
  /** Mood shapes that this file really has. */
  get has() {
    return [...new Set(this.faces.map(f => f[2]))];
  }
  show() {
    const { place, world, local, face, push } = this.beast, v = [0, 0, 0];
    for (const [n, p, b] of this.bones) {
      if (!p) { b.position.fromArray(place.root); b.quaternion.fromArray(world.root); continue; }
      const w = world[p], a = place[p], c = place[n];
      qrot(v, [-w[0], -w[1], -w[2], w[3]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
      if (n === 'tongue1') (v[2] += push), (v[1] += 0.03 * push);
      b.position.fromArray(v);
      b.quaternion.fromArray(local[n]);
    }
    for (const [to, i, n] of this.faces) to[i] = face[n];
  }
}
