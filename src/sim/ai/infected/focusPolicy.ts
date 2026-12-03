/** Focus retention after noticing a new human. Levels with directed arrivals provide this one question; the ordinary
 * brain releases its previous focus when it starts a new chase. */
import type { SimWorld } from '../../root/SimWorld';
import type { EntitySnapshot } from '../../world/types';

/** @levelStrategy Which directed focus survives a new sighting. */
export interface SightingFocusStrategy {
  retain(world: SimWorld, actor: EntitySnapshot, target: EntitySnapshot, assignedFocus: boolean): boolean;
}

export const sameTargetFocus: SightingFocusStrategy = {
  retain: (_world, actor, target, assignedFocus) => assignedFocus || actor.infected?.human?.focusId === target.id,
};
