/**
 * Per-actor route memory of NPC steering (`moveNpc`): kept on the entity (`EntitySnapshot.steering`) so checkpoints,
 * retries and the state hash carry it, instead of side maps keyed by entity id that survived a restore unchanged.
 */
import { tickFields } from '../../core/ticks';

type Point = { x: number; z: number };

export interface NpcRouteMemory {
  /** Last walk-out search (repeated only after the body moved 0.1 m or 30 ticks passed): where it stood and the exit. */
  escape?: { x: number; z: number; tick: number; to: Point | null };
  /** A failed route to (x, z): no new search before `until`; `strikes` failures in a row double the back-off. */
  failed?: { x: number; z: number; until: number; strikes: number };
  /** First tick of a companion's current run of failed route searches (the trail walk starts after 120 ticks). */
  routelessSince?: number;
}

export const npcRouteMemoryTicks = tickFields<NpcRouteMemory>({
  escape: { obj: { tick: 'always' } },
  failed: { obj: { until: 'always' } },
  routelessSince: 'defined',
});
