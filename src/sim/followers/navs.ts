import type { NavGrid } from '../nav/NavGrid';
import type { SimWorld } from '../root/SimWorld';
import { actorRadius, solidLargeCorpse } from '../world/SolidRegistry';

/**
 * The follower route grids a level plan can name (`FollowNav`): the courier grid with every solid large corpse closed
 * (a dead Alpha can close a whole alley; the column routes round it before it packs against the body), flowing to the
 * courier, and the survivor-body (0.4 m) variant of the infected grid for separated followers on long routes.
 */
export class FollowerNavs {
  private corpseRoutes?: { source: NavGrid; revision: number; bodies: string; nav: NavGrid };
  private corpseTick = -1;
  private corpseNav?: NavGrid;
  private bodyCache: { revision: number; tick: number; source: NavGrid; grid: NavGrid } | null = null;
  constructor(private readonly world: SimWorld) {}
  /** The infected grid with solid large corpses closed and its flow field on the courier (rebuilt once per tick at most). */
  corpses(): NavGrid {
    const w = this.world,
      source = w.systems.infected!.nav;
    if (this.corpseTick === w.tick && this.corpseNav) return this.corpseNav;
    this.corpseTick = w.tick;
    const bodies = [...w.entities.iterate()].filter(body => !body.hidden && solidLargeCorpse(body));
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
   * changed; a separated follower's long route tolerates that lag. */
  body(): NavGrid {
    const source = this.world.systems.infected!.nav,
      cached = this.bodyCache,
      tick = this.world.tick;
    if (cached && cached.source === source && (cached.revision === source.revision || (tick - cached.tick < 60 && tick >= cached.tick)))
      return cached.grid;
    this.bodyCache = { revision: source.revision, tick, source, grid: source.withClearance(0.4) };
    return this.bodyCache.grid;
  }
}
