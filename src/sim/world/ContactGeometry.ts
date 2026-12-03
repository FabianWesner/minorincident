/** Contact geometry published as named, complete modes before shared contact consumers run. */
import { EventBus } from '../../core/EventBus';

export class ContactGeometry {
  readonly events = new EventBus<{ type: 'preparing'; tick: number }>(event => ({ ...event }));
  private queue: {
    radiusM: number;
    spineHalfM: number;
    waitingShiftMs: number;
    waitingTurnRadS: number;
    courierYield: { belowMs: number; inputMax: number };
    contacts: Set<number>;
  } | null = null;
  private yield: { belowMs: number; inputMax: number } | null = null;
  get companionQueue() {
    return this.queue;
  }
  get courierYield() {
    return this.yield;
  }
  setCompanionQueue(mode: typeof this.queue): void {
    this.queue = mode;
  }
  setCourierYield(mode: typeof this.yield): void {
    this.yield = mode;
  }
  prepare(tick: number): void {
    this.events.emit({ type: 'preparing', tick });
  }
}
