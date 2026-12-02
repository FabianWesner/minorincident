/** Enclosure lifecycle determines when authored animals leave their activities and how they transform during their fight. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface EnclosureLifecycle {
  /** Pens and enclosures are open (animals stop their enclosure activities). */
  enclosuresOpen?(world: SimWorld): boolean;
  /** A bitten animal turns in place (no collapse and rise) while its fight runs. */
  turnsInPlace?(world: SimWorld, e: EntitySnapshot): boolean;
}
