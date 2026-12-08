/**
 * Unstick service: the one place that decides how an actor gets out of a spot it cannot route or walk from. Strategies:
 * - `tryEscape`: walk-out point (a nav pocket narrower than the baked clearance, a fence gap, a search that exhausted
 *   its component, no progress, a body pinned against a solid the grid does not know). The stuck reason picks the search
 *   window; the caller's policy names the body's reach radius, the failed search (outside of which the exit must lie)
 *   and, for a swept half-metre step when no grid cell is in sight, the point the step should lead toward. The way out
 *   must also pass the solid registry (`clearLeg`: statics, hulls, solid corpses). Never teleports.
 * - `clearSpot`: nearest clear spot round a body left inside a solid (walked to without the nav clamp).
 * - `forwardCell`: a reachable cell that advances toward a goal whose own cell lies inside a solid (bounded grids).
 * - `nudge`: a body jammed in a packed group (every step rejected by the contact commit) is relocated at most `stepM`
 *   along its way to the nearest physically clear spot. Level packages decide *when* (their stall windows) only.
 * `retryAt` is the one failed-route back-off: 15 ticks plus the agent's own phase (so a crowd that failed together does
 * not retry together), doubling per repeated failure of the same goal up to 60 ticks.
 */
import { phaseOf } from '../../core/agent';
import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { PathSearch } from '../nav/SearchState';
import type { NavGrid } from '../nav/NavGrid';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { actorRadius } from '../world/SolidRegistry';
import { keyed } from '../world/AgentKeys';
import { findClear } from '../../core/findClear';

type Point = { x: number; z: number };

/**
 * Why the actor is stuck. `no-cell`: no visible grid cell to start a route from. `no-route`: the route search failed
 * (the exit must lie outside its explored pocket). `no-progress`: the stall detector fired (the exit must lie at least
 * 1.5 m away, else the body walks back into the same spot). `no-goal`: a wanderer sees no open goal (it stands in a
 * slot narrower than the nav clearance): it walks at least 2.5 m out, so the next goal pick starts in the open.
 */
export type StuckReason = 'no-cell' | 'no-route' | 'no-progress' | 'no-goal';

/** What Unstick may do for one steering actor (`SteerOptions.unstick`). */
export interface UnstickPolicy {
  /** Reach radius for the straight walk out (bodies pressed against gap posts use a fraction of their radius). */
  radius: number;
  /** When no cell is in sight, take one swept half-metre step toward the goal. */
  sweptStep?: boolean;
  /** After 2 s without any route, walk toward this point (the companion's courier trail). */
  trail?: () => Point | null;
}

/** One walk-out query. */
export interface EscapeQuery {
  radius: number;
  /** The failed route search (`no-route`): only cells it never reached count as an exit. */
  explored?: PathSearch | null;
  /** When no cell is in sight, take one swept half-metre step, choosing the direction that ends nearest this point. */
  sweptToward?: Point;
  /** The waypoint the body was walking to: prefer an exit from which it lies past every solid corpse. */
  onward?: Point;
}

const windows: Record<StuckReason, { range: number; minRange: number }> = {
  'no-cell': { range: 8, minRange: 0 },
  'no-route': { range: 8, minRange: 0 },
  'no-progress': { range: 6, minRange: 1.5 },
  'no-goal': { range: 8, minRange: 2.5 },
};

/** Walk through a gap in a wall: both clearance strips (0.65 m each) and the wall itself. */
const mouthM = 3;

const sweptSteps = [
  [0.5, 0],
  [-0.5, 0],
  [0, 0.5],
  [0, -0.5],
] as const;

/** Where to walk to get out, or null when there is no way out from here (the caller stands and retries later). */
export function tryEscape(world: SimWorld, e: EntitySnapshot, nav: NavGrid, reason: StuckReason, q: EscapeQuery): Point | null {
  const w = windows[reason],
    explored = reason === 'no-route' ? (q.explored ?? null) : null,
    solids = world.solids,
    from = { x: e.transform.x, z: e.transform.z },
    // The grid knows walls, not corpses, hulls or loose props: the walk out must also pass the solid registry.
    leg = (x: number, z: number) => solids.clearLeg(e, from, { x, z }, q.radius),
    onward = q.onward;
  let cell = onward
    ? nav.escapeCell(from, q.radius, w.range, explored, w.minRange, (x, z) => leg(x, z) && solids.clearLeg(e, { x, z }, onward, q.radius))
    : -1;
  if (cell < 0) cell = nav.escapeCell(from, q.radius, w.range, explored, w.minRange, leg);
  if (cell >= 0) return { x: nav.x(cell), z: nav.z(cell) };
  const mouth = explored && pocketMouth(world, e, nav, explored, q.radius);
  if (mouth) return mouth;
  if (!q.sweptToward || reason !== 'no-cell') return null;
  // A narrow corner can hide every grid cell although a clear body-sized path leads round it: one swept step reveals it.
  const to = q.sweptToward;
  let step: Point | null = null;
  for (const [x, z] of sweptSteps) {
    const at = { x: e.transform.x + x, z: e.transform.z + z };
    if (
      !nav.visible(e.transform, at, q.radius) ||
      world.solids.sweep(e, { x: x * 2, z: z * 2 }, 0.5, q.radius, false, false) < 0.499 ||
      nav.escapeCell(at, q.radius, w.range, null) < 0
    )
      continue;
    if (!step || dHypot(at.x - to.x, at.z - to.z) < dHypot(step.x - to.x, step.z - to.z)) step = at;
  }
  return step;
}

/** No exit in sight from here: the nearest cell of the pocket (`explored`) that has one within `mouthM`,
 * e.g. a gap that joins the pocket to the street only across a corner. The body walks there first and finds the way out from that cell. */
function pocketMouth(world: SimWorld, e: EntitySnapshot, nav: NavGrid, explored: PathSearch, radius: number): Point | null {
  const { x, z } = e.transform,
    away = (cell: number) => dHypot(nav.x(cell) - x, nav.z(cell) - z);
  for (const cell of [...explored.cells].sort((a, b) => away(a) - away(b) || a - b)) {
    const at = { x: nav.x(cell), z: nav.z(cell) };
    if (away(cell) > 0.3 && nav.escapeCell(at, radius, mouthM, explored, 0, (ox, oz) => world.solids.clearLeg(e, at, { x: ox, z: oz }, radius)) >= 0)
      return at;
  }
  return null;
}

/** The one failed-route back-off: the tick from which the actor may search again after its `strikes`-th failure in a row. */
export function retryAt(e: EntitySnapshot, tick: number, strikes = 0): number {
  return tick + Math.min(60, (15 + phaseOf(keyed(e), 15)) * (strikes <= 0 ? 1 : strikes === 1 ? 2 : 4));
}

/** Nearest spot within `range` where `clear` holds (rings, no line test: the body may stand inside a solid). */
export function clearSpot(at: Point, range: number, rays: number, clear: (p: Point) => boolean): Point | null {
  if (clear(at)) return { x: at.x, z: at.z };
  return findClear(at, { from: 0.5, to: range, step: 0.5, rays }, clear) ?? null;
}

/** On a bounded grid whose look-ahead goal falls inside a solid: the reachable cell within `rangeM` that best advances
 * toward `target` (along minus a quarter of the sideways offset), or null. */
export function forwardCell(grid: NavGrid, p: Point, target: Point, radius: number, rangeM = 10): Point | null {
  const dx = target.x - p.x,
    dz = target.z - p.z,
    length = dHypot(dx, dz);
  if (length < 1e-6) return null;
  const from = grid.nearestCell(p.x, p.z, radius);
  if (from < 0) return null;
  const reachable = grid.reachableFrom(from),
    cells = Math.ceil(rangeM / grid.cellSize);
  let best: Point | null = null,
    score = 0;
  for (let oz = -cells; oz <= cells; oz++)
    for (let ox = -cells; ox <= cells; ox++) {
      const cell = grid.cell(p.x + ox * grid.cellSize, p.z + oz * grid.cellSize);
      if (cell < 0 || !reachable[cell]) continue;
      const x = grid.x(cell) - p.x,
        z = grid.z(cell) - p.z,
        d = dHypot(x, z);
      if (d < 0.75 || d > rangeM) continue;
      const along = (x * dx + z * dz) / length,
        side = Math.abs(x * dz - z * dx) / length;
      const value = along - side * 0.25;
      if (along > 0.25 && value > score) {
        best = { x: grid.x(cell), z: grid.z(cell) };
        score = value;
      }
    }
  return best;
}

/** How a level nudges a jammed body (`nudge`). */
export interface NudgePolicy {
  /** At most this far along the way. */
  stepM: number;
  /** SolidRegistry search range round the stepped point. */
  rangeM: number;
  writer: string;
  /** Line-test grid: only steps in straight reach count; with it, side steps (±0.5, ±1 rad) are tried too. */
  nav?: NavGrid;
}

/**
 * A body jammed in a packed group has no legal step: relocate it at most `stepM` toward `toward` to the nearest
 * physically clear spot (the SolidRegistry contact rules). True when it moved.
 */
export function nudge(world: SimWorld, e: EntitySnapshot, toward: Point, p: NudgePolicy): boolean {
  const t = e.transform,
    d = dHypot(toward.x - t.x, toward.z - t.z);
  if (d < 0.3) return false;
  const step = Math.min(p.stepM, d);
  if (!p.nav)
    return world.solids.relocate(
      e,
      { x: t.x + ((toward.x - t.x) / d) * step, y: t.y, z: t.z + ((toward.z - t.z) / d) * step },
      p.writer,
      p.rangeM,
      false,
    );
  const heading = dAtan2(toward.z - t.z, toward.x - t.x),
    radius = actorRadius(e);
  for (const turn of [0, 0.5, -0.5, 1, -1]) {
    const angle = heading + turn,
      at = { x: t.x + dCos(angle) * step, z: t.z + dSin(angle) * step };
    if (!p.nav.visible(t, at, radius)) continue;
    if (world.solids.relocate(e, { x: at.x, y: t.y, z: at.z }, p.writer, p.rangeM, false)) return true;
  }
  return false;
}
