import type { Combat } from './Combat';

/** Drop projectiles when a level commits a story handover. */
export function clearProjectiles(combat: Combat): void {
  combat.projectiles.length = 0;
}
