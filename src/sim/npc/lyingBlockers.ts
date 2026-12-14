/**
 * Lying blockers: a downed human who cannot rise (`lyingHuman`: past his down time while the population cap, the turn
 * chain or the outbreak's rise hold keeps him down) can lie for half a minute. The solid registry already holds every body
 * off him, but no route grid knew him, so a route through the gap he lies in (a gap in a wire line) was planned again and
 * again and the bodies on it pressed into him or walked back and forth. While he lies, his footprint is a nav blocker on
 * the infected grids (scope `'infected'` and the wide-body grid; route only: his body circle stays the contact), so
 * routes, straight-view tests and the courier flow field go around him. It is removed the tick he leaves `down` (rising,
 * saved, finished) and on the periodic sweep (hidden, removed).
 *
 * Measured (L4 line-break fixture, 5-run ensembles): blocking every downed human, also during his down phase, made the
 * collapse worse (more route churn around soldiers who rise or turn within seconds); only the held ones are blocked.
 */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { CoverWall } from '../combat/HitQuery';
import { actorRadius, lyingHuman } from '../world/SolidRegistry';

/** A lying body pushed further than this (crowd separation) moves its blocker. */
const moveM = 0.25;
/** Sweep period (ticks) for blockers whose human vanished without a state change. */
const sweepTicks = 30;

export class LyingBlockers {
  private readonly walls = new Map<number, CoverWall>();
  constructor(private readonly world: SimWorld) {
    // Every civilian state writer (Civilians, the outbreak) announces the change: leaving `down` frees the ground at once.
    world.events.on('civilian.state', event => {
      if (event.type === 'civilian.state' && event.state !== 'down') this.release(event.id);
    });
  }
  /** Number of lying humans that currently block the infected grids (QA, tests). */
  get size(): number {
    return this.walls.size;
  }
  /** Places (or keeps) the blocker of `e` while he is a lying human. */
  hold(e: EntitySnapshot): void {
    if (!lyingHuman(e, this.world.tick)) return;
    const t = e.transform,
      wall = this.walls.get(e.id);
    if (wall && Math.abs(wall.x - t.x) < moveM && Math.abs(wall.z - t.z) < moveM) return;
    // Half extent = his body radius: a route cell (at the grid's body clearance from the square) never lies closer than
    // a touching body, so no route leads into his circle.
    const half = actorRadius(e),
      next: CoverWall = { x: t.x, y: t.y + 0.2, z: t.z, halfX: half, halfY: 0.25, halfZ: half, routeOnly: true, entityId: e.id };
    this.walls.set(e.id, next);
    this.apply(e.id, next, true);
  }
  /** Removes the blocker of entity `id` (no-op when it has none). */
  release(id: number): void {
    const wall = this.walls.get(id);
    if (!wall) return;
    this.walls.delete(id);
    this.apply(id, wall, false);
  }
  /** On the sweep beat: drop blockers whose human is no longer a lying human (hidden, removed, healed). */
  sweep(): void {
    if (!this.walls.size || this.world.tick % sweepTicks) return;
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
