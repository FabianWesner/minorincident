/**
 * The building-door registry: building doors standing open (shared door-open helper). Each entry holds `x, z` the
 * threshold point, `nx, nz` the outward normal and `at` the tick it opened. Gameplay owns the state (deterministic,
 * checkpoint-safe through its owner); the district view swings the authored door leaf open (DistrictView.syncDoors).
 * Open with `open`, never by writing the map.
 */
import type { EventBus } from '../../core/EventBus';
import type { GameEvent } from './types';

/** An open building door (see Doors). */
export interface OpenDoor {
  x: number;
  z: number;
  nx: number;
  nz: number;
  at: number;
}

export class Doors {
  readonly opened = new Map<string, OpenDoor>();
  constructor(
    private readonly events: EventBus<GameEvent>,
    private readonly clock: () => number,
  ) {}
  /** Open a building door once (idempotent): the leaf swings out and `gate.changed` fires for audio and tests. */
  open(id: string, door: Omit<OpenDoor, 'at'>, tick = this.clock()): void {
    if (this.opened.has(id)) return;
    this.opened.set(id, { ...door, at: tick });
    this.events.emit({ type: 'gate.changed', tick, id, open: true });
  }
  /** Release a story's held door; the view still waits for bodies to clear its sweep. */
  close(id: string): void {
    if (this.opened.delete(id)) this.events.emit({ type: 'gate.changed', tick: this.clock(), id, open: false });
  }
}
