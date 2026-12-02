/** Authored damage exemptions and final-pursuer vulnerability. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** @levelStrategy A bounded behavior contract; the hook ratchet counts its supplied instance as one concept. */
export interface DamageStrategy {
  /** This hit does nothing at all (protected followers, safe rooms). */
  immune?(world: SimWorld, hit: { actionId: string; type: string }, source: EntitySnapshot, target: EntitySnapshot): boolean;
  /** The pursuing Mega can be killed for good. */
  megaVulnerable?(world: SimWorld): boolean;
}
