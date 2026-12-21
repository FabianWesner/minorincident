/**
 * Knockback: moves a body by an authored displacement, swept against cover, static solids, the walk grid and (for the
 * courier) the Rapier capsule; multi-tick shoves slide one step per tick through `slide` (the world's knockback tick
 * slot). One instance per world (`world.knockback`).
 */
import { dHypot } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { actorRadius } from '../world/SolidRegistry';
import { maxContactStepM } from '../body/motion';

export class Knockback {
  private sliding = false;
  constructor(private readonly world: SimWorld) {}
  /** E05 impulse is the authored displacement in metres, swept against full cover. */
  apply(entity: EntitySnapshot, direction: { x: number; z: number }, impulse: number, ticks = 1): void {
    if (entity.ashDeath) return;
    if (entity.combat?.statuses.some(status => status.kind === 'pinned' && status.expires > this.world.tick)) return;
    if (entity.id === 1) {
      // The courier's authored shove stays the same total distance, but never teleports her: small steps apply at
      // once, larger knocks slide over swept ticks (at most maxContactStepM each). The first slide step runs in the
      // knockback tick slot so it reads the post-physics capsule pose.
      if (impulse <= 0) return;
      if (ticks <= 1 && impulse <= maxContactStepM + 1e-9 && (this.sliding || !entity.knockbackSlide)) {
        this.applyStep(entity, direction, impulse);
        return;
      }
      this.queueCourier(entity, direction, impulse, Math.max(1, ticks));
      return;
    }
    if (ticks > 1) {
      entity.knockbackSlide = { x: direction.x * impulse, z: direction.z * impulse, ticks };
      this.slide(entity);
      return;
    }
    this.applyStep(entity, direction, impulse);
  }
  /** Queues a continuous courier shove; simultaneous shoves accumulate so no authored distance is dropped. */
  private queueCourier(entity: EntitySnapshot, direction: { x: number; z: number }, impulse: number, ticks: number): void {
    let x = direction.x * impulse,
      z = direction.z * impulse;
    const existing = entity.knockbackSlide;
    if (existing && !existing.then && !existing.to) {
      x += existing.x;
      z += existing.z;
      ticks = Math.max(ticks, existing.ticks);
    }
    const length = dHypot(x, z);
    if (length <= 1e-6) return;
    entity.knockbackSlide = { x, z, ticks: Math.max(1, ticks, Math.ceil(length / maxContactStepM)) };
  }
  /** One swept shove step (the whole impulse for ordinary bodies; at most maxContactStepM for the courier). */
  private applyStep(entity: EntitySnapshot, direction: { x: number; z: number }, impulse: number): void {
    this.world.solids.wrote(entity, 'combat.knockback');
    const distance = this.world.systems.combat!.query.clearDistance(entity.transform, direction, impulse + (entity.combat?.radius ?? 0.4));
    let move = Math.max(0, Math.min(impulse, distance - (entity.combat?.radius ?? 0.4)));
    // Sim barriers (arena/plaza gates, yard walls) are neither combat cover nor Rapier colliders. A one-tick
    // shove (charge 3.2 m, zebra kick/elephant swipe 3 m, Alpha throw 6 m, blasts) moved the courier's capsule straight
    // past a 0.5 m gate and the commit only validated the clear far side. Sweep the real footprint against every static solid.
    if (entity.id === 1 && move > 0)
      move = Math.min(move, this.world.solids.sweep(entity, direction, move, actorRadius(entity), false, false));
    const nav = entity.infected ? this.world.systems.infected?.infectedNav : this.world.systems.infected?.nav;
    // Thin static colliders (picket fences, hedges) are on the walk grid, not in the combat wall query: knocked bodies
    // slide along them instead of passing through (PO #14).
    if (entity.id === 1) {
      // Walkable stairs/decks are Rapier solids without combat-cover walls.
      // Sweep the real capsule so an impulse cannot strand it inside a riser.
      const physics = this.world.physics,
        body = physics.playerBody!,
        current = body.translation(),
        displacement = { x: direction.x * move, y: 0, z: direction.z * move };
      // Synchronize this capsule's current pose after any earlier impulse. The Rapier body is authoritative after physics.
      physics.playerCollider!.setTranslation(current);
      physics.characterController!.computeColliderMovement(
        physics.playerCollider!,
        displacement,
        undefined,
        physics.playerCollider!.collisionGroups(),
      );
      physics.characterController!.computedMovement(displacement);
      entity.transform.x = current.x + displacement.x;
      entity.transform.y = current.y + displacement.y;
      entity.transform.z = current.z + displacement.z;
    } else if (nav) nav.move(entity.transform, direction.x * move, direction.z * move, entity.combat?.radius ?? 0.3);
    else {
      entity.transform.x += direction.x * move;
      entity.transform.z += direction.z * move;
    }
    this.world.spatial.set(entity.id, entity.transform.x, entity.transform.z);
    if (entity.id === 1) {
      this.world.physics.playerBody!.setTranslation(entity.transform, true);
      this.world.physics.playerBody!.setNextKinematicTranslation(entity.transform);
    }
  }
  /** One step of a multi-tick shove (the world's knockback tick slot). */
  slide(entity: EntitySnapshot): void {
    const slide = entity.knockbackSlide!;
    const x = slide.x / slide.ticks,
      z = slide.z / slide.ticks,
      distance = dHypot(x, z);
    // Reuse the real wall sweep and navigation slide on every step; interpolating only a final endpoint can cut corners.
    if (distance > 0) {
      const outer = this.sliding;
      this.sliding = true;
      try {
        this.apply(entity, { x: x / distance, z: z / distance }, distance);
      } finally {
        this.sliding = outer;
      }
    }
    slide.x -= x;
    slide.z -= z;
    if (--slide.ticks > 0) return;
    if (slide.then) {
      entity.knockbackSlide = { ...slide.then, ...(slide.to ? { to: slide.to } : {}) };
      return;
    }
    delete entity.knockbackSlide;
    // A planned fall ends exactly on its validated landing (the per-step slide may round a corner by a few centimetres).
    const to = slide.to;
    if (to && (to.x !== entity.transform.x || to.z !== entity.transform.z) && entity.id !== 1) {
      entity.transform.x = to.x;
      entity.transform.z = to.z;
      this.world.spatial.set(entity.id, to.x, to.z);
    }
  }
}

/** A scripted heavy throw: the body is flung from where it stands toward `to`, lies `downS` seconds after the knockdown and
 * gets up by `until` (the CrowdFigures heavy reaction: flung, knockdown held `downS`, get-up). Presentation intent only. */
export function scriptedKnockdown(
  entity: EntitySnapshot,
  tick: number,
  throw_: { to: { x: number; z: number }; until: number; downS: number },
): void {
  const dx = throw_.to.x - entity.transform.x,
    dz = throw_.to.z - entity.transform.z,
    length = Math.max(0.001, dHypot(dx, dz));
  entity.combat!.reaction = {
    index: 0,
    started: tick,
    until: throw_.until,
    direction: { x: dx / length, z: dz / length },
    from: { x: entity.transform.x, z: entity.transform.z },
    to: throw_.to,
    heavy: true,
    downS: throw_.downS,
  };
}
