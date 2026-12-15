/**
 * NavSet: every agent pathfinding grid of a world and the one blocker fan-out over them. It owns the base walk grid
 * (humans, and the infected unless an admission grid exists), the infected admission grid, the wide-body grid, the
 * district navigation grids and the grids other systems attach (the Mega Alpha's own-clearance grid). A door, prop or
 * hatch that opens or closes calls `setBlocker` once; scope `'infected'` reaches only the grids the infected walk on.
 * Grids derived by revision (follower caches, `withClearance` snapshots) need no fan-out. The A* search state stays
 * per grid (src/sim/nav/NavGrid.ts).
 */
import type { CoverWall } from '../combat/HitQuery';
import type { DistrictNavigation } from '../nav/DistrictNavigation';
import type { NavGrid } from '../nav/NavGrid';
import type { SimWorld } from '../root/SimWorld';

/** `'all'`: every grid; `'infected'`: only the infected grid (admission, else base) and the district grids. */
export type BlockerScope = 'all' | 'infected';

export class NavSet {
  /** Grids other systems keep at their own clearance; each provider returns the grid current at call time. */
  private readonly attached: (() => NavGrid)[] = [];
  /** Infected-only grid at the infected body clearance (and with crowd-only walls). */
  admission?: NavGrid;
  /** The walk grid baked for wide bodies (brute, butcher) where the level asks for one. */
  wide?: NavGrid;
  constructor(
    /** Base walk grid (humans and the infected unless an admission grid exists). */
    public base: NavGrid,
    /** District routing over the infected grid. */
    public navigation: DistrictNavigation,
  ) {}
  /** The grid the infected steer, separate and collide on. */
  get infected(): NavGrid {
    return this.admission ?? this.base;
  }
  /** Applies one blocker change to every grid in `scope`. */
  setBlocker(id: number, wall: CoverWall, blocked: boolean, scope: BlockerScope = 'all'): void {
    if (scope === 'all') {
      this.base.setBlocker(id, wall, blocked);
      this.admission?.setBlocker(id, wall, blocked);
      this.wide?.setBlocker(id, wall, blocked);
    } else this.infected.setBlocker(id, wall, blocked);
    for (const district of this.navigation.districts) district.grid.setBlocker(id, wall, blocked);
    if (scope === 'all') for (const grid of this.attached) grid().setBlocker(id, wall, blocked);
  }
  /** Runs `apply` with every grid in an exact blocker batch (src/sim/nav/BlockerBatch.ts): the same edits in the same
   * order with the same revisions and recorded cells, re-evaluated from cached per-cell hit counts (checkpoint restores). */
  batchBlockers<T>(apply: () => T): T {
    const grids = [
      this.base,
      this.admission,
      this.wide,
      ...this.navigation.districts.map(d => d.grid),
      ...this.attached.map(grid => grid()),
    ];
    // Nested callbacks: every grid opens before `apply` and closes after it, also when it throws.
    return grids.reduceRight<() => T>((inner, grid) => (grid ? () => grid.batchBlockers(inner) : inner), apply)();
  }
  /** Re-announces the world's standing prop walls and interactable walls (after a grid rebuild). */
  applyWorldBlockers(world: SimWorld, scope: BlockerScope = 'all'): void {
    for (const [id, wall] of world.systems.props?.navWalls ?? []) this.setBlocker(id, wall, true, scope);
    for (const wall of world.systems.interactables?.walls ?? [])
      if (wall.entityId !== undefined) this.setBlocker(wall.entityId, wall, true, scope);
  }
  /** Adds a grid that follows every `'all'` blocker change until the returned detach is called. */
  attach(grid: () => NavGrid): () => void {
    this.attached.push(grid);
    return () => {
      const i = this.attached.indexOf(grid);
      if (i >= 0) this.attached.splice(i, 1);
    };
  }
}
