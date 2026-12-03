/** Commands for changing combat rack capacity without exposing a level-owned system field write. */
import type { Combat } from './Combat';

export function ensureRackCapacity(combat: Combat, size: number): void {
  combat.rackCapacity = Math.max(combat.rackCapacity, size);
}
