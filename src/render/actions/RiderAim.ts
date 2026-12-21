import type { Vector3 } from 'three';
import type { Attack } from '../../sim/combat/ActionRunner';
import type { CharacterView } from '../characters/CharacterView';
import { aimMotion } from '../characters/motion/ranged';
import { ease } from '../characters/motion/pose';

type Direction = { x: number; y?: number; z: number };
type Launch = (position: Vector3) => void;

/** Simulation events can arrive before interpolation. Keep the shot until this
 * frame's saddle, handlebar, trigger hand and barrel have all been posed. */
export class RiderAim {
  private direction: Direction = { x: 1, z: 0 };
  private fired = -Infinity;
  private launch?: Launch;
  visible = false;

  get queued() {
    return this.launch && this.direction;
  }

  get pitch() {
    return Math.atan(this.direction.y ?? 0);
  }

  fire(direction: Direction, launch: Launch) {
    this.direction = { ...direction };
    this.launch = launch;
  }

  pose(character: CharacterView, tick: number, id: string, allowed: boolean, pending?: Attack) {
    this.visible = false;
    if (!allowed) {
      this.fired = -Infinity;
      return;
    }
    if (this.launch) this.fired = tick;
    const age = tick - this.fired;
    const raising = pending?.def.id === id && !pending.resolved ? pending : undefined;
    const hold = age >= 0 ? ease(26, 19, age) : 0;
    const weight = Math.max(hold, raising ? ease(raising.activeAt - 6, raising.activeAt, tick) : 0);
    if (!weight) return;
    const aim = raising?.aim ?? this.direction;
    const kick = aimMotion(id, age, 1, 0);
    const pitch = Math.atan2(aim.y ?? 0, Math.hypot(aim.x, aim.z));
    character.aimGun(aim, pitch + kick.elevation - 0.53 * (1 - weight), kick.reach - 0.045, false, 0.035, undefined, weight);
    this.visible = weight > 0.18;
  }

  release(muzzle: Vector3 | null) {
    if (muzzle) this.launch?.(muzzle);
    this.launch = undefined;
  }
}
