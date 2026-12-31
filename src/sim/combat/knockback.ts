/**
 * Knockback: moves a body by an authored displacement, swept against cover, static solids, the walk grid and (for the
 * courier) the Rapier capsule. Every shove is spread over its authored reaction window with an ease-out velocity profile
 * (`slide` runs in the world's knockback tick slot); simultaneous shoves merge so no authored distance is dropped.
 * One instance per world (`world.knockback`).
 */
import { dHypot, dPow } from '../../core/deterministicMath';
import { ticksCeil } from '../../core/maths';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { actorRadius } from '../world/SolidRegistry';
import { backOnFeet, maxContactStepM } from '../body/motion';

/** Velocity decays to zero at the end of the shove: p = 1 is linear, higher exponents start faster. */
export const knockbackEasePower = 1.25;

/** First eased step fraction for a shove of `ticks` remaining ticks. */
function stepFraction(ticks: number): number {
  return ticks <= 1 ? 1 : 1 - dPow(1 - 1 / ticks, knockbackEasePower);
}

/** Reaction window and per-tick cap for a landed hit (vehicles/explosions move faster but still continuously). */
export function knockbackProfile(
  type: string,
  stagger: number,
  hitTicks?: number,
  actionTicks?: number,
): { ticks: number; maxStepM: number } {
  const fast = type === 'vehicle' || type === 'explosive',
    ticks = hitTicks ?? actionTicks ?? (fast ? 10 : stagger > 0 ? ticksCeil(stagger) : 12);
  return { ticks, maxStepM: fast ? Infinity : maxContactStepM };
}
/** Reaction ticks for a hit: natural heavy minimum, or at least the stagger and knockback shove windows. */
export const reactionTicksFor = (heavy: boolean, minimum: number, stagger: number, knockbackTicks: number): number =>
  heavy ? Math.max(80, knockbackTicks) : Math.max(minimum, ticksCeil(stagger), knockbackTicks);

/** Ticks needed so no single tick's first eased step exceeds `maxStepM`. */
export function minKnockbackTicks(distance: number, maxStepM = maxContactStepM): number {
  if (!Number.isFinite(maxStepM) || maxStepM <= 0 || distance <= maxStepM + 1e-9) return 1;
  // Upper estimate p*D/cap then step to the exact first discrete step.
  let ticks = Math.max(2, Math.ceil((distance * knockbackEasePower) / maxStepM));
  while (ticks < 10_000 && distance * stepFraction(ticks) > maxStepM + 1e-9) ticks++;
  return ticks;
}

/** Effective duration of a shove: never shorter than the requested ticks nor the per-tick step cap allows. */
export function knockbackDurationTicks(distance: number, requested: number, maxStepM = maxContactStepM): number {
  return Math.max(1, Math.round(requested), Number.isFinite(maxStepM) ? minKnockbackTicks(distance, maxStepM) : 1);
}
export class Knockback {
  constructor(private readonly world: SimWorld) {}
  /**
   * E05 impulse is the authored displacement in metres, swept against full cover. `ticks` is the authored reaction
   * window; movement eases out over it and is stretched when needed to keep each non-exception tick below
   * `maxStepM`. Returns the scheduled duration in ticks (0 when no motion was applied).
   */
  apply(
    entity: EntitySnapshot,
    direction: { x: number; z: number },
    impulse: number,
    ticks = 1,
    maxStepM = maxContactStepM,
  ): number {
    if (impulse <= 0 || entity.ashDeath) return 0;
    if (entity.combat?.statuses.some(status => status.kind === 'pinned' && status.expires > this.world.tick)) return 0;
    const dx = direction.x * impulse,
      dz = direction.z * impulse,
      length = dHypot(dx, dz);
    if (length <= 1e-6) return 0;
    const requested = Number.isFinite(ticks) ? Math.max(1, Math.round(ticks)) : 1;
    // A sub-step shove applies at once (<= allowed contact step); everything else queues eases over ticks. A small
    // overlapping nudge (the APC's hull-contact push) must not merge into and stretch an existing slide.
    const duration = knockbackDurationTicks(length, requested, maxStepM);
    if (duration <= 1) {
      this.step(entity, { x: dx / length, z: dz / length }, length);
      return 1;
    }
    const existing = entity.knockbackSlide;
    let x = dx,
      z = dz,
      totalTicks = duration;
    if (existing && !existing.then && !existing.to) {
      // Simultaneous/overlapping shoves accumulate their remaining displacement, never dropping authored travel.
      x += existing.x;
      z += existing.z;
      totalTicks = Math.max(duration, existing.ticks);
      if (Number.isFinite(maxStepM))
        totalTicks = Math.max(totalTicks, minKnockbackTicks(dHypot(x, z), maxStepM));
    }
    entity.knockbackSlide = { x, z, ticks: totalTicks };
    // The courier's first slide step runs in the knockback tick slot so it reads the post-physics capsule pose.
    if (entity.id !== 1) this.slide(entity);
    return totalTicks;
  }
  /** One swept shove step (called by `slide`, or directly for a <= step-size shove). */
  private step(entity: EntitySnapshot, direction: { x: number; z: number }, impulse: number): void {
    if (impulse <= 0) return;
    this.world.solids.wrote(entity, 'combat.knockback');
    const radius = entity.combat?.radius ?? 0.4;
    const distance = this.world.systems.combat!.query.clearDistance(entity.transform, direction, impulse + radius);
    let move = Math.max(0, Math.min(impulse, distance - radius));
    // Sim barriers (arena/plaza gates, yard walls) are neither combat cover nor Rapier colliders. A shove (charge 3.2 m,
    // zebra kick/elephant swipe 3 m, Alpha throw 6 m, blasts) moved the courier's capsule straight past a 0.5 m gate and
    // the commit only validated the clear far side. Sweep the real footprint against every static solid.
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
  /** Move exactly along a fall path already swept and validated by fallModel (its landing is the resting pose). */
  private stepPlanned(entity: EntitySnapshot, dx: number, dz: number): void {
    if (dx === 0 && dz === 0) return;
    this.world.solids.wrote(entity, 'combat.knockback');
    entity.transform.x += dx;
    entity.transform.z += dz;
    this.world.spatial.set(entity.id, entity.transform.x, entity.transform.z);
  }
  /** One step of an eased shove (the world's knockback tick slot). */
  slide(entity: EntitySnapshot): void {
    const slide = entity.knockbackSlide;
    if (!slide) return;
    const fraction = stepFraction(slide.ticks),
      x = slide.x * fraction,
      z = slide.z * fraction,
      distance = dHypot(x, z);
    // Planned falls replay their validated straight legs directly (the path was swept against the whole lying footprint
    // by fallModel); ordinary shoves reuse the real wall sweep and navigation slide on every step.
    if (slide.to) this.stepPlanned(entity, x, z);
    else if (distance > 0) this.step(entity, { x: x / distance, z: z / distance }, distance);
    slide.x -= x;
    slide.z -= z;
    if (--slide.ticks > 0) return;
    if (slide.then) {
      entity.knockbackSlide = { ...slide.then, ...(slide.to ? { to: slide.to } : {}) };
      return;
    }
    // A planned fall ends on its validated landing (the per-step replay may round a corner by a few centimetres).
    const to = slide.to;
    if (to && (to.x !== entity.transform.x || to.z !== entity.transform.z) && entity.id !== 1) {
      const dx = to.x - entity.transform.x,
        dz = to.z - entity.transform.z,
        residual = dHypot(dx, dz);
      if (residual <= 1e-4) {
        entity.transform.x = to.x;
        entity.transform.z = to.z;
        this.world.spatial.set(entity.id, to.x, to.z);
      } else if (!backOnFeet(entity, this.world.tick)) {
        // Another body can stand where he was to lie: the correction ends when he gets up, else it drags him back for good.
        entity.knockbackSlide = { x: dx, z: dz, ticks: minKnockbackTicks(residual), to };
        return;
      }
    }
    delete entity.knockbackSlide;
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
