/**
 * The one entity rebase: every restore path that brings back an entity recorded at an earlier tick (checkpoint retry,
 * live-save resume, chunk wake-up, transport handover) shifts all its tick fields (`entityTicks`) by the elapsed ticks
 * under the one rule of src/core/ticks.ts, then re-arms a restored infected brain.
 */
import { rebaseTicks } from '../../core/ticks';
import { entityTicks, type EntitySnapshot } from './types';
import type { SimWorld } from './SimWorld';

export function rebaseEntity(world: Pick<SimWorld, 'infected'>, e: EntitySnapshot, delta: number): void {
  rebaseTicks(e, entityTicks, delta);
  if (e.infected) world.infected?.rearmRestored(e.infected);
}
