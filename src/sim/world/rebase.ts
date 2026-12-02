/**
 * The one entity rebase: every restore path that brings back an entity recorded at an earlier tick (checkpoint retry,
 * live-save resume, chunk wake-up, transport handover) shifts all its tick fields (`entityTicks`) by the elapsed ticks
 * under the one rule of src/core/ticks.ts, then re-arms a restored infected brain. A live-save resume first continues
 * the saved clock (`continueClock`), so its record never needs a negative shift.
 */
import { rebaseTicks } from '../../core/ticks';
import type { EntitySnapshot } from './types';
import { entityTicks } from './entityTicks';
import type { SimWorld } from '../root/SimWorld';

/** A live-save resume runs on in the saved timeline: a fresh world whose clock is behind the record jumps to the saved
 * tick (a negative shift would push recent stamps to <= 0, which reads as "unset"). Returns the delta to rebase by (>= 0). */
export function continueClock(world: Pick<SimWorld, 'tick'>, savedTick: number): number {
  if (world.tick < savedTick) world.tick = savedTick;
  return world.tick - savedTick;
}

export function rebaseEntity(world: Pick<SimWorld, 'infected'>, e: EntitySnapshot, delta: number): void {
  rebaseTicks(e, entityTicks, delta);
  if (e.infected) world.infected?.rearmRestored(e.infected);
}
