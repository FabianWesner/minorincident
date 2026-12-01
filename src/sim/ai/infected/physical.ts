/**
 * Physical resolution of special moves: charges, leaps, grabs, throws and flock dives moving bodies and hitting
 * what they meet.
 * Context (`PhysicalContext`): world; plus what bodies.ts, routing.ts, specialLifecycle.ts need.
 */
import { megaAlpha } from '../../../data/megaAlpha';
import { storyProtected } from '../../npc/storyProtection';
import { infectedContactDistance } from '../CharacterSeparation';
import { combatHeightReachable } from '../../combat/height';
import type { EntitySnapshot } from '../../world/types';
import { steerFlockDive } from '../Flock';
import { place, type BodiesContext } from './bodies';
import { specialHit, finishSpecial, cancelSpecial, releaseMegaGrab, type SpecialLifecycleContext } from './specialLifecycle';
import { seek, type RoutingContext } from '../../steering/route';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot, dSin, dAtan2, dCos } from '../../../core/deterministicMath';
import { worldFlag } from '../../missions/worldFlags';

export type PhysicalContext = Pick<InfectedSystem, 'world'> & BodiesContext & RoutingContext & SpecialLifecycleContext;

// Scratch reused by every resolver (written before each read; no allocation in the hot path).
const scratchNeighbors: number[] = [];
const scratchQuery = { x: 0, z: 0, r: 4 };
/** The locked direction of the move resolving now (set by resolvePhysical, read by the travel helpers). */
const scratchDirection = { x: 0, z: 0 };
const scratchOrigin = { x: 0, z: 0 };

type SpecialAttack = NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>;
/** Which physical move is resolving (the mega alpha's charge/pounce use its own tuning). */
type PhysicalKind = {
  mega: boolean;
  pounce: boolean;
  bash: boolean;
  pound: boolean;
  elephant: boolean;
  swipe: boolean;
  kick: boolean;
  zebra: boolean;
};

/** Fixed, locked physical moves use combat hits, E26 blockers and the existing human hurt state. */
export function resolvePhysical(sys: PhysicalContext, e: EntitySnapshot): void {
  const a = e.infected!.specialAttack!;
  const k: PhysicalKind = {
    mega: !!e.infected!.pursuit,
    pounce: a.move === 'lion.pounce' || a.move === 'alpha.pounce',
    bash: a.move === 'alpha.shield-bash',
    pound: a.move === 'gorilla.pound',
    elephant: a.move === 'elephant.charge',
    swipe: a.move === 'elephant.swipe',
    kick: a.move === 'zebra.kick',
    zebra: a.move === 'zebra.stampede',
  };
  const direction = scratchDirection;
  direction.x = a.area.dx;
  direction.z = a.area.dz;
  if (a.move === 'lion.flank') return resolveFlank(sys, e, a);
  if (a.move === 'alpha.ground-slam' || k.bash || k.pound || k.swipe || k.kick) return resolveAreaStrike(sys, e, a, k);
  resolveTravel(sys, e, a, k);
}

/** A lion flank runs to its side destination and ends there (or after two seconds). */
function resolveFlank(sys: PhysicalContext, e: EntitySnapshot, a: SpecialAttack): void {
  const p = e.transform;
  if (
    sys.world.tick - a.activeTick >= 120 ||
    !a.destination ||
    dHypot(p.x - a.destination.x, p.z - a.destination.z) <= e.combat!.radius + 0.5
  ) {
    finishSpecial(sys, e.id);
    return;
  }
  seek(sys, e, a.destination, 10);
  sys.world.spatial.set(e.id, p.x, p.z);
}

/** Slams, bashes, pounds, swipes and kicks hit every visible human in their area (cone for swipe/kick/bash) once. */
function resolveAreaStrike(sys: PhysicalContext, e: EntitySnapshot, a: SpecialAttack, k: PhysicalKind): void {
  const q = sys.world.combat!.query;
  const radius = k.kick ? 2 : k.swipe ? 3 : k.pound ? 5 : k.bash ? 2.5 : 4;
  scratchQuery.x = a.area.x;
  scratchQuery.z = a.area.z;
  scratchQuery.r = radius + 1e-8;
  sys.world.spatial.query(scratchQuery, scratchNeighbors);
  for (const id of scratchNeighbors) {
    const target = sys.world.entities.get(id);
    if (
      !target ||
      !physicalHuman(sys, target) ||
      dHypot(target.transform.x - a.area.x, target.transform.z - a.area.z) > radius + 1e-8 ||
      !q.visible(a.area, target.transform) ||
      !physicalPropVisible(sys, a.area, target.transform)
    )
      continue;
    if (k.swipe || k.kick || k.bash) {
      const dx = target.transform.x - a.area.x,
        dz = target.transform.z - a.area.z;
      if (dx * a.area.dx + dz * a.area.dz < dHypot(dx, dz) * (k.kick ? Math.SQRT1_2 : 0.5) - 1e-8) continue;
    }
    physicalHit(sys, e, target, k.mega ? megaAlpha.moves['alpha.ground-slam'].damage : k.kick ? 20 : k.pound ? 30 : k.bash ? 18 : 25);
  }
  finishSpecial(sys, e.id);
}

/** Charges, pounces and stampedes travel one step per tick along the locked direction, hitting what they meet. */
function resolveTravel(sys: PhysicalContext, e: EntitySnapshot, a: SpecialAttack, k: PhysicalKind): void {
  const p = e.transform,
    direction = scratchDirection;
  const hitRadius = k.mega
    ? megaAlpha.moves['alpha.charge'].radius
    : k.pounce
      ? infectedContactDistance(e.combat!.radius)
      : k.elephant
        ? 1.75
        : k.zebra
          ? 0.75
          : 1;
  const travelled = (p.x - a.area.x) * a.area.dx + (p.z - a.area.z) * a.area.dz;
  const range = travelRange(a, k);
  const step = Math.min(
    (k.mega ? megaAlpha.moves['alpha.charge'].speed : k.pounce || k.zebra ? 10 : k.elephant ? 8 : 9) / 60,
    Math.max(0, range - travelled),
  );
  let distance = physicalClearDistance(sys, e, direction, step);
  if (k.pounce && !k.mega) distance = pounceContactDistance(sys, e, a, hitRadius, distance);
  if (!k.pounce && !k.zebra) distance = breakBlockers(sys, e, a, k.elephant, hitRadius, step, distance);
  if (k.elephant) elephantVehicles(sys, e, direction, distance);
  hitAlongPath(sys, e, a, k, distance, hitRadius);
  const hitWall = distance < step;
  distance = Math.min(distance, sweepTravel(sys, e, k, distance));
  p.x += a.area.dx * Math.max(0, distance - (distance < step ? 0.001 : 0));
  p.z += a.area.dz * Math.max(0, distance - (distance < step ? 0.001 : 0));
  p.y =
    (sys.world.districts?.supportBelow(p.x, p.z, p.y - 0.7) ?? 0) +
    0.7 +
    (k.pounce && range > 0 ? dSin(Math.PI * Math.min(1, (travelled + distance) / range)) * 0.65 : 0);
  p.yaw = -dAtan2(a.area.dz, a.area.dx);
  sys.world.spatial.set(e.id, p.x, p.z);
  if (k.pounce && a.hitIds.includes(a.target.id)) return pinPounceTarget(sys, e, a);
  if (distance < step || travelled + step >= range - 1e-8) endTravel(sys, e, a, k, hitWall);
}

/** How far a travelling move goes in total (metres). */
function travelRange(a: SpecialAttack, k: PhysicalKind): number {
  return k.mega && k.pounce
    ? Math.min(megaAlpha.moves['alpha.pounce'].range, dHypot(a.target.x - a.area.x, a.target.z - a.area.z))
    : k.mega
      ? Math.min(megaAlpha.moves['alpha.charge'].range, megaAlpha.moves['alpha.charge'].speed)
      : k.pounce
        ? Math.min(a.move === 'alpha.pounce' ? 12 : 8, dHypot(a.target.x - a.area.x, a.target.z - a.area.z))
        : k.elephant
          ? 16
          : k.zebra
            ? 15
            : 12;
}

/** A regular pounce stops on contact with its reachable target. */
function pounceContactDistance(sys: PhysicalContext, e: EntitySnapshot, a: SpecialAttack, hitRadius: number, distance: number): number {
  const p = e.transform,
    direction = scratchDirection;
  const target = sys.world.entities.get(a.target.id);
  if (target && physicalHuman(sys, target) && combatHeightReachable(e, target)) {
    const dx = target.transform.x - p.x,
      dz = target.transform.z - p.z,
      along = dx * direction.x + dz * direction.z;
    const lateral = dx * direction.z - dz * direction.x;
    if (along >= 0 && Math.abs(lateral) <= hitRadius)
      distance = Math.min(distance, Math.max(0, along - Math.sqrt(hitRadius ** 2 - lateral ** 2)));
  }
  return distance;
}

/**
 * Break only the nearest contacted E26 blocker. Re-query immediately after its ordinary hit event clears nav.
 * An elephant reaches blockers with its hit radius, other charges with their body radius.
 */
function breakBlockers(
  sys: PhysicalContext,
  e: EntitySnapshot,
  a: SpecialAttack,
  elephant: boolean,
  hitRadius: number,
  step: number,
  distance: number,
): number {
  const q = sys.world.combat!.query,
    p = e.transform,
    direction = scratchDirection;
  for (let tries = 0; distance < step && tries < 8; tries++) {
    let wall = q.dynamicWalls.find(
      w => w.entityId !== undefined && q.wallDistance(w, p, direction, step, elephant ? hitRadius : e.combat!.radius) <= distance + 1e-8,
    );
    if (!wall)
      for (const propWall of sys.world.props?.navWalls.values() ?? [])
        if (q.wallDistance(propWall, p, direction, step, elephant ? hitRadius : e.combat!.radius) <= distance + 1e-8) {
          wall = propWall;
          break;
        }
    const target = wall && sys.world.entities.get(wall.entityId!);
    if (!target || (!target.barricade?.intact && target.kind !== 'physics-prop') || !specialHit(sys, e.id, target.id)) break;
    sys.world.combat!.damage.apply({
      sourceId: e.id,
      targetId: target.id,
      attackId: a.attackId,
      actionId: a.move,
      origin: p,
      direction,
      base: elephant ? 400 : 300,
      multiplier: 1,
      type: 'melee',
      knockback: 0,
      stagger: 0,
      hitStopMs: 0,
    });
    distance = physicalClearDistance(sys, e, direction, step);
  }
  return distance;
}

/** Hits every visible human within the hit radius of this tick's path (a pounce only its own target). */
function hitAlongPath(
  sys: PhysicalContext,
  e: EntitySnapshot,
  a: SpecialAttack,
  k: PhysicalKind,
  distance: number,
  hitRadius: number,
): void {
  const q = sys.world.combat!.query,
    x = e.transform.x,
    z = e.transform.z;
  scratchQuery.x = x;
  scratchQuery.z = z;
  scratchQuery.r = distance + hitRadius + 1e-8;
  sys.world.spatial.query(scratchQuery, scratchNeighbors);
  scratchOrigin.x = x;
  scratchOrigin.z = z;
  for (const id of scratchNeighbors) {
    const target = sys.world.entities.get(id);
    if (k.zebra || !target || !physicalHuman(sys, target) || (k.pounce && (k.mega || target.id !== a.target.id))) continue;
    const dx = target.transform.x - x,
      dz = target.transform.z - z;
    const along = Math.max(0, Math.min(distance, dx * a.area.dx + dz * a.area.dz));
    if (
      dHypot(dx - along * a.area.dx, dz - along * a.area.dz) <= hitRadius + 1e-8 &&
      q.visible(scratchOrigin, target.transform) &&
      physicalPropVisible(sys, scratchOrigin, target.transform)
    )
      physicalHit(sys, e, target, k.mega ? megaAlpha.moves['alpha.charge'].damage : k.zebra ? 25 : k.elephant ? 40 : 30);
  }
}

/** Solid sweep for this tick's step; a stampede hits the humans it brushes past. */
function sweepTravel(sys: PhysicalContext, e: EntitySnapshot, k: PhysicalKind, distance: number): number {
  const q = sys.world.combat!.query;
  return sys.world.solids.sweep(
    e,
    scratchDirection,
    distance,
    e.combat!.radius,
    k.zebra ? 'side' : !k.pounce,
    true,
    k.zebra
      ? target => {
          if (
            physicalHuman(sys, target) &&
            q.visible(scratchOrigin, target.transform) &&
            physicalPropVisible(sys, scratchOrigin, target.transform)
          )
            physicalHit(sys, e, target, 25);
        }
      : undefined,
  );
}

/** A pounce that hit its target pins it for one and a half seconds. */
function pinPounceTarget(sys: PhysicalContext, e: EntitySnapshot, a: SpecialAttack): void {
  const b = e.infected!;
  b.grabUntil = sys.world.tick + 90;
  b.grabNextTick = sys.world.tick + 30;
  b.grabHits = 0;
  b.heardTargetId = a.target.id;
  const target = sys.world.entities.get(a.target.id)!;
  b.grabX = target.transform.x;
  b.grabZ = target.transform.z;
  finishSpecial(sys, e.id);
}

/** The move ran out or hit a wall: mega leaps land, a charge into a wall stuns the charger. */
function endTravel(sys: PhysicalContext, e: EntitySnapshot, a: SpecialAttack, k: PhysicalKind, hitWall: boolean): void {
  if (k.mega && k.pounce) resolveMegaLeapImpact(sys, e);
  if (hitWall && a.move === 'alpha.charge') {
    a.obstructionUntil = sys.world.tick + (k.mega ? 120 : 90);
    e.combat!.staggerUntil = Math.max(e.combat!.staggerUntil, a.obstructionUntil);
    if (k.mega && worldFlag(sys.world, 'bossVulnerable')) e.infected!.megaWeakTicks = 120;
  }
  finishSpecial(sys, e.id);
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
    if (distance > 4 || !sys.world.combat!.query.visible(p, target.transform) || !physicalPropVisible(sys, p, target.transform)) continue;
    if (distance <= 2) physicalHit(sys, e, target, megaAlpha.moves['alpha.pounce'].damage);
    else if (specialHit(sys, e.id, target.id)) sys.world.knockback(target, { x: dx / (distance || 1), z: dz / (distance || 1) }, 6);
  }
  sys.world.events.emit({ type: 'mega.move-impact', tick: sys.world.tick, sourceId: e.id, position: { x: p.x, y: p.y, z: p.z } });
}
/** Existing flock steering drives actual birds; one leader owns the flock hit set. */
export function resolveFlockDive(sys: PhysicalContext, e: EntitySnapshot): void {
  const a = e.infected!.specialAttack!,
    age = sys.world.tick - a.activeTick;
  const leader = sys.world.entities.get(a.leaderId ?? e.id),
    leaderAttack = leader?.infected?.specialAttack;
  if (!leader || leader.health.current <= 0 || !leaderAttack || leaderAttack.move !== 'flamingo.dive') {
    cancelSpecial(sys, e.id);
    e.transform.y = 0.7;
    return;
  }
  const impactAge = leaderAttack.impactTick === undefined ? undefined : sys.world.tick - leaderAttack.impactTick;
  if (age >= 180 || (impactAge !== undefined && impactAge >= 24)) {
    e.transform.y = (sys.world.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) + 0.7;
    finishSpecial(sys, e.id);
    return;
  }
  steerFlockDive(e, a.area, age, sys.world.tick, impactAge, a.members?.indexOf(e.id) ?? 0, sys.world.combat!.query);
  place(sys, e);
  if (a.leaderId !== e.id || age < 24 || a.impactTick !== undefined) return;
  const birds = (a.members ?? [])
    .map(id => sys.world.entities.get(id))
    .filter(member => member && member.health.current > 0 && member.infected?.specialAttack?.stage === 'active');
  if (
    !birds.length ||
    !birds.some(
      member =>
        dHypot(member!.transform.x - a.area.x, member!.transform.z - a.area.z) <= 3 &&
        sys.world.combat!.query.visible(member!.transform, a.area) &&
        physicalPropVisible(sys, member!.transform, a.area),
    )
  )
    return;
  a.impactTick = sys.world.tick;
  scratchQuery.x = a.area.x;
  scratchQuery.z = a.area.z;
  scratchQuery.r = 3 + 1e-8;
  sys.world.spatial.query(scratchQuery, scratchNeighbors);
  for (const id of scratchNeighbors) {
    const target = sys.world.entities.get(id);
    if (
      !target ||
      !physicalHuman(sys, target) ||
      dHypot(target.transform.x - a.area.x, target.transform.z - a.area.z) > 3 + 1e-8 ||
      !sys.world.combat!.query.visible(a.area, target.transform) ||
      !physicalPropVisible(sys, a.area, target.transform) ||
      !birds.some(
        member =>
          sys.world.combat!.query.visible(member!.transform, target.transform) &&
          physicalPropVisible(sys, member!.transform, target.transform),
      )
    )
      continue;
    physicalHit(sys, e, target, 5);
    if (target.id === 1) a.obstructionUntil = sys.world.tick + 48;
  }
}
/** Swept chassis contact borrows E09's Rapier body; heavy/armored vehicles stay put. */
export function elephantVehicles(sys: PhysicalContext, e: EntitySnapshot, direction: { x: number; z: number }, step: number): void {
  const a = e.infected!.specialAttack!,
    q = sys.world.combat!.query;
  for (const car of sys.world.vehicles?.cars.values() ?? []) {
    const { entity, physics } = car,
      p = entity.transform,
      def = physics.def;
    if (def.mass > 2000 || entity.health.current <= 0 || physics.body.isKinematic() || a.hitIds.includes(entity.id)) continue;
    // Transform the sweep into chassis space, then use the existing slab resolver.
    const c = dCos(p.yaw),
      s = dSin(p.yaw),
      dx = e.transform.x - p.x,
      dz = e.transform.z - p.z;
    const local = { x: dx * c - dz * s, z: dx * s + dz * c };
    const ray = { x: direction.x * c - direction.z * s, z: direction.x * s + direction.z * c };
    if (
      q.wallDistance({ x: 0, y: 0.7, z: 0, halfX: def.length / 2, halfY: 1, halfZ: def.width / 2 }, local, ray, step + 1e-8, 1.75) > step ||
      !q.visible(e.transform, p) ||
      !physicalPropVisible(sys, e.transform, p) ||
      !specialHit(sys, e.id, entity.id)
    )
      continue;
    sys.world.vehicles!.damage(entity.id, 80);
    // Eight m/s sideways clears parked tyre friction without teleporting the chassis.
    const side = local.z <= 0 ? 1 : -1;
    physics.body.applyImpulse({ x: s * def.mass * 8 * side, y: 0, z: c * def.mass * 8 * side }, true);
    sys.world.events.emit({
      type: 'infected.attack',
      tick: sys.world.tick,
      sourceId: e.id,
      targetId: entity.id,
      attackId: a.attackId,
      special: a.move,
      amount: 80,
    });
  }
}
export function physicalClearDistance(sys: PhysicalContext, e: EntitySnapshot, direction: { x: number; z: number }, step: number): number {
  const q = sys.world.combat!.query;
  const radius = e.infected?.pursuit
    ? megaAlpha.specialClearance
    : e.infected?.specialAttack?.move === 'elephant.charge'
      ? 1.75
      : e.infected?.specialAttack?.move === 'zebra.stampede'
        ? 0.75
        : e.combat!.radius;
  let distance = q.clearDistance(e.transform, direction, step, undefined, radius);
  for (const wall of sys.world.props?.navWalls.values() ?? [])
    distance = Math.min(distance, q.wallDistance(wall, e.transform, direction, step, radius));
  return Math.min(distance, sys.world.solids.sweep(e, direction, step, radius, false, false));
}
/** Reject a pose whose enlarged arm envelope intersects a solid wall/prop, including side/back cover. */
export function megaSpecialClear(sys: PhysicalContext, e: EntitySnapshot): boolean {
  const p = e.transform,
    r = megaAlpha.specialClearance;
  const clear = (w: { x: number; z: number; y: number; halfX: number; halfZ: number; halfY: number }) =>
    w.y - w.halfY > 5.5 || w.y + w.halfY < 0.1 || Math.abs(p.x - w.x) > w.halfX + r || Math.abs(p.z - w.z) > w.halfZ + r;
  const q = sys.world.combat!.query;
  return q.walls.every(clear) && q.dynamicWalls.every(clear) && [...(sys.world.props?.navWalls.values() ?? [])].every(clear);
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
      !sys.world.combat!.query.visible(e.transform, target.transform) ||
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
    releaseMegaGrab(sys, a);
    finishSpecial(sys, e.id);
  }
}
/** Brute's close grab holds the courier/follower briefly, then throws them six metres. */
export function resolveAlphaHumanGrab(sys: PhysicalContext, e: EntitySnapshot): void {
  const a = e.infected!.specialAttack!,
    tick = sys.world.tick;
  if (a.stage !== 'active') return;
  if (a.grabReleaseTick === undefined) {
    const target = sys.world.entities.get(a.target.id);
    if (
      !target ||
      !physicalHuman(sys, target) ||
      dHypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z) > 2.5 ||
      !sys.world.combat!.query.visible(e.transform, target.transform) ||
      !physicalPropVisible(sys, e.transform, target.transform)
    ) {
      finishSpecial(sys, e.id);
      return;
    }
    physicalHit(sys, e, target, 25);
    a.grabbedId = target.id;
    a.grabReleaseTick = tick + 36;
    if (target.survivor) target.survivor.knockdown = { started: tick, until: a.grabReleaseTick };
    target.combat!.staggerUntil = a.grabReleaseTick;
  }
  if (tick >= a.grabReleaseTick) {
    const target = sys.world.entities.get(a.grabbedId!);
    if (target && target.health.current > 0) {
      const dx = target.transform.x - e.transform.x,
        dz = target.transform.z - e.transform.z,
        length = dHypot(dx, dz) || 1;
      sys.world.knockback(target, { x: dx / length, z: dz / length }, 6);
    }
    delete a.grabbedId;
    finishSpecial(sys, e.id);
  }
}
export function physicalPropVisible(sys: PhysicalContext, origin: { x: number; z: number }, target: { x: number; z: number }): boolean {
  const dx = target.x - origin.x,
    dz = target.z - origin.z,
    length = dHypot(dx, dz);
  if (!length) return true;
  for (const wall of sys.world.props?.navWalls.values() ?? [])
    if (sys.world.combat!.query.wallDistance(wall, origin, { x: dx / length, z: dz / length }, length) < length - 1e-8) return false;
  return true;
}
export function physicalHuman(sys: PhysicalContext, target: EntitySnapshot): boolean {
  return (
    target.health.current > 0 &&
    !target.hidden &&
    !target.companion &&
    !target.escort?.child &&
    !(
      target.civilian &&
      (!target.civilian.adult ||
        (target.civilian.pet && !target.civilian.zooAnimal) ||
        ['finished', 'infected', 'down', 'rising'].includes(target.civilian.state))
    ) &&
    !storyProtected(sys.world, target) &&
    (target.kind === 'player' || target.faction === 'civilian' || target.faction === 'escort' || !!target.civilian)
  );
}
export function physicalHit(sys: PhysicalContext, source: EntitySnapshot, target: EntitySnapshot, base: number): void {
  if (!combatHeightReachable(source, target)) return;
  if (!specialHit(sys, source.id, target.id)) return;
  const a = source.infected!.specialAttack!;
  const dx = target.transform.x - source.transform.x,
    dz = target.transform.z - source.transform.z,
    length = dHypot(dx, dz);
  const amount = sys.world.combat!.damage.apply({
    sourceId: source.id,
    targetId: target.id,
    attackId: a.attackId,
    actionId: a.move.startsWith('alpha.') ? a.move : `infected.${a.move}`,
    origin: source.transform,
    direction: length ? { x: dx / length, z: dz / length } : { x: a.area.dx, z: a.area.dz },
    base,
    multiplier: 1,
    type: 'melee',
    knockback: a.move === 'elephant.swipe' || a.move === 'zebra.kick' || a.move === 'alpha.shield-bash' ? 3 : 0,
    stagger: a.move === 'zebra.kick' || a.move === 'flamingo.dive' || a.move === 'alpha.shield-bash' ? 0.6 : 0,
    knockdownTicks:
      a.move === 'alpha.shield-bash'
        ? 0
        : a.move === 'alpha.pounce'
          ? 90
          : a.move === 'zebra.kick' || a.move === 'flamingo.dive'
            ? 0
            : a.move === 'zebra.stampede'
              ? 60
              : a.move === 'elephant.charge'
                ? 90
                : a.move === 'elephant.swipe'
                  ? 48
                  : a.move === 'lion.pounce'
                    ? target.kind === 'player'
                      ? 0
                      : 90
                    : 72,
    hitStopMs: 0,
  });
  sys.world.events.emit({
    type: 'infected.attack',
    tick: sys.world.tick,
    sourceId: source.id,
    targetId: target.id,
    attackId: a.attackId,
    special: a.move,
    amount,
  });
}
