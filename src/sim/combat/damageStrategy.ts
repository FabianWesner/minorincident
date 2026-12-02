/** Authored damage exemptions for protected actors. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface DamageStrategy {
  /** This hit does nothing at all (protected followers, safe rooms). */
  immune?(world: SimWorld, hit: { actionId: string; type: string }, source: EntitySnapshot, target: EntitySnapshot): boolean;
}
