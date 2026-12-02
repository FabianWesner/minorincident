/** Authored approach behavior advances scripted legs and determines how an army pursuit closes during a retreat. */
import type { SimWorld } from '../../root/SimWorld';
import type { EntitySnapshot } from '../../world/types';
/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface AuthoredApproachStrategy {
  /** This scripted walker is on a level-owned leg sequence (a hit keeps it); with `arrived` the level also advances it. */
  scriptedLeg?(world: SimWorld, e: EntitySnapshot, arrived: boolean): boolean;
  /** Arrival tolerance (m) at a scripted walker's point; undefined = 0.6 m. */
  scriptArrivalM?(world: SimWorld, e: EntitySnapshot): number | undefined;
  /** The level's army is in full retreat: army-bound approaches run, and a grabbed soldier needs a rescue. */
  armyRetreating?(world: SimWorld): boolean;
  /** Directed pursuits of someone other than the courier close at chase pace (no investigation walk). */
  pressAtChasePace?(world: SimWorld): boolean;
}
