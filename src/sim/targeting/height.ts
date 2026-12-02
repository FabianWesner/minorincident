/**
 * Vertical reach of attacks: whether two bodies stand on the same floor for melee, bites and hits. Infected brains,
 * NPC defence, allies and damage all ask it, so it sits below combat and the actor systems with storyProtection.ts.
 */
import type { EntitySnapshot } from '../world/types';
import { survivor } from '../../data/survivor';

/** Feet/support level for combat, using each character controller's body-centre offset. */
function combatLevel(entity: Pick<EntitySnapshot, 'transform' | 'survivor'> & Partial<Pick<EntitySnapshot, 'companion'>>): number {
  return entity.transform.y - (entity.survivor ? survivor.height / 2 : entity.companion ? 0.3 : 0.7);
}

/** Attacks may cross small lips, but cannot reach a separate floor above or below. */
export function combatHeightReachable(a: Parameters<typeof combatLevel>[0], b: Parameters<typeof combatLevel>[0], reach = 0.9): boolean {
  return Math.abs(combatLevel(a) - combatLevel(b)) <= reach;
}
