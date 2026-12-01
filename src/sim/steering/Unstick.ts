/**
 * Unstick service: the one place that decides where an actor walks to get out of a spot it cannot route from (a nav
 * pocket narrower than the baked clearance, a fence gap, a route search that exhausted its component, no progress).
 * `tryEscape` is the one pocket escape every steering driver calls (infected brains, followers/companion/allies through
 * `moveNpc`, the Mega Alpha's escalation): the stuck reason picks the search window, the caller's policy names the body's
 * reach radius, the failed search (outside of which the exit must lie) and, for a swept half-metre step when no grid
 * cell is in sight, the point the step should lead toward. It never teleports; relocation stays with the callers that
 * own a scripted placement (checkpoint, cutscene, companion respawn).
 * `retryAt` is the one failed-route back-off: 15 ticks plus the agent's own phase (so a crowd that failed together does
 * not retry together), doubling per repeated failure of the same goal up to 60 ticks.
 */
import { phaseOf } from '../../core/agent';
import { dHypot } from '../../core/deterministicMath';
import type { NavGrid, PathSearch } from '../ai/NavGrid';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { keyed } from '../world/AgentKeys';

type Point = { x: number; z: number };

/**
 * Why the actor is stuck. `no-cell`: no visible grid cell to start a route from. `no-route`: the route search failed
 * (the exit must lie outside its explored pocket). `no-progress`: the stuck detector fired (the exit must lie at least
 * 1.5 m away, else the body walks back into the same spot). `no-goal`: a wanderer sees no open goal (it stands in a
 * slot narrower than the nav clearance): it walks at least 2.5 m out, so the next goal pick starts in the open.
 */
export type StuckReason = 'no-cell' | 'no-route' | 'no-progress' | 'no-goal';

/** What Unstick may do for one actor. */
export interface UnstickPolicy {
  /** Reach radius for the straight walk out (bodies pressed against gap posts use a fraction of their radius). */
  radius: number;
  /** The failed route search (`no-route`): only cells it never reached count as an exit. */
  explored?: PathSearch | null;
  /** When no cell is in sight, take one swept half-metre step, choosing the direction that ends nearest this point. */
  sweptToward?: Point;
}

const windows: Record<StuckReason, { range: number; minRange: number }> = {
  'no-cell': { range: 8, minRange: 0 },
  'no-route': { range: 8, minRange: 0 },
  'no-progress': { range: 6, minRange: 1.5 },
  'no-goal': { range: 8, minRange: 2.5 },
};

const sweptSteps = [
  [0.5, 0],
  [-0.5, 0],
  [0, 0.5],
  [0, -0.5],
] as const;

/** Where to walk to get out, or null when there is no way out from here (the caller stands and retries later). */
export function tryEscape(world: SimWorld, e: EntitySnapshot, nav: NavGrid, reason: StuckReason, p: UnstickPolicy): Point | null {
  const w = windows[reason],
    cell = nav.escapeCell(e.transform, p.radius, w.range, reason === 'no-route' ? (p.explored ?? null) : null, w.minRange);
  if (cell >= 0) return { x: nav.x(cell), z: nav.z(cell) };
  if (!p.sweptToward) return null;
  // A narrow corner can hide every grid cell although a clear body-sized path leads round it: one swept step reveals it.
  const to = p.sweptToward;
  let step: Point | null = null;
  for (const [x, z] of sweptSteps) {
    const at = { x: e.transform.x + x, z: e.transform.z + z };
    if (
      !nav.visible(e.transform, at, p.radius) ||
      world.solids.sweep(e, { x: x * 2, z: z * 2 }, 0.5, p.radius, false, false) < 0.499 ||
      nav.escapeCell(at, p.radius, w.range, null) < 0
    )
      continue;
    if (!step || dHypot(at.x - to.x, at.z - to.z) < dHypot(step.x - to.x, step.z - to.z)) step = at;
  }
  return step;
}

/** The one failed-route back-off: the tick from which the actor may search again after its `strikes`-th failure in a row. */
export function retryAt(e: EntitySnapshot, tick: number, strikes = 0): number {
  return tick + Math.min(60, (15 + phaseOf(keyed(e), 15)) * (strikes <= 0 ? 1 : strikes === 1 ? 2 : 4));
}
