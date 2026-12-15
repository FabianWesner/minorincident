/**
 * L8 arena retry (PO 2026-12-15, "I think both should be fully reactivated"): a death after an arena's engagement restores
 * that arena's checkpoint, and every animal of the arena that was alive at the engagement comes back at full health, whatever
 * the failed attempt did to it (wounded, killed). Pure helpers of the L8 controller's retry hooks.
 */
import type { EntitySnapshot } from '../../../sim/world/types';

/** The animals of the arena whose engagement checkpoint is being restored (none for any other checkpoint). */
export function arenaRetryIds(arenas: readonly { id: string; ids: readonly number[] }[], checkpointId: string): readonly number[] {
  if (!checkpointId.startsWith('arena-')) return [];
  return arenas.find(a => `arena-${a.id}` === checkpointId)?.ids ?? [];
}

/** Restored snapshot rows of those animals: every one alive at the engagement starts the retry at full health. */
export function healArenaAnimals(entities: EntitySnapshot[], ids: readonly number[]): void {
  const animals = new Set(ids);
  for (const e of entities) if (animals.has(e.id) && e.health.current > 0) e.health.current = e.health.max;
}
