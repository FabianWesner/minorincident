/** Authored combat staging keeps a scripted reveal and its stunt attacks consistent across shared brains and damage. */
import type { SimWorld } from '../../root/SimWorld';
import type { EntitySnapshot } from '../../world/types';
/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface CombatStaging {
  /** A scripted beat in which nobody starts a new swing at the courier. */
  swingsHeld?(world: SimWorld): boolean;
  /** The pursuer is the actor of a level-staged stunt this tick (its special-move presentation; the pursuit keeps its route). */
  stagedStunt?(world: SimWorld, e: EntitySnapshot): boolean;
  /** A level-staged special attack: hits and stuns never cancel it, and a hit never interrupts its windup. */
  authoredSpecial?(world: SimWorld, attack: { attackId: number; move: string }): boolean;
}
