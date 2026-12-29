import { segmentIntersectsWall } from '../nav/wallSegments';
import type { NavGrid } from '../nav/NavGrid';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { actorRadius, solidLargeCorpse } from '../world/SolidRegistry';

/**
 * The follower route grids a level plan can name (`FollowNav`): the courier grid with every solid large corpse closed
 * (a dead Alpha can close a whole alley; the column routes round it before it packs against the body), flowing to the
 * courier, and the survivor-body (0.4 m) variant of the infected grid for separated followers on long routes.
 */
export class FollowerNavs {
  private readonly returnRoutes = new Map<number, { source: NavGrid; revision: number; grid: NavGrid }>();
  private corpseRoutes?: { source: NavGrid; revision: number; bodies: string; nav: NavGrid };
  private corpseTick = -1;
  private corpseNav?: NavGrid;
  private bodyCache: { revision: number; tick: number; source: NavGrid; grid: NavGrid } | null = null;
  constructor(private readonly world: SimWorld) {}
  /** Followers may return across artificial crowd edges, using the courier floor when a nav-only edge separates them from their leader. */
  returning(e: EntitySnapshot): NavGrid {
    const base = this.world.systems.infected!.nav;
    if (!e.companion && e.escort?.state !== 'follow' && e.civilian?.survivor?.mode !== 'follow' && e.civilian?.ally?.follow?.targetId !== 1)
      return base;
    const radius = actorRadius(e),
      leader = this.world.entities.get(1)?.transform;
    if (
      !leader ||
      !this.navOnlyWalls(base).some(wall =>
        segmentIntersectsWall(wall, e.transform, leader, leader.x - e.transform.x, leader.z - e.transform.z, radius),
      )
    )
      return base;
    let cached = this.returnRoutes.get(radius);
    if (!cached || cached.source !== base || cached.revision !== base.revision) {
      cached = { source: base, revision: base.revision, grid: base.forPlayer(radius) };
      this.returnRoutes.set(radius, cached);
    }
    return cached.grid.contains(e.transform.x, e.transform.z) ? cached.grid : base;
  }
  /** perf: the grid's crowd-only (navOnly) walls in wall order, re-read whenever the grid re-bakes or its wall list changes. */
  private navOnly?: { source: NavGrid; revision: number; length: number; walls: NavGrid['walls'][number][] };
  private navOnlyWalls(source: NavGrid): NavGrid['walls'][number][] {
    const cached = this.navOnly;
    if (cached && cached.source === source && cached.revision === source.revision && cached.length === source.walls.length)
      return cached.walls;
    const walls = source.walls.filter(wall => wall.navOnly);
    this.navOnly = { source, revision: source.revision, length: source.walls.length, walls };
    return walls;
  }
  /** The infected grid with solid large corpses closed and its flow field on the courier (rebuilt once per tick at most). */
  corpses(): NavGrid {
    const w = this.world,
      source = w.systems.infected!.nav;
    if (this.corpseTick === w.tick && this.corpseNav) return this.corpseNav;
    this.corpseTick = w.tick;
    const bodies = [...w.entities.iterate()].filter(body => !body.hidden && solidLargeCorpse(body, this.world));
    if (!bodies.length) return (this.corpseNav = source);
    const key = bodies.map(body => `${body.id}:${body.transform.x}:${body.transform.z}:${actorRadius(body)}`).join('|');
    if (
      !this.corpseRoutes ||
      this.corpseRoutes.source !== source ||
      this.corpseRoutes.revision !== source.revision ||
      this.corpseRoutes.bodies !== key
    ) {
      const nav = source.withClearance(source.clearance);
      for (const body of bodies) {
        const radius = actorRadius(body);
        nav.setBlocker(
          body.id,
          { x: body.transform.x, z: body.transform.z, y: body.transform.y, halfX: radius, halfZ: radius, halfY: radius, navBlocker: true },
          true,
        );
      }
      this.corpseRoutes = { source, revision: source.revision, bodies: key, nav };
    }
    const nav = this.corpseRoutes.nav,
      p = w.entities.get(1)!.transform;
    nav.flow(p.x, p.z, 1500);
    return (this.corpseNav = nav);
  }
  /** Survivor-body (0.4 m) variant of the infected grid, rebuilt from the live grid at most once a second after it
   * changed; a separated follower's long route tolerates that lag. A light loose prop thrown or knocked into a passage
   * stays open on it (the follower shoves it when it stalls there, `unjam`), as on the courier's walker grid: a 0.3 m
   * debris crate in the L8 primate door shut 37 survivors out of the yard for the rest of the level (g-l8-campaign). */
  body(): NavGrid {
    const source = this.world.systems.infected!.nav,
      cached = this.bodyCache,
      tick = this.world.tick;
    if (cached && cached.source === source && (cached.revision === source.revision || (tick - cached.tick < 60 && tick >= cached.tick)))
      return cached.grid;
    const grid = source.withClearance(0.4),
      props = this.world.systems.props;
    for (const item of props?.items ?? []) {
      const wall = props!.navWalls.get(item.entityId);
      if (wall && props!.looseDisplaced(item)) grid.setBlocker(item.entityId, wall, false);
    }
    this.bodyCache = { revision: source.revision, tick, source, grid };
    return this.bodyCache.grid;
  }
}
