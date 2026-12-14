import type { Vec2 } from '../../core/maths';
import type { EntitySnapshot } from '../world/types';

/** An uninfected listener (ally, civilian) hears only within 2 m: the range half of `Perception.hears`, also the cheap
 * prefilter of the allies' audible-threat scan (one rule, one place). */
export function withinUninfectedHearing(listener: EntitySnapshot, target: Vec2): boolean {
  const dx = target.x - listener.transform.x,
    dz = target.z - listener.transform.z;
  return dx * dx + dz * dz <= 4;
}
