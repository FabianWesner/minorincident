import { infectedSpecialMoves } from '../../../data/infected';
import { worldFlag } from '../../../sim/level/worldFlags';
import {
  preparePhysicalDirection,
  resolveAreaStrike,
  physicalClearDistance,
  breakBlockers,
  sweepTravel,
  hitAlongPath,
  advanceTravel,
} from '../../../sim/ai/infected/physical';
import { megaAlpha } from './constants';
import type { EntitySnapshot } from '../../../sim/world/types';
import { physicalHuman, physicalPropVisible, physicalHit, type PhysicalContext } from '../../../sim/ai/infected/physical';
import { finishSpecial, specialHit, releaseHeldActor } from '../../../sim/ai/infected/specialLifecycle';
import { dHypot } from '../../../core/deterministicMath';
import type { SimWorld } from '../../../sim/root/SimWorld';
const scratchQuery = { x: 0, z: 0, r: 4 };
const scratchNeighbors: number[] = [];
/** Reject a pose whose enlarged arm envelope intersects a solid wall/prop, including side/back cover. */
export function megaSpecialClear(sys: PhysicalContext, e: EntitySnapshot): boolean {
  const p = e.transform,
    r = megaAlpha.specialClearance;
  const clear = (w: { x: number; z: number; y: number; halfX: number; halfZ: number; halfY: number }) =>
    w.y - w.halfY > 5.5 || w.y + w.halfY < 0.1 || Math.abs(p.x - w.x) > w.halfX + r || Math.abs(p.z - w.z) > w.halfZ + r;
  const q = sys.world.systems.combat!.query;
  return q.walls.every(clear) && q.dynamicWalls.every(clear) && [...(sys.world.systems.props?.navWalls.values() ?? [])].every(clear);
}
export function resolveMegaGrab(sys: PhysicalContext, e: EntitySnapshot): void {
  const a = e.infected!.specialAttack!,
    tick = sys.world.tick;
  if (a.stage !== 'active') return;
  if (a.grabReleaseTick === undefined) {
    const target = sys.world.entities.get(a.target.id);
    if (
      !target ||
      !physicalHuman(sys, target) ||
      (target.survivor?.knockdown?.until ?? 0) > tick ||
      dHypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z) > megaAlpha.moves['alpha.grab-throw'].radius ||
      !sys.world.systems.combat!.query.visible(e.transform, target.transform) ||
      !physicalPropVisible(sys, e.transform, target.transform)
    ) {
      finishSpecial(sys, e.id);
      return;
    }
    physicalHit(sys, e, target, megaAlpha.moves['alpha.grab-throw'].damage);
    a.grabbedId = target.id;
    a.grabReleaseTick = tick + megaAlpha.moves['alpha.grab-throw'].holdTicks;
    if (target.survivor) target.survivor.knockdown = { started: tick, until: a.grabReleaseTick };
    if (target.combat) target.combat.staggerUntil = a.grabReleaseTick;
  }
  if (tick >= a.grabReleaseTick) {
    releaseHeldActor(sys, a);
    finishSpecial(sys, e.id);
  }
}
/** Mega's alpha.pounce is a committed leap: the growing shadow predicts landing and the four metre shockwave resolves there. */
export function resolveMegaLeapImpact(sys: PhysicalContext, e: EntitySnapshot): void {
  const p = e.transform;
  scratchQuery.x = p.x;
  scratchQuery.z = p.z;
  scratchQuery.r = 4 + 1e-8;
  sys.world.spatial.query(scratchQuery, scratchNeighbors);
  for (const id of scratchNeighbors) {
    const target = sys.world.entities.get(id);
    if (!target || !physicalHuman(sys, target)) continue;
    const dx = target.transform.x - p.x,
      dz = target.transform.z - p.z,
      distance = dHypot(dx, dz);
    if (distance > 4 || !sys.world.systems.combat!.query.visible(p, target.transform) || !physicalPropVisible(sys, p, target.transform))
      continue;
    if (distance <= 2) physicalHit(sys, e, target, megaAlpha.moves['alpha.pounce'].damage);
    else if (specialHit(sys, e.id, target.id)) sys.world.knockback.apply(target, { x: dx / (distance || 1), z: dz / (distance || 1) }, 6);
  }
  sys.world.events.emit({ type: 'mega.move-impact', tick: sys.world.tick, sourceId: e.id, position: { x: p.x, y: p.y, z: p.z } });
}

/** The pursuer uses common collision and motion steps with its authored charge and committed leap policy. */
export function resolvePursuitPhysical(sys: PhysicalContext, e: EntitySnapshot): void {
  const a = e.infected!.specialAttack!,
    spec = infectedSpecialMoves[a.move];
  preparePhysicalDirection(e);
  if (spec.strike) return resolveAreaStrike(sys, e, a, { ...spec.strike, damage: megaAlpha.moves['alpha.ground-slam'].damage });
  const t = { ...spec.travel!, speed: megaAlpha.moves['alpha.charge'].speed, damage: megaAlpha.moves['alpha.charge'].damage };
  const p = e.transform,
    leap = t.style === 'leap',
    direction = { x: a.area.dx, z: a.area.dz };
  const hitRadius = megaAlpha.moves['alpha.charge'].radius;
  const travelled = (p.x - a.area.x) * a.area.dx + (p.z - a.area.z) * a.area.dz;
  const range = leap
    ? Math.min(megaAlpha.moves['alpha.pounce'].range, dHypot(a.target.x - a.area.x, a.target.z - a.area.z))
    : Math.min(megaAlpha.moves['alpha.charge'].range, megaAlpha.moves['alpha.charge'].speed);
  const step = Math.min(t.speed / 60, Math.max(0, range - travelled));
  let distance = physicalClearDistance(sys, e, direction, step, megaAlpha.specialClearance);
  if (t.breakBase !== undefined) distance = breakBlockers(sys, e, a, t, hitRadius, step, distance);
  if (!leap) hitAlongPath(sys, e, a, t, distance, hitRadius);
  const hitWall = distance < step;
  distance = Math.min(distance, sweepTravel(sys, e, t, distance));
  advanceTravel(sys, e, a, t, distance, step, range, travelled);
  if (distance < step || travelled + step >= range - 1e-8) {
    if (leap) resolveMegaLeapImpact(sys, e);
    if (hitWall && t.wallStunTicks !== undefined) {
      a.obstructionUntil = sys.world.tick + 120;
      e.combat!.staggerUntil = Math.max(e.combat!.staggerUntil, a.obstructionUntil);
      if (worldFlag(sys.world, 'bossVulnerable')) e.infected!.megaWeakTicks = 120;
    }
    finishSpecial(sys, e.id);
  }
}

/**
 * One hidden coarse leg: the swept path and the endpoint must both be clear. The sweep ray runs at body centre height
 * and misses solids that fill only part of the body's height band (bench seats and backrests), which the endpoint
 * contact test covers; without it the hidden Mega stepped 0.1 m into a bench and was revealed there.
 */
export function coarseLegClear(
  world: SimWorld,
  e: EntitySnapshot,
  target: { x: number; z: number },
  requested: number,
  full: number,
  radius: number,
): boolean {
  if (requested <= 1e-8 || full <= 1e-8) return true;
  const dx = (target.x - e.transform.x) / full,
    dz = (target.z - e.transform.z) / full;
  if (world.solids.sweep(e, { x: dx, z: dz }, requested, radius, false, false) < requested - 1e-8) return false;
  const end = { ...e.transform, x: e.transform.x + dx * requested, z: e.transform.z + dz * requested };
  return world.solids.clear(end, radius, e.id, false, 1e-8);
}
