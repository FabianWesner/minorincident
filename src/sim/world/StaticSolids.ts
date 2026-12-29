import { worldAssets } from '../../content/assets/worldDefinitions';
/** Static wall/barrier queries and moving or parked hull registration, indexing and projection. */
import type { ClearanceVolumes } from './ClearanceVolumes';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot, Transform } from './types';
import { SpatialHash } from '../spatial/SpatialHash';
import { staticCollision } from '../../content/assets/staticCollision';
import { vehicleDef } from '../../data/vehicles';
import { boxContact, type SolidBox, type Contact } from './SolidGeometry';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';
import { tolerance, skin, type Point } from './solidTypes';
/**
 * The ray height for a horizontal sweep against `box`: the body centre clamped into the box's own height range. `solids`
 * only visits boxes that overlap the body's contact band, so the clamped ray always meets the box's vertical extent; a ray
 * at the bare centre height passed under a backrest and over a bench seat that the contact test counts.
 */
export function bandHeight(box: { y: number; halfY: number }, y: number): number {
  return Math.min(box.y + box.halfY, Math.max(box.y - box.halfY, y));
}
interface Hull {
  entity: EntitySnapshot;
  boxes: SolidBox[];
  pose: Transform;
  dirty: boolean;
  quiet: number;
  quietTick: number;
  nav?: SolidBox;
  navYaw?: number;
  navGrid?: import('../nav/NavGrid').NavGrid;
}
export class StaticSolids {
  private readonly hullCandidates: EntitySnapshot[] = [];
  private readonly hullNeighbors: number[] = [];
  readonly barriers = new Map<string, SolidBox>();
  barrierRevision = 0;
  private readonly blockerOwners = new Map<string, number>();
  readonly hulls = new Map<number, Hull>();
  private hullRevision = -1;
  private readonly hullIndex = new SpatialHash();
  maxHull = 0;
  readonly changedActors = new Set<number>();
  readonly changedHulls = new Set<number>();
  private changedTick = -1;
  constructor(
    private readonly world: SimWorld,
    private readonly contact: Contact,
    private readonly nearby: number[],
    private readonly maxActor: () => number,
    private readonly clearance: ClearanceVolumes,
  ) {}
  reset(): void {
    this.barriers.clear();
    this.barrierRevision = 0;
    this.hullNeighbors.length = 0;
    this.changedActors.clear();
    this.changedHulls.clear();
    this.changedTick = -1;
    this.blockerOwners.clear();
    this.hulls.clear();
    this.hullRevision = -1;
    this.hullCandidates.length = 0;
    this.hullIndex.reset();
    this.maxHull = 0;
  }
  /** Low vaultable barriers are physical for everyone while AI retains its authored approach routes. */
  setBarrier(id: string, wall: SolidBox | null): void {
    if (wall) {
      // Reserve the contact tolerance outside the drawn face, so grounded feet never enter the wire.
      this.barriers.set(id, { ...wall, halfX: wall.halfX + tolerance + skin, halfZ: wall.halfZ + tolerance + skin });
    } else if (!this.barriers.delete(id)) return;
    this.barrierRevision++;
  }

  /** Does the straight centre path from `a` to `b` cross the drawn core of a sim barrier (a closed gate)?
   * End-point clearance alone let a shove, a projection or a nearest-free-spot search put a body on the far side of a 0.5 m gate. */
  crossesBarrier(a: Point, b: Point): boolean {
    if (!this.barriers.size) return false;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    if (!dx && !dz) return false;
    for (const box of this.barriers.values()) {
      if (!(box.y + box.halfY > a.y - 0.6 && box.y - box.halfY < a.y + 0.65)) continue;
      const hx = box.halfX - tolerance - skin,
        hz = box.halfZ - tolerance - skin;
      const c = dCos(box.yaw ?? 0),
        s = dSin(box.yaw ?? 0),
        ox = a.x - box.x,
        oz = a.z - box.z;
      const lx = ox * c - oz * s,
        lz = ox * s + oz * c,
        vx = dx * c - dz * s,
        vz = dx * s + dz * c;
      // A body already inside the wall (a gate shut on it) may leave either way.
      if (Math.abs(lx) < hx && Math.abs(lz) < hz) continue;
      let t0 = 0,
        t1 = 1;
      for (const [o, v, h] of [
        [lx, vx, hx],
        [lz, vz, hz],
      ] as const) {
        if (Math.abs(v) < 1e-9) {
          if (Math.abs(o) > h) {
            t0 = 2;
            break;
          }
          continue;
        }
        let near = (-h - o) / v,
          far = (h - o) / v;
        if (near > far) [near, far] = [far, near];
        t0 = Math.max(t0, near);
        t1 = Math.min(t1, far);
        if (t0 > t1) break;
      }
      if (t0 <= t1) return true;
    }
    return false;
  }

  /** Vehicles, ambient traffic and setpieces all register by stable entity ID, including on restore. */
  register(e: EntitySnapshot): void {
    const previous = this.hulls.get(e.id);
    if (e.hidden || previous?.entity === e) return;
    if (previous) this.parkedHull(previous, false);
    let boxes: SolidBox[];
    if (e.vehicle) {
      const def = vehicleDef(e.archetype);
      boxes = [{ x: 0, z: 0, y: 0, halfX: def.length / 2, halfZ: def.width / 2, halfY: 0.3 }];
    } else {
      const shape = staticCollision[e.archetype];
      if (!shape || !(e.traffic || (e.kind === 'setpiece' && e.archetype.startsWith('veh.')))) return;
      boxes = shape.boxes.map(b => ({
        x: (b.min[0] + b.max[0]) / 2,
        y: (b.min[1] + b.max[1]) / 2 - (e.traffic ? 0.5 : 0.7),
        z: (b.min[2] + b.max[2]) / 2,
        halfX: (b.max[0] - b.min[0]) / 2,
        halfY: (b.max[1] - b.min[1]) / 2,
        halfZ: (b.max[2] - b.min[2]) / 2,
      }));
    }
    for (const b of boxes) this.maxHull = Math.max(this.maxHull, dHypot(Math.abs(b.x) + b.halfX, Math.abs(b.z) + b.halfZ));
    this.hulls.set(e.id, { entity: e, boxes, pose: { ...e.transform }, dirty: true, quiet: 0, quietTick: this.world.tick });
    this.hullIndex.set(e.id, e.transform.x, e.transform.z);
  }
  syncHulls(): boolean {
    let changed = false;
    if (this.changedTick !== this.world.tick) {
      this.changedActors.clear();
      this.changedHulls.clear();
      this.changedTick = this.world.tick;
    }
    if (this.hullRevision !== this.world.entities.revision) {
      this.hullRevision = this.world.entities.revision;
      this.hullCandidates.length = 0;
      for (const e of this.world.entities.iterate()) if (e.vehicle || e.traffic || e.kind === 'setpiece') this.hullCandidates.push(e);
    }
    // Retain hidden candidates: a hull may reappear without a membership change.
    // Swept specials can query repeatedly in one tick without rescanning every actor.
    for (const e of this.hullCandidates) this.register(e);
    for (const [id, h] of this.hulls) {
      const e = this.world.entities.get(id),
        p = h.entity.transform;
      if (e !== h.entity || e.hidden) {
        this.parkedHull(h, false);
        this.hulls.delete(id);
        this.hullIndex.delete(id);
        changed = true;
        continue;
      }
      const stable = dHypot(h.pose.x - p.x, h.pose.z - p.z) < 0.01;
      if (!stable) h.quiet = 0;
      else if (h.quietTick !== this.world.tick) h.quiet++;
      h.quietTick = this.world.tick;
      // Parked hulls participate in ordinary grid routes. Moving convoy/traffic still use their existing yielding/sweeps.
      if (e.vehicle || e.traffic || worldAssets[e.archetype]?.world.parkedHull)
        this.parkedHull(h, h.quiet >= 15 && (e.vehicle?.speed ?? e.traffic?.speed ?? 0) < 0.2);
      if (h.dirty || h.pose.x !== p.x || h.pose.z !== p.z || h.pose.y !== p.y || h.pose.yaw !== p.yaw) {
        this.hullIndex.set(id, p.x, p.z);
        Object.assign(h.pose, p);
        h.dirty = false;
        changed = true;
        this.changedHulls.add(id);
        this.world.spatial.query({ x: p.x, z: p.z, r: this.maxHull + this.maxActor() }, this.nearby, false);
        for (const actorId of this.nearby) this.changedActors.add(actorId);
      }
    }
    return changed;
  }
  private parkedHull(h: Hull, blocked: boolean): void {
    const e = h.entity,
      id = -e.id,
      p = e.transform,
      nav = this.world.systems.infected?.nav;
    if (!nav || (!blocked && !h.nav)) return;
    if (blocked && h.nav && h.navGrid === nav && dHypot(h.nav.x - p.x, h.nav.z - p.z) < 0.25 && Math.abs((h.navYaw ?? 0) - p.yaw) < 0.1)
      return;
    let wall = h.nav;
    if (blocked) {
      const c = dCos(p.yaw),
        s = dSin(p.yaw);
      let x0 = Infinity,
        x1 = -Infinity,
        z0 = Infinity,
        z1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      for (const b of h.boxes) {
        const x = p.x + c * b.x + s * b.z,
          z = p.z - s * b.x + c * b.z;
        const hx = Math.abs(c) * b.halfX + Math.abs(s) * b.halfZ,
          hz = Math.abs(s) * b.halfX + Math.abs(c) * b.halfZ;
        x0 = Math.min(x0, x - hx);
        x1 = Math.max(x1, x + hx);
        z0 = Math.min(z0, z - hz);
        z1 = Math.max(z1, z + hz);
        y0 = Math.min(y0, p.y + b.y - b.halfY);
        y1 = Math.max(y1, p.y + b.y + b.halfY);
      }
      wall = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, y: (y0 + y1) / 2, halfX: (x1 - x0) / 2, halfZ: (z1 - z0) / 2, halfY: (y1 - y0) / 2 };
      h.nav = wall;
      h.navYaw = p.yaw;
      h.navGrid = nav;
      this.aliasBlocker(id, e.id);
    } else {
      delete h.nav;
      delete h.navYaw;
      delete h.navGrid;
    }
    this.world.events.emit({ type: 'world.blocker.changed', tick: this.world.tick, id, blocked, wall: wall! });
  }
  /** A parked nav blocker and its registered hull are one solid for explicit passenger relationships. */
  aliasBlocker(blockerId: number, hullId: number): void {
    this.blockerOwners.set(`blocker:${blockerId}`, hullId);
  }
  /** `sweep`: a body of `sweep.radius` swept from `at` to `sweep.to` (`radius` covers the whole sweep); the route walls
   * are then read from the buckets along the segment only (perf: same boxes a sweep can touch, NavGrid.visitSolids). */
  solids(
    at: Point,
    radius: number,
    e: EntitySnapshot | undefined,
    visit: (box: SolidBox, id: number | string) => void,
    sweep?: { to: { x: number; z: number }; radius: number },
  ): void {
    // The corgi's centre is 0.3 m above support, unlike a standing human's 0.7 m.
    // Its feet must clear the supporting floor rather than collide with it.
    const bottom = at.y - (e?.companion ? 0.25 : 0.6),
      top = at.y + (e?.companion ? 0.3 : 0.65);
    for (const [id, box] of this.barriers)
      if (
        box.y + box.halfY > bottom &&
        box.y - box.halfY < top &&
        Math.abs(at.x - box.x) <= box.halfX + radius &&
        Math.abs(at.z - box.z) <= box.halfZ + radius
      )
        visit(box, id);
    const owner = e?.passengerOf ?? e?.attachedTo;
    const activity = e?.civilian?.schedule?.[e.civilian.scheduleStep ?? 0];
    const seatOwner = activity?.seatProp ? this.world.systems.props?.items.find(p => p.id === activity.seatProp)?.entityId : undefined;
    const nav = e?.infected ? this.world.systems.infected?.infectedNav : this.world.systems.infected?.nav;
    // A scripted door walk crosses the open aperture on its bounded authored lane.
    const lane = e?.doorLane,
      along = lane ? (at.x - lane.x) * lane.ox + (at.z - lane.z) * lane.oz : 0;
    if (
      !lane ||
      along <= (lane.start ?? 0) ||
      along > lane.end ||
      Math.abs((at.x - lane.x) * -lane.oz + (at.z - lane.z) * lane.ox) >= lane.half
    )
      nav?.visitSolids(
        at.x,
        at.z,
        sweep?.radius ?? radius,
        (box, id) => {
          // Height rejects most nearby roofs/supports before any ownership lookup.
          if (!(box.y + box.halfY > bottom && box.y - box.halfY < top)) return;
          // A lying human's route blocker: his body circle is the contact (SolidRegistry), the box only closes routes.
          if ((box as { routeOnly?: boolean }).routeOnly) return;
          // Followers displaced onto a walkable side walkway must cross the crowd lane edge back to the column.
          if (
            (box as { navOnly?: boolean }).navOnly &&
            (e?.id === 1 ||
              e?.companion ||
              e?.escort?.state === 'follow' ||
              e?.civilian?.survivor?.mode === 'follow' ||
              e?.civilian?.ally?.follow?.targetId === 1)
          )
            return;
          // Navigation uses an AABB for the route bake; exact contact uses its canonical OBB below.
          const hullOwner = this.blockerOwners.get(id);
          if (hullOwner !== undefined && this.hulls.has(hullOwner)) return;
          if (
            at === e?.transform &&
            ((owner !== undefined && this.blockerOwners.get(id) === owner) || (seatOwner !== undefined && id === `blocker:${seatOwner}`))
          )
            return;
          visit(box.navFootprint ? { ...box, ...box.navFootprint } : box, id);
        },
        sweep?.to,
      );
    if (!this.hulls.size) return;
    const passenger = owner ?? (e ? this.clearance.support(e) : undefined);
    this.hullIndex.query({ x: at.x, z: at.z, r: this.maxHull + radius }, this.hullNeighbors, false);
    const worldBox: SolidBox = { x: 0, y: 0, z: 0, halfX: 0, halfZ: 0, halfY: 0 };
    for (const id of this.hullNeighbors) {
      const h = this.hulls.get(id);
      if (!h || h.entity.hidden || (e && at === e.transform && passenger === id)) continue;
      const p = h.entity.transform,
        c = dCos(p.yaw),
        s = dSin(p.yaw);
      for (const b of h.boxes) {
        Object.assign(worldBox, b, { x: p.x + c * b.x + s * b.z, z: p.z - s * b.x + c * b.z, y: p.y + b.y, yaw: p.yaw });
        if (worldBox.y + b.halfY > bottom && worldBox.y - b.halfY < (e?.companion ? top : at.y + 0.6)) visit(worldBox, id);
      }
    }
  }
  clearStatics(at: Point, radius: number, e: EntitySnapshot | undefined, limit: number): boolean {
    let clear = true;
    const probe = (p: Point) =>
      this.solids(p, radius, e, b => {
        const c = boxContact(b, p.x, p.z, radius, this.contact);
        if (c.inside || c.depth > limit) clear = false;
      });
    probe(at);
    if (e?.companion) {
      const yaw = at.yaw ?? e.transform.yaw,
        dx = dCos(yaw) * 0.4,
        dz = -dSin(yaw) * 0.4;
      probe({ ...at, x: at.x + dx, z: at.z + dz });
      probe({ ...at, x: at.x - dx, z: at.z - dz });
    }
    return clear;
  }
  /** Exact static contacts at a pose, for diagnostics and collision audits. */
  staticContacts(at: Point, radius: number, ignoreId?: number): { id: number | string; depth: number; inside: boolean }[] {
    const contacts: { id: number | string; depth: number; inside: boolean }[] = [];
    const e = ignoreId === undefined ? undefined : this.world.entities.get(ignoreId);
    this.solids(at, radius, e, (box, id) => {
      const c = boxContact(box, at.x, at.z, radius, this.contact);
      if (c.inside || c.depth > 0) contacts.push({ id, depth: c.depth, inside: c.inside });
    });
    return contacts;
  }
  /** Project every footprint probe, including the corgi's head/rear, along the contacted face. */
  projectStatics(at: Point, radius: number, e: EntitySnapshot | undefined): boolean {
    let moved = false;
    const project = (dx: number, dz: number) =>
      this.solids(dx || dz ? { ...at, x: at.x + dx, z: at.z + dz } : at, radius, e, b => {
        const c = boxContact(b, at.x + dx, at.z + dz, radius, this.contact);
        if (c.depth > skin) {
          at.x += c.nx * c.depth;
          at.z += c.nz * c.depth;
          moved = true;
        }
      });
    project(0, 0);
    if (e?.companion) {
      const yaw = at.yaw ?? e.transform.yaw,
        dx = dCos(yaw) * 0.4,
        dz = -dSin(yaw) * 0.4;
      project(dx, dz);
      project(-dx, -dz);
    }
    return moved;
  }
  /**
   * How far a `radius` body at `p` can move along `direction` before it touches a static solid. Every box the contact band
   * admits (`solids`) stops the sweep, also one that fills only part of the body's height (a bench seat below the centre, a
   * backrest above it), so a swept move never ends where `clearStatics` reports an overlap.
   */
  sweepSolids(p: Point, radius: number, e: EntitySnapshot | undefined, direction: { x: number; z: number }, distance: number): number {
    const q = this.world.systems.combat!.query,
      sweep = { to: { x: p.x + direction.x * distance, z: p.z + direction.z * distance }, radius };
    this.solids(
      p,
      radius + distance,
      e,
      box => {
        const contact = boxContact(box, p.x, p.z, radius, this.contact);
        // Moving away from (or along) a convex box never brings the circle deeper into it, however deep it already is: the
        // distance to a convex box is convex along a line, and a centre inside the box only loses depth along its exit
        // normal. A body pressed into a bench or a scripted pose inside a blocker can therefore always step out; the
        // expanded-box ray would start inside the padded box and report a zero-length hit in every direction.
        if (contact.nx * direction.x + contact.nz * direction.z >= 0) return;
        const c = dCos(box.yaw ?? 0),
          s = dSin(box.yaw ?? 0);
        const dx = p.x - box.x,
          dz = p.z - box.z;
        distance = Math.min(
          distance,
          q.wallDistance(
            { x: 0, z: 0, y: box.y, halfX: box.halfX, halfZ: box.halfZ, halfY: box.halfY },
            { x: dx * c - dz * s, z: dx * s + dz * c, y: bandHeight(box, p.y) },
            { x: direction.x * c - direction.z * s, z: direction.x * s + direction.z * c },
            distance,
            radius,
          ),
        );
      },
      sweep,
    );
    return distance;
  }
}
