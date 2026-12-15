/**
 * L8 arena retry (PO 2026-12-15, "I think both should be fully reactivated"): a death after an arena's engagement restores
 * that arena's checkpoint, and every animal of the arena that was alive at the engagement comes back at full health, whatever
 * the failed attempt did to it (wounded, killed). Pure helpers of the L8 controller's retry hooks.
 *
 * Exception: the elephant yard keeps the L8-11 fail-forward (the bull keeps its wounds on a retry). Skilled bot with the full
 * reset (g-l8-lions review): elephant 4 deaths / 440 s on seed 1, 19 deaths and no clear on seed 2 (tick budget); every other
 * arena cleared with 0-1 deaths. The yard has one animal, so a retry there is consistent: a killed bull ends the fight.
 */
import type { EntitySnapshot } from '../../../sim/world/types';

/** Arenas whose retry keeps each living animal's wounds instead of restarting at full health. */
export const woundsKeptOnRetry: ReadonlySet<string> = new Set(['elephant']);

/** What a retry from `checkpointId` does to the arena animals: restore them whole (`reset`) or keep their wounds. */
export type ArenaRetry = { reset: readonly number[]; wounds: ReadonlyMap<number, number> };

/** The animals of the arena whose engagement checkpoint is being restored (none for any other checkpoint). */
export function arenaRetryIds(arenas: readonly { id: string; ids: readonly number[] }[], checkpointId: string): readonly number[] {
  if (!checkpointId.startsWith('arena-')) return [];
  return arenas.find(a => `arena-${a.id}` === checkpointId)?.ids ?? [];
}

/** Read-only, before the restore: the arena's animals, and for a wounds-kept arena each living animal's current health. */
export function arenaRetry(
  arenas: readonly { id: string; ids: readonly number[] }[],
  checkpointId: string,
  health: (id: number) => number,
): ArenaRetry {
  const arena = arenas.find(a => `arena-${a.id}` === checkpointId);
  const ids = arenaRetryIds(arenas, checkpointId);
  if (!arena || !woundsKeptOnRetry.has(arena.id)) return { reset: ids, wounds: new Map() };
  const wounds = new Map<number, number>();
  for (const id of ids) if (health(id) > 0) wounds.set(id, health(id));
  return { reset: [], wounds };
}

/** Restored snapshot rows of those animals: every one alive at the engagement starts the retry at full health. */
export function healArenaAnimals(entities: EntitySnapshot[], ids: readonly number[]): void {
  const animals = new Set(ids);
  for (const e of entities) if (animals.has(e.id) && e.health.current > 0) e.health.current = e.health.max;
}

/** Apply a retry to the restored snapshot rows (full health, or the kept wounds). */
export function applyArenaRetry(entities: EntitySnapshot[], retry: ArenaRetry): void {
  healArenaAnimals(entities, retry.reset);
  for (const e of entities) {
    const wound = retry.wounds.get(e.id);
    if (wound !== undefined) e.health.current = Math.min(e.health.current, wound);
  }
}
