import { ClearanceVolumes } from './ClearanceVolumes';
import { SolidPlacement } from './SolidPlacement';
import { StaticSolids } from './StaticSolids';
import { tolerance, skin, type Point, type BodyProof, type CollisionOffender } from './solidTypes';
import { infectedTraits } from '../../data/infected';
import { goldenAngle, onBeat } from '../../core/agent';
import { keyed } from './AgentKeys';
import { groundAgent } from './grounding';
import { resetResponse } from '../../core/MotionResponse';
import { survivor } from '../../data/survivor';
import { SpatialHash, type ContactCells } from '../spatial/SpatialHash';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot, Transform } from './types';
import { type SolidBox, type Contact } from './SolidGeometry';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';
/** Maximum static repair distance per tick for the pursuit body. */
const pursuitRepairStep = 0.3;
/** One physical footprint. Reach, crowd spacing and animation envelopes are owned by combat/presentation. */
export function actorRadius(e: EntitySnapshot): number {
  // Corgi uses a 0.88 m wide capsule, with fore/aft probes for its longer body.
  if (e.health.current <= 0 && e.infected?.variant?.includes('mega-alpha')) return 1.45;
  if (e.health.current <= 0 && infectedTraits(e.archetype)?.alpha) return 1;
  return e.companion ? 0.44 : e.survivor ? survivor.radius : (e.combat?.radius ?? 0.35);
}
export function solidLargeCorpse(e: EntitySnapshot): boolean {
  // The flock's dead birds are small; a pile of them must never wall the courier in (the flights leave 20+ corpses). The zoo flamingo (civilian) stays solid like before.
  if (infectedTraits(e.archetype)?.smallCorpse) return false;
  // Corpses on a high platform must not block its narrow stairs.
  if (e.infected?.megaPhase && e.transform.y > 2) return false;
  return (
    e.health.current <= 0 &&
    (!!e.civilian?.enclosureAnimal || !!infectedTraits(e.archetype)?.solidCorpse || !!e.infected?.variant?.includes('mega-alpha'))
  );
}
// A courage-hiding pet is invisible and follows without crowd contact; navigation still keeps it outside static walls.
function actor(e: EntitySnapshot): boolean {
  return (
    !!(e.survivor || e.infected || e.civilian || e.companion || e.escort) &&
    ((e.health.current > 0 && !e.corpse && e.civilian?.state !== 'finished') || solidLargeCorpse(e)) &&
    !e.hidden &&
    e.companion?.state !== 'hide' &&
    !e.infected?.hidden &&
    !e.pendingAdmission &&
    e.infected?.thrownBy === undefined &&
    e.passengerOf === undefined
  );
}
/** Living members of the courier's group are soft contact for her capsule.
 * Character separation still gives the follower room; physical admission and
 * the final transaction must not turn a packed group into a movement wall. */
export function courierFollower(e: EntitySnapshot): boolean {
  return (
    e.health.current > 0 &&
    !e.hidden &&
    !e.infected &&
    !e.infection &&
    !e.infectionRise &&
    (e.civilian?.survivor?.mode === 'follow' ||
      e.civilian?.ally?.follow?.targetId === 1 ||
      (e.civilian?.ally?.role === 'firefighter' && !e.civilian.ally.hold) ||
      (e.escort && e.escort.state !== 'dead') ||
      !!e.companion)
  );
}
/** Passengers and clingers have an explicit owner. Cosmetics (dead bodies, debris) have no actor mask. */
function pairExempt(a: EntitySnapshot | undefined, b: EntitySnapshot): boolean {
  if (!a) return false;
  if (a.contactExempt === b.id || b.contactExempt === a.id) return true;
  if (a.companion?.letPass?.id === b.id || b.companion?.letPass?.id === a.id) return true;
  if ((a.id === 1 && courierFollower(b)) || (b.id === 1 && courierFollower(a))) return true;
  const passenger = a.passengerOf,
    owner = a.attachedTo,
    other = b.attachedTo;
  return (
    (passenger !== undefined && passenger === b.passengerOf) ||
    (owner !== undefined && (owner === b.id || owner === other)) ||
    (other !== undefined && other === a.id)
  );
}
function layers(a: Point, b: Point): boolean {
  return Math.abs(a.y - b.y) < 1.2;
}
function exemption(e: EntitySnapshot): number | string | undefined {
  return (
    e.passengerOf ??
    e.attachedTo ??
    e.civilian?.schedule?.[e.civilian.scheduleStep ?? 0]?.seatProp ??
    (courierFollower(e) ? 'courier-follower' : undefined)
  );
}

/** Simulation contact/admission owner. Static queries extend NavGrid's existing compound bake;
 * dynamic hulls use the existing SpatialHash and the APC's exact circle/OBB projection. */
export class SolidRegistry {
  readonly offenders: CollisionOffender[] = [];
  failures = 0;
  admitted = 0;
  deferred = 0;
  /** Commits that held a body on its side of a closed sim barrier (r36-l8gates diagnostics). */
  barrierHolds = 0;
  private committedBarrierRevision = -1;
  /** Contact queries use 2 m cells; AI and hearing retain the shared 4 m grid. */
  private readonly bodyIndex = new SpatialHash(2);
  private readonly query = { x: 0, z: 0, r: 0 };
  private readonly correction = { x: 0, y: 0, z: 0 };
  private committed = new WeakMap<EntitySnapshot, Transform>();
  private writers = new WeakMap<EntitySnapshot, string>();
  private proposed = new WeakMap<EntitySnapshot, Transform>();
  private validated = new WeakMap<EntitySnapshot, BodyProof>();
  private readonly nearby: number[] = [];
  private readonly bodies: EntitySnapshot[] = [];
  private bodyIds: number[] = [];
  private previousBodyIds: number[] = [];
  private readonly committedPoses: (Transform | undefined)[] = [];
  private readonly proposalPoints: (Transform | undefined)[] = [];
  private readonly contactProofs: (BodyProof | undefined)[] = [];
  private readonly bodyRadii: number[] = [];
  /** Transform references and attachment eligibility are stable during commit. */
  private readonly bodyPoints: (Transform | undefined)[] = [];
  private hasPairExemptions = false;
  private readonly moved: EntitySnapshot[] = [];
  private readonly rejected: boolean[] = [];
  private readonly bodyRejections: number[] = [];
  /** Contact witness for the current proposal; the resolved pose may already be clear. */
  blockingBody(id: number): EntitySnapshot | undefined {
    return this.live[this.bodyRejections[id]];
  }
  /**
   * True when the last commit rolled this body's step back against a solid large corpse: a body that never walks away and
   * that no route grid knows. Living neighbours are crowd contact; statics, hulls and barriers are projected along
   * (pressing on a closed barrier is a wait, not a stall).
   */
  pinned(id: number): boolean {
    if (!this.rejected[id]) return false;
    const blocker = this.live[this.bodyRejections[id]];
    return !!blocker && blocker.health.current <= 0;
  }
  private readonly movedIds: boolean[] = [];
  private unreservedMoving = 0;
  private rollbackX = 0;
  private rollbackZ = 0;
  private rollbackRadius = 0;
  private readonly rollbackCells: ContactCells = {
    epoch: 0,
    radius: id => {
      const e = this.live[id];
      return e && this.movedIds[id] && !this.rejected[id] ? (e.companion ? this.bodyRadii[id] + 0.4 : this.bodyRadii[id]) : 0;
    },
    intersects: (maximum, x, z) => {
      if (!maximum) return false;
      const dx = Math.max(x - this.rollbackX, 0, this.rollbackX - x - 2),
        dz = Math.max(z - this.rollbackZ, 0, this.rollbackZ - z - 2);
      return dx * dx + dz * dz <= (this.rollbackRadius + maximum) ** 2;
    },
  };
  private readonly unresolved: EntitySnapshot[] = [];
  private readonly live: (EntitySnapshot | undefined)[] = [];
  private committing = false;
  private clearPoint!: Point;
  private clearEntity: EntitySnapshot | undefined;
  private clearId: number | undefined;
  private clearRadius = 0;
  private clearLimit = 0;
  private readonly visitClear = (id: number): boolean => {
    const other = this.committing ? this.live[id] : this.world.entities.get(id);
    if (
      id === this.clearId ||
      !other ||
      (!this.committing && !actor(other)) ||
      pairExempt(this.clearEntity, other) ||
      !layers(this.clearPoint, other.transform)
    )
      return true;
    const dx = this.clearPoint.x - other.transform.x,
      dz = this.clearPoint.z - other.transform.z,
      reach = this.clearRadius + (this.committing ? this.bodyRadii[id] : actorRadius(other)) - this.clearLimit;
    if (
      this.clearEntity?.companion || other.companion
        ? !this.placement.companionContact(this.clearPoint, this.clearRadius, this.clearEntity, other, this.clearLimit)
        : dx * dx + dz * dz >= reach * reach
    )
      return true;
    this.placement.bodyConflict = true;
    this.placement.bodyConflictId = id;
    return false;
  };
  // The live roster already excludes passengers. Read cached transforms directly,
  // and consult entity attachment fields only when the transaction contains one.
  private readonly visitCommittedClear = (id: number): boolean => {
    const p = this.bodyPoints[id];
    if (
      id === this.clearId ||
      !p ||
      (this.hasPairExemptions && pairExempt(this.clearEntity, this.live[id]!)) ||
      !layers(this.clearPoint, p)
    )
      return true;
    const dx = this.clearPoint.x - p.x,
      dz = this.clearPoint.z - p.z,
      reach = this.clearRadius + this.bodyRadii[id] - this.clearLimit;
    if (
      this.clearEntity?.companion || this.live[id]?.companion
        ? !this.placement.companionContact(this.clearPoint, this.clearRadius, this.clearEntity, this.live[id]!, this.clearLimit)
        : dx * dx + dz * dz >= reach * reach
    )
      return true;
    this.placement.bodyConflict = true;
    this.placement.bodyConflictId = id;
    return false;
  };
  private readonly occupancyCells: ContactCells = {
    epoch: 0,
    radius: id => {
      return this.live[id]?.companion ? this.bodyRadii[id] + 0.4 : this.live[id] ? this.bodyRadii[id] : 0;
    },
    intersects: (maximum, x, z) => {
      if (!maximum) return false;
      const p = this.clearPoint,
        dx = Math.max(x - p.x, 0, p.x - x - 2),
        dz = Math.max(z - p.z, 0, p.z - z - 2);
      return (
        dx * dx + dz * dz <= ((this.clearEntity?.companion ? this.clearRadius + 0.4 : this.clearRadius) + maximum - this.clearLimit) ** 2
      );
    },
  };
  private readonly contact: Contact = { depth: 0, nx: 0, nz: 0, inside: false };
  private maxActor: number = survivor.radius;
  private startClearance: { x: number; z: number } | undefined;
  private hasSolids(): boolean {
    return this.scenery.barriers.size > 0 || this.scenery.hulls.size > 0 || this.world.systems.infected?.infectedNav.hasSolids === true;
  }
  private navRevision = -1;
  private nav: import('../nav/NavGrid').NavGrid | undefined;
  private infectedNavRevision = -1;
  private infectedNav: import('../nav/NavGrid').NavGrid | undefined;
  private readonly scenery: StaticSolids;
  private readonly placement: SolidPlacement;
  readonly clearance: ClearanceVolumes;
  constructor(private readonly world: SimWorld) {
    this.clearance = new ClearanceVolumes(world);
    this.scenery = new StaticSolids(world, this.contact, this.nearby, () => this.maxActor, this.clearance);
    this.placement = new SolidPlacement(world, this, this.scenery, this.contact, this.nearby, {
      maxActor: () => this.maxActor,
      committing: () => this.committing,
      writer: e => this.writers.get(e),
      startClearance: () => this.startClearance,
      reserveStart: start => {
        this.startClearance = start;
      },
      actor,
      pairExempt,
      layers,
      actorRadius,
    });
  }
  setBarrier(id: string, wall: SolidBox | null): void {
    this.scenery.setBarrier(id, wall);
  }
  crossesBarrier(a: Point, b: Point): boolean {
    return this.scenery.crossesBarrier(a, b);
  }
  register(e: EntitySnapshot): void {
    this.scenery.register(e);
  }
  aliasBlocker(blockerId: number, hullId: number): void {
    this.scenery.aliasBlocker(blockerId, hullId);
  }
  staticContacts(at: Point, radius: number, ignoreId?: number) {
    return this.scenery.staticContacts(at, radius, ignoreId);
  }
  /** Radius and height aware occupancy, shared by spawn, checkpoint, relocation and exits. */
  clear(at: Point, radius: number, ignoreId?: number, bodies = true, limit = skin): boolean {
    this.placement.bodyConflict = false;
    if (!Number.isFinite(at.x) || !Number.isFinite(at.y) || !Number.isFinite(at.z) || !Number.isFinite(radius) || radius <= 0) return false;
    const e = ignoreId === undefined ? undefined : this.world.entities.get(ignoreId);
    if (!this.clearance.clear(at, radius, e)) return false;
    if (this.hasSolids() && !this.scenery.clearStatics(at, radius, e, e?.companion ? Math.min(limit, skin) : limit)) return false;
    if (!bodies) return true;
    this.query.x = at.x;
    this.query.z = at.z;
    this.query.r = (e?.companion ? radius + 0.4 : radius) + this.maxActor;
    this.clearPoint = at;
    this.clearEntity = e;
    this.clearId = ignoreId;
    this.clearRadius = radius;
    this.clearLimit = limit;
    // A few large zoo bodies widen the search for every ordinary actor. Use
    // exact conservative cell bounds only where that radius disparity pays off.
    (this.committing ? this.bodyIndex : this.world.spatial).query(
      this.query,
      this.nearby,
      false,
      this.committing ? this.visitCommittedClear : this.visitClear,
      this.committing && this.maxActor > radius * 2 ? this.occupancyCells : undefined,
    );
    return !this.placement.bodyConflict;
  }
  reservePlayerStart(): void {
    this.placement.reservePlayerStart();
  }
  clearLeg(e: EntitySnapshot, from: { x: number; z: number }, to: { x: number; z: number }, reach: number): boolean {
    return this.placement.clearLeg(e, from, to, reach);
  }
  sweep(
    e: EntitySnapshot,
    direction: { x: number; z: number },
    distance: number,
    radius = actorRadius(e),
    push: boolean | 'side' = false,
    bodies = true,
    contact?: (other: EntitySnapshot) => void,
  ): number {
    return this.placement.sweep(e, direction, distance, radius, push, bodies, contact);
  }
  find(
    at: Point,
    radius: number,
    ignoreId?: number,
    range = 4,
    navigation = true,
    playerClearance = 0,
    reachableFromPlayer = false,
  ): Point | null {
    return this.placement.find(at, radius, ignoreId, range, navigation, playerClearance, reachableFromPlayer);
  }
  /** Preserve identity/counts when no safe spot is available; AI cannot move a pending actor. */
  admit(e: EntitySnapshot, writer: string, range = 4, navigation = true): boolean {
    const hidden = e.pendingAdmission && e.hidden === true ? e.pendingAdmission.hidden : e.hidden;
    this.maxActor = Math.max(this.maxActor, actorRadius(e) + (e.companion ? 0.4 : 0));
    this.committed.delete(e);
    this.validated.delete(e);
    this.scenery.syncHulls();
    this.writers.set(e, writer);
    const to = this.find(
      e.transform,
      actorRadius(e),
      e.id,
      range,
      navigation,
      this.placement.spawnClearance(e, writer),
      writer === 'companion.respawn',
    );
    if (!to) {
      if (!e.pendingAdmission) {
        e.pendingAdmission = {
          ...e.transform,
          writer,
          hidden: e.hidden,
          range,
          navigation,
          ...(e.id === 1 ? { colliderEnabled: this.world.physics.playerCollider?.isEnabled() } : {}),
        };
        this.deferred++;
      } else Object.assign(e.pendingAdmission, e.transform, { writer, range, navigation, hidden });
      if (e.id === 1) this.world.physics.playerCollider?.setEnabled(false);
      e.hidden = true;
      this.world.spatial.delete(e.id);
      return false;
    }
    Object.assign(e.transform, to);
    if (e.pendingAdmission) {
      e.pendingAdmission.hidden = hidden;
      this.placement.releasePending(e);
    }
    this.publish(e, true);
    this.admitted++;
    return true;
  }
  relocate(e: EntitySnapshot, at: Point, writer: string, range = 1.5, navigation = true): boolean {
    this.scenery.syncHulls();
    const to = this.find(at, actorRadius(e), e.id, range, navigation);
    if (!to) return false;
    Object.assign(e.transform, to);
    // A teleport starts a new motion transaction: momentum from the old spot must not carry a body backwards from its new one (a swept shove keeps it).
    if (e.locomotion && writer !== 'special.swept-contact') resetResponse(e.locomotion);
    this.placement.releasePending(e);
    this.writers.set(e, writer);
    this.publish(e, true);
    this.committed.set(e, { ...e.transform });
    this.validated.delete(e);
    return true;
  }
  /** A successful explicit relocation starts a new motion transaction. */
  wrote(e: EntitySnapshot, writer: string): void {
    this.writers.set(e, writer);
  }
  remember(e: EntitySnapshot, writer: string): void {
    this.committed.set(e, { ...e.transform });
    this.validated.delete(e);
    this.writers.set(e, writer);
  }
  /** Off-region movement has no physical history; re-entry validates its current endpoint. */
  forget(e: EntitySnapshot): void {
    this.committed.delete(e);
    this.validated.delete(e);
  }
  restore(): void {
    this.committed = new WeakMap();
    this.validated = new WeakMap();
    for (const e of this.world.entities.iterate()) if (actor(e)) this.writers.set(e, 'checkpoint.restore');
    this.commit();
  }
  private publish(e: EntitySnapshot, ground = false): void {
    if (ground) groundAgent(this.world, e);
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    if (this.committing && this.live[e.id]) this.bodyIndex.set(e.id, e.transform.x, e.transform.z);
    if (e.id === 1) {
      const physics = this.world.physics;
      const at = physics.playerBody?.translation();
      if (!at || at.x !== e.transform.x || at.y !== e.transform.y || at.z !== e.transform.z)
        physics.playerBody?.setTranslation(e.transform, true);
      physics.playerBody?.setNextKinematicTranslation(e.transform);
      const collider = physics.playerCollider?.translation();
      if (collider && (collider.x !== e.transform.x || collider.y !== e.transform.y || collider.z !== e.transform.z))
        physics.world?.propagateModifiedBodyPositionsToColliders();
    }
  }
  /** Last phase, after cleanup + .25. Projection is bounded; unresolved motion rolls back to a safe prior pose. */
  commit(): void {
    this.scenery.syncHulls();
    const nav = this.world.systems.infected?.nav,
      infectedNav = this.world.systems.infected?.infectedNav;
    const staticChanged =
      this.scenery.barrierRevision !== this.committedBarrierRevision ||
      nav !== this.nav ||
      nav?.revision !== this.navRevision ||
      infectedNav !== this.infectedNav ||
      infectedNav?.revision !== this.infectedNavRevision;
    const full = this.world.tick % 60 === 0 || staticChanged;
    this.committedBarrierRevision = this.scenery.barrierRevision;
    this.nav = nav;
    this.navRevision = nav?.revision ?? -1;
    this.infectedNav = infectedNav;
    this.infectedNavRevision = infectedNav?.revision ?? -1;
    const previous = this.collectBodies();
    this.releaseInactive(previous);
    this.collectMoved(full);
    this.committing = true;
    this.occupancyCells.epoch++;
    // Accept a mutually clear set of simultaneous proposals atomically. A coherent formation
    // must be able to enter positions its neighbours vacate during this same tick.
    this.unresolved.length = 0;
    this.unreservedMoving = 0;
    for (const e of this.moved) {
      const proof = this.contactProofs[e.id],
        blocker = this.live[proof?.blocker ?? 0],
        p = e.transform,
        radius = this.bodyRadii[e.id];
      // The courier never passes a closed gate between two committed poses (input, shoves, carried motion). Scripted moves use relocate/admit.
      const from = e.id === 1 ? this.committedPoses[1] : undefined;
      if (from && this.crossesBarrier(from, p)) {
        p.x = from.x;
        p.y = from.y;
        p.z = from.z;
        this.barrierHolds++;
      }
      // A previous contact is only a witness: retest its actual proposed pose,
      // current footprint, layer and attachment mask before rejecting movement.
      // If it has cleared, the normal registry query still checks every solid.
      if (
        blocker &&
        !pairExempt(e, blocker) &&
        layers(p, blocker.transform) &&
        (p.x - blocker.transform.x) ** 2 + (p.z - blocker.transform.z) ** 2 < (radius + this.bodyRadii[blocker.id] - tolerance) ** 2
      ) {
        this.bodyRejections[e.id] = blocker.id;
        this.rejectProposal(e);
      } else if (!this.clear(p, radius, e.id, true, tolerance)) {
        if (this.placement.bodyConflict) {
          this.bodyRejections[e.id] = this.placement.bodyConflictId;
          if (proof) proof.blocker = this.placement.bodyConflictId;
        }
        this.rejectProposal(e);
      }
    }
    if (!this.unresolved.length) {
      for (const e of this.moved) if (e.id === 1) this.publish(e);
      this.finish(full);
      return;
    }
    this.unreservedMoving = this.moved.length - this.unresolved.length;
    for (const e of this.moved) this.movedIds[e.id] = true;
    this.rollbackCells.epoch++;
    this.reserveRollbacks();
    for (const e of this.moved) if (!this.rejected[e.id] && e.id === 1) this.publish(e);
    for (const admission of [false, true]) for (const e of this.unresolved) this.resolveProposal(e, admission, staticChanged);
    this.finish(full);
  }
  /** Swaps the body lists, admits pending actors where space exists and snapshots every live actor of this commit. */
  private collectBodies(): number[] {
    const previous = this.bodyIds;
    this.bodyIds = this.previousBodyIds;
    this.previousBodyIds = previous;
    for (const id of previous) {
      this.live[id] = undefined;
      this.rejected[id] = this.movedIds[id] = false;
      this.bodyRejections[id] = 0;
    }
    this.bodyIds.length = 0;
    this.bodies.length = this.moved.length = 0;
    this.hasPairExemptions = false;
    for (const e of this.world.entities.iterate()) {
      if (e.pendingAdmission && e.health.current <= 0) this.placement.releasePending(e);
      if (e.pendingAdmission) {
        // Vehicle/checkpoint rebuilds can reset the Rapier mask before this final
        // phase. The admission owner keeps an uncommitted player body inactive.
        if (e.id === 1) this.world.physics.playerCollider?.setEnabled(false);
        const pending = e.pendingAdmission,
          p = e.transform;
        const scripted = pending.x !== p.x || pending.z !== p.z || pending.y !== p.y;
        if (scripted) Object.assign(pending, p);
        if (!scripted && !onBeat(keyed(e), this.world.tick, 30)) {
          e.hidden = true;
          this.world.spatial.delete(e.id);
          continue;
        }
        const to = this.find(
          pending,
          actorRadius(e),
          e.id,
          pending.range ?? 4,
          pending.navigation ?? true,
          this.placement.spawnClearance(e, pending.writer),
          pending.writer === 'companion.respawn',
        );
        if (to) {
          Object.assign(e.transform, to);
          this.placement.releasePending(e);
          this.admitted++;
          this.publish(e);
        } else {
          e.hidden = true;
          this.world.spatial.delete(e.id);
          continue;
        }
      }
      if (!actor(e)) continue;
      const radius = actorRadius(e);
      // Shapes and eligibility are stable during this final transaction. Reuse
      // their snapshot in the correction loops; full audits still read actors.
      this.bodyRadii[e.id] = radius;
      this.bodyPoints[e.id] = e.transform;
      this.hasPairExemptions ||= e.attachedTo !== undefined || e.contactExempt !== undefined || courierFollower(e);
      this.committedPoses[e.id] = this.committed.get(e);
      this.contactProofs[e.id] = this.validated.get(e);
      this.maxActor = Math.max(this.maxActor, e.companion ? radius + 0.4 : radius);
      this.bodies.push(e);
      this.live[e.id] = e;
      this.bodyIds.push(e.id);
      this.bodyIndex.set(e.id, e.transform.x, e.transform.z);
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
    return previous;
  }
  /** Forgets the reserved poses of actors that left the live roster since the previous commit. */
  private releaseInactive(previous: number[]): void {
    for (const id of previous)
      if (!this.live[id]) {
        // Downed/hidden actors have no reserved physical pose. Recovery must not
        // roll back to a footprint from before other bodies crossed that space.
        const inactive = this.world.entities.get(id);
        if (inactive) this.forget(inactive);
        this.bodyIndex.delete(id);
        this.committedPoses[id] = this.proposalPoints[id] = undefined;
        this.contactProofs[id] = undefined;
        this.bodyRadii[id] = 0;
        this.bodyPoints[id] = undefined;
      }
  }
  /** The bodies to test this tick: changed hulls mark nearby actors; moved, changed or unproven bodies are queued. */
  private collectMoved(full: boolean): void {
    // Scripted writers and revived actors may not have updated the shared index. Changed
    // hulls inspect the complete current actor index before selecting the tick's guard set.
    for (const id of this.scenery.changedHulls) {
      const h = this.scenery.hulls.get(id);
      if (!h) continue;
      this.world.spatial.query({ x: h.pose.x, z: h.pose.z, r: this.scenery.maxHull + this.maxActor }, this.nearby, false);
      for (const actorId of this.nearby) this.scenery.changedActors.add(actorId);
    }
    for (const e of this.bodies) {
      const radius = this.bodyRadii[e.id],
        old = this.committedPoses[e.id],
        p = e.transform;
      if (
        full ||
        this.scenery.changedActors.has(e.id) ||
        !old ||
        old.x !== p.x ||
        old.z !== p.z ||
        old.y !== p.y ||
        (e.companion && old.yaw !== p.yaw)
      )
        this.moved.push(e);
      else {
        const proof = this.contactProofs[e.id];
        if (!proof || proof.tick !== this.world.tick - 1 || proof.radius !== radius || proof.exemption !== exemption(e)) this.moved.push(e);
      }
    }
  }
  /** Rejects a proposal: it joins the unresolved set and its proposed pose is remembered for the retry. */
  private rejectProposal(e: EntitySnapshot): void {
    if (this.rejected[e.id]) return;
    this.rejected[e.id] = true;
    this.unresolved.push(e);
    if (this.movedIds[e.id]) this.unreservedMoving--;
    let proposed = this.proposed.get(e);
    if (proposed) {
      const p = e.transform;
      proposed.x = p.x;
      proposed.y = p.y;
      proposed.z = p.z;
      proposed.yaw = p.yaw;
    } else {
      proposed = { ...e.transform };
      this.proposed.set(e, proposed);
    }
    this.proposalPoints[e.id] = proposed;
  }
  /** Reserves rollback poses for the conflicting component and rejects the proposals they intersect. */
  private reserveRollbacks(): void {
    // Reserve rollback positions only for the conflicting component. Propagate a
    // reservation to proposals it intersects; unrelated clear formations keep moving.
    for (let i = 0; i < this.unresolved.length; i++) {
      const e = this.unresolved[i];
      const old = this.committedPoses[e.id];
      if (!old) {
        this.world.spatial.delete(e.id);
        this.bodyIndex.delete(e.id);
        continue;
      }
      const p = e.transform;
      p.x = old.x;
      p.y = old.y;
      p.z = old.z;
      p.yaw = old.yaw;
      this.publish(e);
      const radius = this.bodyRadii[e.id],
        proof = this.contactProofs[e.id];
      // An unchanged body cannot intersect this same valid pose from last tick.
      // Reuse the hash's cell bounds to visit only unreserved moving proposals.
      const stable = proof?.tick === this.world.tick - 1 && proof.radius === radius && proof.exemption === exemption(e);
      // Every moving proposal is already reserved. This valid previous pose
      // cannot reject an unchanged neighbour or an already rejected proposal.
      if (stable && !this.unreservedMoving) continue;
      this.rollbackX = old.x;
      this.rollbackZ = old.z;
      this.rollbackRadius = e.companion ? radius + 0.4 : radius;
      this.bodyIndex.query(
        { x: old.x, z: old.z, r: (e.companion ? radius + 0.4 : radius) + this.maxActor },
        this.nearby,
        false,
        undefined,
        stable ? this.rollbackCells : undefined,
      );
      for (const id of this.nearby) {
        const other = this.live[id];
        if (
          !other ||
          id === e.id ||
          this.rejected[id] ||
          (stable && !this.movedIds[id]) ||
          pairExempt(e, other) ||
          !layers(old, other.transform)
        )
          continue;
        const dx = old.x - other.transform.x,
          dz = old.z - other.transform.z;
        if (
          e.companion || other.companion
            ? this.placement.companionContact(old, radius, e, other, tolerance)
            : dx * dx + dz * dz < (radius + this.bodyRadii[other.id] - tolerance) ** 2
        ) {
          this.bodyRejections[other.id] = e.id;
          this.rejectProposal(other);
        }
      }
    }
  }
  /** Retries one unresolved proposal (rollback reservations first, then admissions) and publishes the result. */
  private resolveProposal(e: EntitySnapshot, admission: boolean, staticChanged: boolean): void {
    const old = this.committedPoses[e.id];
    if (!old !== admission) return;
    const radius = this.bodyRadii[e.id],
      p = e.transform,
      proposed = this.proposalPoints[e.id]!;
    const proof = this.contactProofs[e.id];
    const mayHold = !!(
      e.infected &&
      !e.infected.scripted &&
      !e.infected.specialAttack &&
      proof &&
      !onBeat(keyed(e), this.world.tick, 10) &&
      old &&
      !this.failures &&
      !staticChanged &&
      !this.scenery.changedActors.has(e.id) &&
      proof.tick === this.world.tick - 1 &&
      proof.radius === radius &&
      proof.exemption === exemption(e)
    );
    if (mayHold && proof!.crowded && proof!.crowdUntil > this.world.tick) {
      const blocker = this.live[this.bodyRejections[e.id] ?? 0];
      // Reuse the actual failed contact only while it still blocks this proposal
      // after rollback. A neighbour that vacated it must still permit movement.
      if (
        blocker &&
        layers(proposed, blocker.transform) &&
        (proposed.x - blocker.transform.x) ** 2 + (proposed.z - blocker.transform.z) ** 2 <
          (radius + this.bodyRadii[blocker.id] - tolerance) ** 2
      ) {
        proof!.blocked++;
        return; // The previous valid pose is already reserved and published.
      }
    }
    p.x = proposed.x;
    p.y = proposed.y;
    p.z = proposed.z;
    p.yaw = proposed.yaw;
    const blocker = this.live[this.bodyRejections[e.id] ?? 0];
    const blocked =
      blocker &&
      !pairExempt(e, blocker) &&
      layers(p, blocker.transform) &&
      (p.x - blocker.transform.x) ** 2 + (p.z - blocker.transform.z) ** 2 < (radius + this.bodyRadii[blocker.id] - tolerance) ** 2;
    let valid = false;
    // A still-overlapping witness proves this proposal fails its body query.
    // Check solids first, preserving the original static/body classification;
    // projection and the retry cadence below remain exactly the same.
    if (blocked && this.clear(p, radius, e.id, false, tolerance)) {
      this.placement.bodyConflict = true;
      this.placement.bodyConflictId = blocker.id;
    } else valid = this.clear(p, radius, e.id, true, tolerance);
    if (valid && proof) proof.blocked = 0;
    if (!valid) {
      const repaired = this.repairProposal(e, old, proposed, proof, mayHold, radius);
      if (repaired === undefined) return;
      valid = repaired;
    }
    this.publish(e);
    // This is the moved/new guard: each accepted position was checked against all reserved
    // bodies and solids. Full audits independently check the complete index once per second.
    if (!valid) this.placement.auditActor(e);
  }
  /** Repairs a failed proposal: crowd hold, projection passes, the courier sweep, the pursuit limit and the fallback pose. Undefined ends the actor's turn. */
  private repairProposal(
    e: EntitySnapshot,
    old: Transform | undefined,
    proposed: Transform,
    proof: BodyProof | undefined,
    mayHold: boolean,
    radius: number,
  ): boolean | undefined {
    const p = e.transform;
    let crowded = false;
    if (this.placement.bodyConflict && e.infected && proof) {
      if (proof.crowdUntil <= this.world.tick) {
        // The contact query has a one-body reach: twelve nonpenetrating
        // centres cannot fit there. Count the local crowd in a 2 m ring.
        this.bodyIndex.query({ x: p.x, z: p.z, r: Math.max(2, radius + this.maxActor) }, this.nearby, false);
        // Small classic bodies can already form a blocked cluster at four
        // neighbours. Pursuit and larger footprints retain their cadence.
        const cluster = !e.infected?.human && radius <= 0.35 ? 4 : 8;
        proof.crowded = this.nearby.length >= cluster;
        proof.crowdUntil = this.world.tick + 30;
      }
      crowded = proof.crowded;
    }
    if (crowded && mayHold) {
      // Every earlier transaction respected this reserved pose. With the same solid geometry,
      // footprint and attachment mask, rejecting motion needs no second contact search.
      // Stagger the one-in-ten projection retries by actor ID, avoiding a
      // synchronized repair frame that dominates the E18 p95 window.
      proof!.blocked++;
      p.x = old!.x;
      p.y = old!.y;
      p.z = old!.z;
      p.yaw = old!.yaw;
      this.publish(e);
      return;
    }
    if (proof) proof.blocked = 0;
    let valid = this.projectProposal(e, radius);
    if (e.id === 1) valid = this.sweepCourier(p);
    let spread = false;
    if (e.infected?.pursuit) {
      // Only the repair push is limited: measured from this tick's proposal, so intended moves and scripted relocations
      // (respawn, set-piece staging, tests) are never dragged back toward the previous pose.
      const from = proposed,
        dx = p.x - from.x,
        dz = p.z - from.z,
        d = dHypot(dx, dz);
      if (d > pursuitRepairStep) {
        p.x = from.x + (dx / d) * pursuitRepairStep;
        p.z = from.z + (dz / d) * pursuitRepairStep;
        spread = true;
      }
    }
    const y = p.y;
    groundAgent(this.world, e);
    if (spread) valid = !this.crossesBarrier(proposed, p);
    else if (!valid || p.y !== y) valid = this.clear(p, radius, e.id, true, tolerance);
    // A correction pushes a body out of contacts; it never carries it through a closed gate.
    if (valid && this.crossesBarrier(proposed, p)) {
      valid = false;
      this.barrierHolds++;
    }
    if (!valid) return this.fallbackProposal(e, old, proposed, proof, radius);
    return valid;
  }
  /** Up to four projection passes out of statics and bodies; true when the pose ends clear. */
  private projectProposal(e: EntitySnapshot, radius: number): boolean {
    const p = e.transform;
    let valid = false;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      if (this.hasSolids()) moved = this.scenery.projectStatics(p, radius, e);
      this.bodyIndex.query({ x: p.x, z: p.z, r: (e.companion ? radius + 0.4 : radius) + this.maxActor }, this.nearby, false);
      for (const id of this.nearby) {
        const other = this.live[id];
        if (id === e.id || !other || pairExempt(e, other) || !layers(p, other.transform)) continue;
        const dx = p.x - other.transform.x,
          dz = p.z - other.transform.z,
          squared = dx * dx + dz * dz,
          reach = radius + this.bodyRadii[other.id];
        let depth: number, nx: number, nz: number;
        // Preserve the infected crowd's bounded correction; full clearance below still checks the capsule.
        // The dog and friendly walkers use the capsule normal to keep queues moving.
        if (e.companion || (other.companion && !e.infected)) {
          if (!this.placement.companionContact(p, radius, e, other, tolerance)) continue;
          ({ depth, nx, nz } = this.contact);
        } else {
          if (squared >= (reach - tolerance) ** 2) continue;
          const d = Math.sqrt(squared);
          depth = reach - d;
          nx = d ? dx / d : dCos(goldenAngle(keyed(e)));
          nz = d ? dz / d : dSin(goldenAngle(keyed(e)));
        }
        const to = this.correction;
        to.x = p.x + nx * (depth + skin);
        to.z = p.z + nz * (depth + skin);
        to.y = p.y;
        if (!this.clear(to, radius, e.id, false)) continue;
        p.x = to.x;
        p.z = to.z;
        moved = true;
      }
      if (!moved) break;
      // A clear projection needs no further repair pass or duplicate body
      // search. Grounding and the courier's 3D sweep can invalidate it below.
      valid = this.clear(p, radius, e.id, true, tolerance);
      if (valid) break;
    }
    return valid;
  }
  /** The courier's correction crosses the same 3D sweep as ordinary input (a clear endpoint can otherwise cut a riser or deck). */
  private sweepCourier(p: Transform): boolean {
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
  /** The fallback after a failed repair: the old pose or a nearby clear spot; else the body is re-admitted later (undefined). */
  private fallbackProposal(
    e: EntitySnapshot,
    old: Transform | undefined,
    proposed: Transform,
    proof: BodyProof | undefined,
    radius: number,
  ): boolean | undefined {
    const p = e.transform;
    let valid = false;
    const to = old && this.clear(old, radius, e.id, true, tolerance) ? old : this.find(proposed, radius, e.id, 4, false);
    if (to) {
      Object.assign(p, to);
      valid = true;
    }
    // A death can enlarge an Alpha's physical footprint. Its former
    // living pose is no longer a valid rollback reservation: re-admit
    // the larger body when space exists, just like a new actor.
    else if (!old || proof?.radius !== radius) {
      e.pendingAdmission = {
        ...proposed,
        writer: this.writers.get(e) ?? 'tick.admission',
        hidden: e.hidden,
        range: 4,
        navigation: false,
      };
      if (e.id === 1) {
        e.pendingAdmission.colliderEnabled = this.world.physics.playerCollider?.isEnabled();
        this.world.physics.playerCollider?.setEnabled(false);
      }
      e.hidden = true;
      this.world.spatial.delete(e.id);
      this.bodyIndex.delete(e.id);
      this.live[e.id] = undefined;
      this.bodyPoints[e.id] = undefined;
      this.deferred++;
      return;
    }
    return valid;
  }
  private finish(full: boolean): void {
    // The live roster already owns eligibility. Only a deferred admission can
    // leave it during this transaction; no damage or cleanup runs inside commit.
    if (full) for (const e of this.bodies) if (this.live[e.id] === e) this.placement.auditActor(e);
    for (const e of this.bodies)
      if (this.live[e.id] === e) {
        const old = this.committedPoses[e.id];
        if (old) {
          const p = e.transform;
          old.x = p.x;
          old.y = p.y;
          old.z = p.z;
          old.yaw = p.yaw;
        } else this.committed.set(e, { ...e.transform });
        const proof = this.contactProofs[e.id];
        if (proof) {
          proof.tick = this.world.tick;
          proof.radius = this.bodyRadii[e.id];
          proof.exemption = exemption(e);
        } else
          this.validated.set(e, {
            tick: this.world.tick,
            radius: this.bodyRadii[e.id],
            exemption: exemption(e),
            blocked: 0,
            blocker: 0,
            crowded: false,
            crowdUntil: 0,
          });
      }
    this.committing = false;
  }
  snapshot() {
    const pending = this.world.entities.values().filter(e => e.pendingAdmission);
    return {
      failures: this.failures,
      pending: pending.length,
      admitted: this.admitted,
      deferred: this.deferred,
      requests: pending.slice(0, 64).map(e => ({ id: e.id, archetype: e.archetype, ...e.pendingAdmission })),
      offenders: this.offenders.map(o => ({ ...o })),
    };
  }
  reset(): void {
    this.clearance.reset();
    this.startClearance = undefined;
    this.scenery.barriers.clear();
    this.scenery.barrierRevision = 0;
    this.committedBarrierRevision = -1;
    this.previousBodyIds.length =
      this.bodyIds.length =
      this.bodies.length =
      this.moved.length =
      this.nearby.length =
      this.scenery.hullNeighbors.length =
        0;
    this.scenery.changedActors.clear();
    this.scenery.changedHulls.clear();
    this.scenery.changedTick = -1;
    this.rejected.length = this.bodyRejections.length = this.movedIds.length = 0;
    this.unresolved.length = 0;
    this.live.length =
      this.committedPoses.length =
      this.proposalPoints.length =
      this.contactProofs.length =
      this.bodyRadii.length =
      this.bodyPoints.length =
        0;
    this.hasPairExemptions = false;
    this.committing = false;
    this.scenery.blockerOwners.clear();
    this.scenery.hulls.clear();
    this.scenery.hullRevision = -1;
    this.scenery.hullCandidates.length = 0;
    this.scenery.hullIndex.reset();
    this.bodyIndex.reset();
    this.committed = new WeakMap();
    this.proposed = new WeakMap();
    this.validated = new WeakMap();
    this.writers = new WeakMap();
    this.offenders.length = 0;
    this.failures = this.admitted = this.deferred = 0;
    this.scenery.maxHull = 0;
    this.maxActor = survivor.radius;
    this.navRevision = this.infectedNavRevision = -1;
    this.nav = this.infectedNav = undefined;
  }
}
