import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import { clamp } from '../../core/math';

/** Metres at which an infected that comes at her makes her raise her hands, and up to which it keeps them up. */
const comes = 4, stays = 5.5;
/** Ticks the hands stay up after the last sign of a fight; seconds they take up and down. */
const lasts = 150, up = 0.3, down = 0.8;
const hostile = new Set(['chase', 'attack', 'bite']);

/** When she has her empty hands before her: in a fight, and a little after it. */
export class Fists {
  private tick = -1;
  private seen = -Infinity;
  private health = NaN;
  private level = 0;
  /** Somebody comes at her, or did a moment ago. */
  get raised() { return this.tick - this.seen < lasts; }
  step(world: SimWorld) {
    const { tick } = world, went = tick - this.tick;
    if (!went) return this.level;
    this.tick = tick;
    // Another place or an earlier time: that fight is not hers any more.
    if (went < 0 || went > 60) {
      this.seen = -Infinity;
      this.level = 0;
    }
    const e = world.entities.get(1), s = e?.survivor;
    if (!e || !s) return (this.level = 0);
    const hurt = e.health.current < this.health;
    this.health = e.health.current;
    if (hurt || s.knockdown || (s.attack && tick <= s.attack.endsAt) || this.threatened(world, e.transform)) this.seen = tick;
    const raise = tick - this.seen < lasts;
    this.level = clamp(this.level + (Math.min(went, 6) / 60) * (raise ? 1 / up : -1 / down), 0, 1);
    return this.level;
  }
  private threatened(world: SimWorld, at: { x: number; z: number }) {
    const reach = this.level > 0 ? stays : comes;
    for (const o of world.entities.iterate())
      if (o.infected && !o.hidden && o.health.current > 0 && Math.hypot(o.transform.x - at.x, o.transform.z - at.z) < (hostile.has(o.infected.state) ? reach : 3)) return true;
    return false;
  }
}
