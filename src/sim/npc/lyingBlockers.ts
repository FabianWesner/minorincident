/**
 * Lying blockers: a downed human who cannot rise (`lyingHuman`: past his down time while the population cap, the turn
 * chain or the outbreak's rise hold keeps him down) can lie for half a minute. The solid registry already holds every body
 * off him, but no route grid knew him, so a route through the gap he lies in (a gap in a wire line) was planned again and
 * again and the bodies on it pressed into him or walked back and forth. While he lies, his footprint is a nav blocker on
 * the infected grids (scope `'infected'` and the wide-body grid; route only: his body circle stays the contact), so
 * routes, straight-view tests and the courier flow field go around him. The sweep at the end of every civilian update
 * (after the outbreak and the civilian loop, the two state writers) removes it once he is no longer a lying human
 * (rising, saved, finished, hidden, removed). Within `targetClearM` of a target (the courier or anyone an infected is
 * after) he blocks nothing: there the bodies must reach the target, not route around him.
 *
 * No event listener and no snapshot field: levels where nobody lies keep the full-state digest (which counts event
 * listeners) bit-identical.
 *
 * Measured (L4 line-break fixture, 5-run ensembles): blocking every downed human, also during his down phase, made the
 * collapse worse (more route churn around soldiers who rise or turn within seconds); only the held ones are blocked.
 */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { CoverWall } from '../combat/HitQuery';
import { actorRadius, lyingHuman } from '../world/SolidRegistry';
import { dHypot } from '../../core/deterministicMath';

/** A lying body pushed further than this (crowd separation) moves its blocker. */
const moveM = 0.25;
/**
 * No blocker within this distance of a target (the courier, or anyone an infected is after). The blocker exists for the
 * wire-gap back-and-forth on the way; beside the target a closed square only fences the pack off from her (round 3: four
 * downed group members ringed the L7 courier and 11 of 106 bodies had no route).
 */
const targetClearM = 2;

export class LyingBlockers {
  private readonly walls = new Map<number, CoverWall>();
  /** Positions of the current targets, gathered once per tick on first use (only while someone lies). */
  private readonly targets: { x: number; z: number }[] = [];
  private targetsTick = -1;
  constructor(private readonly world: SimWorld) {}
  /** Number of lying humans that currently block the infected grids (QA, tests). */
  get size(): number {
    return this.walls.size;
  }
  /** Places (or keeps) the blocker of `e` while he is a lying human away from every target; removes it near one. */
  hold(e: EntitySnapshot): void {
    if (!lyingHuman(e, this.world.tick)) return;
    const t = e.transform;
    if (this.nearTarget(t)) {
      this.release(e.id);
      return;
    }
    const wall = this.walls.get(e.id);
    if (wall && Math.abs(wall.x - t.x) < moveM && Math.abs(wall.z - t.z) < moveM) return;
    // Half extent = his body radius: a route cell (at the grid's body clearance from the square) never lies closer than
    // a touching body, so no route leads into his circle.
    const half = actorRadius(e),
      next: CoverWall = { x: t.x, y: t.y + 0.2, z: t.z, halfX: half, halfY: 0.25, halfZ: half, routeOnly: true, entityId: e.id };
    this.walls.set(e.id, next);
    this.apply(e.id, next, true);
  }
  /** True when `p` lies within `targetClearM` of the courier or of any living infected's current target. */
  private nearTarget(p: { x: number; z: number }): boolean {
    const w = this.world;
    if (this.targetsTick !== w.tick) {
      this.targetsTick = w.tick;
      this.targets.length = 0;
      const courier = w.entities.get(1);
      if (courier) this.targets.push(courier.transform);
      for (const e of w.systems.infected?.active ?? []) {
        const id = e.infected?.targetId;
        if (!id || id === 1 || e.health.current <= 0 || e.hidden) continue;
        const target = w.entities.get(id);
        if (target && !target.hidden) this.targets.push(target.transform);
      }
    }
    return this.targets.some(
      q => Math.abs(q.x - p.x) <= targetClearM && Math.abs(q.z - p.z) <= targetClearM && dHypot(q.x - p.x, q.z - p.z) <= targetClearM,
    );
  }
  /** Removes the blocker of entity `id` (no-op when it has none). */
  release(id: number): void {
    const wall = this.walls.get(id);
    if (!wall) return;
    this.walls.delete(id);
    this.apply(id, wall, false);
  }
  /** Every tick, after the state writers: drop blockers whose human is no longer a lying human (rose, saved, finished, hidden, removed). */
  sweep(): void {
    if (!this.walls.size) return;
    for (const id of [...this.walls.keys()]) {
      const e = this.world.entities.get(id);
      if (!e || !lyingHuman(e, this.world.tick)) this.release(id);
    }
  }
  /** The grids the infected route on: the infected grid with its districts, and the wide-body grid. */
  private apply(id: number, wall: CoverWall, blocked: boolean): void {
    const grids = this.world.systems.infected?.grids;
    if (!grids) return;
    grids.setBlocker(id, wall, blocked, 'infected');
    grids.wide?.setBlocker(id, wall, blocked);
  }
}
