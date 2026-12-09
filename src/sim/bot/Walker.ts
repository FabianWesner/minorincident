import type { SimWorld } from '../root/SimWorld';
import { actorRadius, solidLargeCorpse } from '../world/SolidRegistry';
import { NavGrid } from '../nav/NavGrid';
import { dHypot, dCos, dSin } from '../../core/deterministicMath';
import { steerRoute } from '../steering/steer';
import { dist } from '../../core/maths';
export class Walker {
  constructor(private readonly elevatedOrigin?: () => { x: number; z: number } | undefined) {}
  private route = { path: [] as number[], goal: -1, pathIndex: 0 };
  private key = '';
  private readonly wp = { x: 0, z: 0 };
  private bodyGrid: { source: NavGrid; revision: number; signature: string; grid: NavGrid } | null = null;
  reset(): void {
    this.route = { path: [], goal: -1, pathIndex: 0 };
  }
  /** Pick an actual connected grid destination, rather than a point across a fence. */
  detour(world: SimWorld, goal: { x: number; z: number }, away?: { x: number; z: number }): { x: number; z: number } | null {
    const p = world.entities.get(1)!.transform,
      nav = world.systems.infected!.nav;
    const from = nav.nearestCell(p.x, p.z, 0.45),
      path: number[] = [];
    let best: { x: number; z: number } | null = null,
      score = -Infinity;
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4,
        target = { x: p.x + dCos(angle) * 6, z: p.z + dSin(angle) * 6 };
      nav.reachPath(from, target, path);
      const cell = path[path.length - 1];
      if (cell === undefined || path.length > 40) continue;
      const at = { x: nav.x(cell), z: nav.z(cell) };
      if (dist(p, at) < 3) continue;
      const value = dist(p, goal) - dist(at, goal) + (away ? 2 * (dist(at, away) - dist(p, away)) : 0);
      if (value > score) {
        best = at;
        score = value;
      }
    }
    this.reset();
    return best;
  }
  /** Route toward the target; stop within `stop` metres or when no route is available. */
  step(
    world: SimWorld,
    target: { x: number; z: number },
    stop: number,
    key: string,
    avoidCorpses = false,
    elevatedCorpses = true,
  ): { x: number; z: number } | null {
    const p = world.entities.get(1)!.transform;
    if (dist(p, target) <= stop) return null;
    if (key !== this.key) {
      this.key = key;
      this.reset();
    }
    // Player navigation is streamed around the courier. Story waypoints can be
    // several hundred metres away and therefore have no cell yet. Walk toward
    // a short, straight intermediate point until the next chunk streams in.
    let nav = world.systems.infected!.nav;
    if (avoidCorpses) {
      const source = nav,
        bodies = [...world.entities.iterate()].filter(
          e => solidLargeCorpse(e, world) && !e.hidden && Math.abs(e.transform.y - p.y) < 1.2 && dist(p, e.transform) < 35,
        );
      const origin = this.elevatedOrigin?.();
      const elevated = p.y > 2 && elevatedCorpses && !!origin;
      const signature = `${elevated}:` + bodies.map(e => `${e.id}:${e.transform.x.toFixed(2)}:${e.transform.z.toFixed(2)}`).join('|');
      if (
        !this.bodyGrid ||
        this.bodyGrid.source !== source ||
        this.bodyGrid.revision !== source.revision ||
        this.bodyGrid.signature !== signature
      ) {
        // Private planning data only. Production nav, bodies and collision are untouched.
        // A ground-plane shortcut can run into the platform rail instead of
        // going around a corpse. Plan on the supported deck until its stair.
        const grid = elevated
          ? new NavGrid(
              { width: 30, depth: 28 },
              [],
              0.35,
              { x: origin!.x - 10, z: origin!.z - 10 },
              (x, z) =>
                [
                  [0, 0],
                  [-0.35, 0],
                  [0.35, 0],
                  [0, -0.35],
                  [0, 0.35],
                ].every(([dx, dz]) => world.systems.districts!.supportBelow(x + dx, z + dz, 3.1) >= 2.2),
              0.2,
            )
          : source.forPlayer(0.35).withClearance(0.35);
        // A loose prop that was thrown or knocked into a passage slides ahead of the courier, so it does not close the way.
        for (const item of world.systems.props?.items ?? []) {
          const wall = world.systems.props!.navWalls.get(item.entityId);
          const moved = dHypot(item.pose.p[0] - item.home.p[0], item.pose.p[2] - item.home.p[2]) > 1;
          if (wall && moved && !item.fixed && !item.braced && item.metadata.class !== 'heavy') grid.setBlocker(item.entityId, wall, false);
        }
        // A square around a round corpse falsely sealed the narrow return
        // beside the platform. Short inscribed strips follow its real disc.
        for (const body of bodies) {
          const r = actorRadius(body),
            halfZ = r / 16;
          for (let i = 0; i < 16; i++) {
            const z = -r + ((i + 0.5) * r) / 8,
              edge = Math.abs(z) + halfZ,
              halfX = Math.sqrt(Math.max(0, r * r - edge * edge));
            if (halfX > 0.01)
              grid.setBlocker(
                -1000000 - body.id * 32 - i,
                { x: body.transform.x, y: 0.7, z: body.transform.z + z, halfX, halfY: 1, halfZ },
                true,
              );
          }
        }
        this.bodyGrid = { source, revision: source.revision, signature, grid };
        this.reset();
      }
      nav = this.bodyGrid.grid;
    }
    const clearance = avoidCorpses ? 0.35 : 0.45;
    if (nav.nearestCell(target.x, target.z, clearance) < 0) {
      const d = dist(p, target),
        leg = Math.min(55, d - stop);
      if (leg > 0) target = { x: p.x + ((target.x - p.x) / d) * leg, z: p.z + ((target.z - p.z) / d) * leg };
    }
    // Use the player flood's separate workspace: crowd A* cannot starve a re-plan.
    const ok = steerRoute(nav, p, target, this.route, clearance, this.wp, Infinity, true);
    // A failed search is not permission to walk straight through its obstacle.
    if (!ok) return null;
    const dx = this.wp.x - p.x,
      dz = this.wp.z - p.z,
      d = dHypot(dx, dz) || 1;
    // Held movement lasts 250 ms for the newbie: brake before a short grid waypoint.
    const speed = Math.min(1, d / 1.2);
    return { x: (dx / d) * speed, z: (dz / d) * speed };
  }
}
