/** Contact geometry and movement limits published by owners before contact consumers run. Quantities retain their
 * physical units: radii/spines shape bodies, shift speed bounds nudges, turn speed bounds facing, and courier limits
 * bound when its body can yield. Empty actor rosters and zero yield/detour distances leave ordinary contact in place. */
import { EventBus } from '../../core/EventBus';

export class ContactGeometry {
  readonly events = new EventBus<{ type: 'preparing'; tick: number }>(event => ({ ...event }));
  /** Minimum companion crowd radius; zero uses its physical footprint. */
  companionRadiusM = 0.9;
  companionSpineHalfM = 0;
  /** Maximum crowd nudge per neighbour for a waiting companion (m/s); it always yields to the courier. */
  companionWaitingShiftMs = 0;
  companionWaitingTurnRadS = Infinity;
  courierYieldBelowMs = 0;
  courierYieldInputMax = Infinity;
  courierDetourRadiusM = 0;
  /** Additional actors that may separate the courier; following survivors are always eligible. */
  readonly courierContacts = new Set<number>();
  prepare(tick: number): void {
    this.events.emit({ type: 'preparing', tick });
  }
}
