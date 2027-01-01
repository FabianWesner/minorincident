import { Vector3, type Object3D } from 'three';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { Crowd } from '../../../filmlab/crowd';
import type { Doll } from '../../page/doll';
import { World } from '../../core/world';
import { casting, film } from './given';

const marks = new WeakMap<SimWorld, Object3D>();
export function brother(world: SimWorld, mark?: Object3D) {
  if (!casting?.strict || !film.brother) return false;
  if (mark) marks.set(world, mark);
  return true;
}

type Walker = { d: Doll; x: number; z: number; time: number };
const stage = new World();
const point = new Vector3();

/** The child follows a mark or his escort path. No combat state enters this solver. */
export class Children {
  private walkers = new Map<number, Walker>();
  /** How much of a child is drawn in this picture. */
  private there?: (id: number, d: Doll) => number;
  constructor(private ground: World, private make: () => Doll) {}
  draw(world: SimWorld, crowd: Crowd, there?: (id: number, d: Doll) => number) {
    this.there = there;
    const time = world.tick / 60;
    const mark = marks.get(world);
    let shown = !!mark?.parent;
    for (let node = mark?.parent; node; node = node.parent) if (!node.visible) shown = false;
    if (shown && mark) {
      mark.getWorldPosition(point);
      this.walk(0, point.x, point.z, 0, false, time, crowd);
    }
    for (const e of world.entities.iterate()) {
      if (!e.escort?.child || e.hidden) continue;
      const { x, y, z, yaw } = e.transform;
      const rise = e.passengerOf === undefined ? 0 : Math.max(0, y - 0.7 - this.ground.land(x, z));
      this.walk(e.id, x, z, yaw + Math.PI / 2, e.escort.state === 'cover' || e.escort.state === 'scared', time, crowd, rise);
    }
    for (const [id, w] of this.walkers) if (w.time !== time) {
      w.d.dispose();
      this.walkers.delete(id);
    }
  }
  private walk(id: number, x: number, z: number, yaw: number, cover: boolean, time: number, crowd: Crowd, rise = 0) {
    let w = this.walkers.get(id);
    if (!w || time < w.time || time - w.time > 0.25 || Math.hypot(w.x - x, w.z - z) > 1.5) {
      const d = w?.d ?? this.make();
      d.reset(id ? this.ground : stage, x, z, yaw, id + 1);
      w = { d, x, z, time };
      this.walkers.set(id, w);
    }
    const dt = time - w.time, d = w.d, f = d.figure;
    if (dt > 0) {
      const n = Math.ceil(dt * 60), dx = x - w.x, dz = z - w.z;
      f.gait.hiding = cover;
      for (let k = 1; k <= n; k++) {
        Object.assign(f.intent, { x: w.x + dx * k / n, z: w.z + dz * k / n, vx: dx / dt, vz: dz / dt, yaw, scared: cover ? 0.8 : 0 });
        f.tick(dt / n);
      }
      d.keep(dt);
      Object.assign(w, { x, z, time });
    }
    const hip = f.skin.hip[1];
    f.skin.hip[1] += rise;
    crowd.veil = this.there?.(id, d) ?? 1;
    d.crowd(1, crowd, false, f.skin);
    crowd.veil = 1;
    f.skin.hip[1] = hip;
  }
  dispose() {
    for (const w of this.walkers.values()) w.d.dispose();
    this.walkers.clear();
  }
}
