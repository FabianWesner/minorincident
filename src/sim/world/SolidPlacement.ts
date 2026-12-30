import { findClear } from '../../core/findClear';
/** Connected placement searches, swept body contacts and companion footprint audits for solid admission. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot, Transform } from './types';
import type { SolidRegistry } from './SolidRegistry';
import type { StaticSolids } from './StaticSolids';
import { boxContact, type Contact } from './SolidGeometry';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';
import { tolerance, skin, type Point } from './solidTypes';
import { lyingHuman } from './actorContact';
import { maxContactStepM } from '../body/motion';
interface PlacementControls {
  maxActor(): number;
  committing(): boolean;
  writer(e: EntitySnapshot): string | undefined;
  startClearance(): { x: number; z: number } | undefined;
  reserveStart(start: { x: number; z: number }): void;
  actor(e: EntitySnapshot): boolean;
  pairExempt(e: EntitySnapshot | undefined, other: EntitySnapshot): boolean;
  layers(a: Point, b: Point): boolean;
  actorRadius(e: EntitySnapshot): number;
}
export class SolidPlacement {
  bodyConflict = false;
  bodyConflictId = 0;
  constructor(
    private readonly world: SimWorld,
    private readonly registry: SolidRegistry,
    private readonly scenery: StaticSolids,
    private readonly contact: Contact,
    private readonly nearby: number[],
    private readonly controls: PlacementControls,
  ) {}
  /** Writes the courier's bounded body-overlap correction into `out` (relative); returns remaining budget or -1 when spent. */
  courierBodyStep(nx: number, nz: number, depth: number, budget: number, out: { x: number; z: number }): number {
    let ox = nx * (depth + skin),
      oz = nz * (depth + skin);
    const length = dHypot(ox, oz);
    if (length > budget) {
      if (budget <= 1e-6) return -1;
      const scale = budget / length;
      ox *= scale;
      oz *= scale;
    }
    out.x = ox;
    out.z = oz;
    return Math.max(0, budget - dHypot(ox, oz));
  }
  /** The courier's correction crosses the same 3D sweep as ordinary input (a clear endpoint can otherwise cut a riser or deck). */
  sweepCourier(p: Transform): boolean {
    const physics = this.world.physics,
      body = physics.playerBody,
      collider = physics.playerCollider,
      controller = physics.characterController;
    if (body && collider && controller) {
      physics.world!.propagateModifiedBodyPositionsToColliders();
      const from = body.translation(),
        displacement = { x: p.x - from.x, y: p.y - from.y, z: p.z - from.z };
      controller.computeColliderMovement(collider, displacement, undefined, collider.collisionGroups());
      controller.computedMovement(displacement);
      p.x = from.x + displacement.x;
      p.y = from.y + displacement.y;
      p.z = from.z + displacement.z;
    }
    return false;
  }
  /**
   * Whether body `e` can walk straight from `from` to `to` past the dynamic solids the route grids do not know: no static
   * or hull stops a `reach`-radius sweep (callers pass a fraction of the body for a body pressed against a wall), and its
   * full footprint never goes deeper into a solid large corpse or a downed human who cannot rise (`lyingHuman`; a body
   * touching one may walk along or away from it). Other living bodies are not counted (they make room).
   */
  clearLeg(e: EntitySnapshot, from: { x: number; z: number }, to: { x: number; z: number }, reach: number): boolean {
    const dx = to.x - from.x,
      dz = to.z - from.z,
      length = dHypot(dx, dz);
    if (length < 1e-6) return true;
    this.scenery.syncHulls();
    const start = { x: from.x, y: e.transform.y, z: from.z },
      direction = { x: dx / length, z: dz / length };
    if (this.scenery.sweepSolids(start, reach, e, direction, length) < length - 1e-3) return false;
    const radius = this.controls.actorRadius(e),
      near = this.world.spatial.query(
        { x: from.x + dx / 2, z: from.z + dz / 2, r: length / 2 + radius + this.controls.maxActor() },
        [],
        false,
      );
    for (const id of near) {
      const body = this.world.entities.get(id);
      if (
        !body ||
        body === e ||
        (body.health.current > 0 && !lyingHuman(body, this.world.tick)) ||
        !this.controls.actor(body) ||
        !this.controls.layers(start, body.transform)
      )
        continue;
      const need = radius + this.controls.actorRadius(body),
        bx = body.transform.x - from.x,
        bz = body.transform.z - from.z,
        along = Math.max(0, Math.min(length, bx * direction.x + bz * direction.z)),
        closest = dHypot(bx - direction.x * along, bz - direction.z * along);
      if (closest < Math.min(need, dHypot(bx, bz)) - 1e-6) return false;
    }
    return true;
  }
  companionContact(at: Point, radius: number, e: EntitySnapshot | undefined, other: EntitySnapshot, limit: number): boolean {
    const mine = !!e?.companion,
      dog = mine ? e! : other,
      p = mine ? at : other.transform,
      q = mine ? other.transform : at;
    const dx = q.x - p.x,
      dz = q.z - p.z,
      yaw = mine ? (at.yaw ?? dog.transform.yaw) : dog.transform.yaw,
      nx = dCos(yaw),
      nz = -dSin(yaw);
    const along = Math.max(-0.4, Math.min(0.4, dx * nx + dz * nz)),
      x = dx - nx * along,
      z = dz - nz * along;
    const reach = radius + this.controls.actorRadius(other),
      squared = x * x + z * z;
    if (squared >= (reach - limit) ** 2) return false;
    const distance = Math.sqrt(squared),
      sign = mine ? -1 : 1;
    this.contact.depth = reach - distance;
    this.contact.nx = distance ? (sign * x) / distance : -nz;
    this.contact.nz = distance ? (sign * z) / distance : nx;
    return true;
  }
  /** Shared static sweep for special movement and connected admission searches. */
  /** A charge may push a contacted body; an obstructed push stops the mover. */
  sweep(
    e: EntitySnapshot,
    direction: { x: number; z: number },
    distance: number,
    radius = this.controls.actorRadius(e),
    push: boolean | 'side' = false,
    bodies = true,
    contact?: (other: EntitySnapshot) => void,
  ): number {
    this.scenery.syncHulls();
    const p = e.transform;
    distance = this.scenery.sweepSolids(p, radius, e, direction, distance);
    if (e.companion) {
      const dx = dCos(p.yaw) * 0.4,
        dz = -dSin(p.yaw) * 0.4;
      distance = this.scenery.sweepSolids({ ...p, x: p.x + dx, z: p.z + dz }, radius, e, direction, distance);
      distance = this.scenery.sweepSolids({ ...p, x: p.x - dx, z: p.z - dz }, radius, e, direction, distance);
    }
    if (!bodies) return distance;
    const neighbors: number[] = [];
    this.world.spatial.query(
      { x: p.x, z: p.z, r: distance + (e.companion ? radius + 0.4 : radius) + this.controls.maxActor() + (contact ? tolerance : 0) },
      neighbors,
      false,
    );
    for (const id of neighbors) {
      const other = this.world.entities.get(id);
      if (
        !other ||
        other === e ||
        !this.controls.actor(other) ||
        this.controls.pairExempt(e, other) ||
        !this.controls.layers(p, other.transform)
      )
        continue;
      const t = other.transform,
        dx = t.x - p.x,
        dz = t.z - p.z;
      const along = dx * direction.x + dz * direction.z,
        lateral = dx * direction.z - dz * direction.x;
      const reach = this.controls.actorRadius(e) + this.controls.actorRadius(other),
        side2 = lateral * lateral;
      // Contact damage includes the registry's 2 cm tolerance, before a push can
      // move the contacted body. Each special owns its per-body hit set.
      const closest = Math.max(0, Math.min(distance, along));
      if (contact && (along - closest) ** 2 + side2 <= (reach + tolerance) ** 2) contact(other);
      if (side2 >= reach * reach || along < 0) continue;
      const entry = Math.max(0, along - Math.sqrt(reach * reach - side2));
      if (entry >= distance) continue;
      if (push) {
        const x = p.x + direction.x * distance,
          z = p.z + direction.z * distance;
        const ox = t.x - x,
          oz = t.z - z,
          length = dHypot(ox, oz);
        const to = {
          x: x + (length ? ox / length : direction.x) * (reach + skin),
          z: z + (length ? oz / length : direction.z) * (reach + skin),
          y: t.y,
        };
        if (push === 'side') {
          // A locked herd line sheds the body to its contacted side, rather
          // than carrying it ahead of the first zebra for the whole charge.
          const side = lateral < 0 ? -1 : 1,
            shift = side * (reach + skin) - lateral;
          to.x = t.x + direction.z * shift;
          to.z = t.z - direction.x * shift;
        }
        let capped = false;
        if (other.id === 1) {
          const mx = to.x - t.x,
            mz = to.z - t.z,
            ml = dHypot(mx, mz);
          if (ml > maxContactStepM) {
            to.x = t.x + (mx / ml) * maxContactStepM;
            to.z = t.z + (mz / ml) * maxContactStepM;
            capped = true;
          }
        }
        if (!this.registry.crossesBarrier(t, to) && this.registry.relocate(other, to, 'special.swept-contact', 0, false)) {
          if (capped) {
            // The mover may only advance as far as the courier's capped step leaves it clear.
            const dx2 = other.transform.x - p.x,
              dz2 = other.transform.z - p.z,
              along2 = dx2 * direction.x + dz2 * direction.z,
              lateral2 = dx2 * direction.z - dz2 * direction.x;
            if (along2 > 0 && lateral2 * lateral2 < reach * reach) {
              const entry2 = Math.max(0, along2 - Math.sqrt(reach * reach - lateral2 * lateral2));
              distance = Math.min(distance, Math.max(0, entry2 - skin));
            }
          }
          continue;
        }
      }
      distance = Math.max(0, entry - skin);
    }
    return distance;
  }
  /** Bounded nearest-first search. null means retain the request; never accept the blocked anchor. */
  find(
    at: Point,
    radius: number,
    ignoreId?: number,
    range = 4,
    navigation = true,
    playerClearance = 0,
    reachableFromPlayer = false,
  ): Point | null {
    const nav = this.world.systems.infected?.nav,
      e = ignoreId === undefined ? undefined : this.world.entities.get(ignoreId);
    let connected = false;
    const blockers: { entity: EntitySnapshot; reach2: number }[] = [];
    const direction = { x: 0, z: 0 };
    const player = playerClearance ? this.world.entities.get(1) : undefined;
    const fits = (p: Point) => {
      const courier = reachableFromPlayer ? this.world.entities.get(1) : undefined;
      if (courier && nav && !nav.visible(courier.transform, p, radius)) return false;
      if (
        playerClearance &&
        player &&
        ignoreId !== 1 &&
        this.controls.layers(p, player.transform) &&
        dHypot(p.x - player.transform.x, p.z - player.transform.z) < playerClearance
      )
        return false;
      if (navigation && nav && !nav.contains(p.x, p.z, radius)) return false;
      // Adjacent admission probes often hit the same body. As in commit(), a
      // previous contact is an exact rejection witness, never a free-space
      // proof. Clear probes still run the complete registry query. Transaction
      // and companion footprints retain their existing specialized checks.
      for (let i = blockers.length - 1; i >= 0; i--) {
        const { entity, reach2 } = blockers[i];
        if ((p.x - entity.transform.x) ** 2 + (p.z - entity.transform.z) ** 2 < reach2) {
          this.bodyConflict = true;
          this.bodyConflictId = entity.id;
          return false;
        }
      }
      if (!this.registry.clear(p, radius, ignoreId)) {
        const blocker = this.bodyConflict ? this.world.entities.get(this.bodyConflictId) : undefined;
        // All candidates in this synchronous search keep the anchor's height.
        // Cache a few exact contact circles, checking their fixed masks once.
        if (
          !this.controls.committing() &&
          blocker &&
          !e?.companion &&
          !blocker.companion &&
          this.controls.actor(blocker) &&
          !this.controls.pairExempt(e, blocker) &&
          this.controls.layers(at, blocker.transform)
        ) {
          if (blockers.length === 8) blockers.shift();
          blockers.push({ entity: blocker, reach2: (radius + this.controls.actorRadius(blocker) - skin) ** 2 });
        }
        return false;
      }
      if (!connected) return p === at || !this.registry.crossesBarrier(at, p);
      if (p === at) return true;
      const dx = p.x - at.x,
        dz = p.z - at.z,
        distance = dHypot(dx, dz);
      if (!distance) return true;
      direction.x = dx / distance;
      direction.z = dz / distance;
      return this.scenery.sweepSolids(at, radius, e, direction, distance) >= distance - 1e-6;
    };
    if (fits(at)) return { ...at };
    if (range <= 0) return null;
    // Congestion may displace a spawn within its walkable region, but cannot
    // teleport it through a wall. An anchor actually inside a solid still needs
    // nearest-outside admission (for example, an Alpha requested in a tank).
    connected = this.registry.clear(at, radius, ignoreId, false, 0);
    // Use the exact APC projection before quantized search rings, retaining near-contact ram/door distances.
    if (range > 0) {
      const projected = { ...at };
      for (let pass = 0; pass < 8; pass++) {
        const changed = this.scenery.projectStatics(projected, radius, e);
        if (!changed) break;
      }
      if (dHypot(projected.x - at.x, projected.z - at.z) <= range && fits(projected)) return projected;
    }
    const free = (q: { x: number; z: number }) => fits({ ...q, y: at.y });
    // A person wedged in a crowd gets out by a small step if there is one.
    const step =
      this.controls.committing() && e && !e.infected && ignoreId !== 1
        ? findClear(at, { from: 0.03, to: 0.21, step: 0.03, arc: 0.03 }, free)
        : null;
    const p = step ?? findClear(at, { from: 0.25, to: range, step: 0.25, arc: 0.4 }, free);
    return p ? { ...p, y: at.y } : null;
  }
  auditActor(e: EntitySnapshot): void {
    const p = e.transform,
      radius = this.controls.actorRadius(e);
    const probe = (at: Point) =>
      this.scenery.solids(at, radius, e, (b, id) => {
        const c = boxContact(b, at.x, at.z, radius, this.contact);
        if (c.inside || c.depth > tolerance + 1e-6) this.record(e, id, c.depth, c.inside);
      });
    probe(p);
    if (e.companion) {
      const dx = dCos(p.yaw) * 0.4,
        dz = -dSin(p.yaw) * 0.4;
      probe({ ...p, x: p.x + dx, z: p.z + dz });
      probe({ ...p, x: p.x - dx, z: p.z - dz });
    }
    this.world.spatial.query({ x: p.x, z: p.z, r: (e.companion ? radius + 0.4 : radius) + this.controls.maxActor() }, this.nearby, false);
    for (const id of this.nearby) {
      const other = this.world.entities.get(id);
      if (
        id === e.id ||
        !other ||
        !this.controls.actor(other) ||
        this.controls.pairExempt(e, other) ||
        !this.controls.layers(p, other.transform)
      )
        continue;
      if (e.companion || other.companion) {
        if (this.companionContact(p, radius, e, other, tolerance + 1e-6)) this.record(e, id, this.contact.depth, false);
      } else {
        const depth = radius + this.controls.actorRadius(other) - dHypot(p.x - other.transform.x, p.z - other.transform.z);
        if (depth > tolerance + 1e-6) this.record(e, id, depth, false);
      }
    }
  }
  /** Starts and restored checkpoints reserve 80 cm around the courier, preserving NPC identities. */
  reservePlayerStart(): void {
    const player = this.world.entities.get(1);
    if (!player || player.passengerOf !== undefined || player.hidden) return;
    this.controls.reserveStart({ x: player.transform.x, z: player.transform.z });
    for (const e of this.world.entities.iterate()) {
      if (e.id === 1 || !this.controls.actor(e) || !this.controls.layers(e.transform, player.transform)) continue;
      if (dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 0.8)
        this.registry.admit(e, 'checkpoint.spawn-clearance');
    }
  }
  spawnClearance(e: EntitySnapshot, writer: string): number {
    if (e.id === 1 || !writer.includes('spawn')) return 0;
    if (writer === 'checkpoint.spawn-clearance') return 0.8;
    const p = this.world.entities.get(1),
      start = this.controls.startClearance();
    return start && p && !p.hidden && dHypot(p.transform.x - start.x, p.transform.z - start.z) < 0.5 ? 0.8 : 0;
  }
  releasePending(e: EntitySnapshot): void {
    const pending = e.pendingAdmission;
    if (!pending) return;
    e.hidden = pending.hidden;
    if (e.id === 1 && pending.colliderEnabled !== undefined) this.world.physics.playerCollider?.setEnabled(pending.colliderEnabled);
    if (e.survivor && e.health.current > 0 && pending.graceTicks) e.survivor.invulnerableUntil = this.world.tick + pending.graceTicks;
    delete e.pendingAdmission;
  }
  private record(e: EntitySnapshot, other: number | string, depth: number, inside: boolean): void {
    this.registry.failures++;
    if (this.registry.offenders.length === 64) this.registry.offenders.shift();
    this.registry.offenders.push({
      tick: this.world.tick,
      actor: e.id,
      other,
      depth,
      inside,
      writer: this.controls.writer(e) ?? 'tick/contact-commit',
    });
  }
}
