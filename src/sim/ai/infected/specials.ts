/**
 * Special moves (alpha, animal and mega moves): start, the per-tick update dispatching to the physical resolvers, pin
 * state and the player slow-down they cause. Hit/finish/cancel and pin release live in specialLifecycle.ts.
 * Context (`SpecialsContext`): active, alphaSupport, director, hearing, hooks, infectedNav, nextAttackId, props, world;
 * plus what physical.ts, specialLifecycle.ts need.
 */
import { sideOf } from '../../../core/agent';
import { keyed } from '../../world/AgentKeys';
import { resetResponse } from '../../../core/MotionResponse';
import { infectedSpecialMoves, infectedTraits, type InfectedSpecialMove } from '../../../data/infected';
import { legsLeft, oneHanded } from '../../body/bodyState';
import { Status } from '../../status/Status';
import type { EntitySnapshot } from '../../world/types';
import { alphaTypes } from '../../../data/alphaTypes';
import {
  resolvePhysical,
  resolveHerdDive,
  resolveAlphaHumanGrab,
  physicalPropVisible,
  type PhysicalContext,
} from './physical';
import { cancelSpecial, type SpecialLifecycleContext } from './specialLifecycle';
import { hearingTurnRadS } from './constants';
import { courierProtected } from '../../combat/courierGuard';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot, dCos, dSin, dAtan2 } from '../../../core/deterministicMath';

export type SpecialsContext = Pick<
  InfectedSystem,
  'prepareSpecialUpdate' | 'prepareSpecialStart' | 'active' | 'alphaSupport' | 'director' | 'hearing' | 'hooks' | 'infectedNav' | 'nextAttackId' | 'props' | 'world'
> &
  PhysicalContext &
  SpecialLifecycleContext;

export type SpecialTarget = { id: number; x: number; z: number };
export type SpecialArea = { x: number; z: number; radius: number; dx: number; dz: number };
export type SpecialTiming = { windup: number; cooldown: number };
type InfectedBrain = NonNullable<EntitySnapshot['infected']>;
/** The move resolver chooses a visible/last-seen target. This copies and locks its position. */
export function startSpecial(
  sys: SpecialsContext,
  sourceId: number,
  move: InfectedSpecialMove,
  target: SpecialTarget,
  area: SpecialArea,
  follower = false,
): boolean {
  // Courier knockdown guard: an Alpha grab, pounce or slam cannot start on her while down or until she has stood 1 s.
  // (Already-active specials are stopped by physicalHit; throws/roars keep the guard's half-damage rule.)
  if (
    target.id === 1 &&
    (move === 'alpha.grab-human' || move === 'alpha.pounce' || move === 'alpha.ground-slam') &&
    courierProtected(sys.world.entities.get(1), sys.world.tick)
  )
    return false;
  const actor = sys.world.entities.get(sourceId);
  if (actor) {
    const authored = sys.prepareSpecialStart(actor.id, move, target, area, follower);
    if (authored !== undefined) return authored;
  }
  const e = sys.world.entities.get(sourceId),
    b = e?.infected,
    timing: SpecialTiming = infectedSpecialMoves[move],
    tick = sys.world.tick,
    spec = infectedSpecialMoves[move];
  if (!e || !b || !specialReady(e, b, move, timing, tick, target, area)) return false;
  const alpha = !!infectedTraits(e.archetype)?.alpha;
  if (alpha && !alphaMayStart(sys, e, tick)) return false;
  if (!follower) target = leadMovingTarget(sys, e, target, timing.windup);
  let members: EntitySnapshot[] | undefined;
  if (!follower && spec.herd) {
    members = gatherHerd(sys, e, move, timing, tick);
    if (members.length < spec.herd.min) return false;
  }
  area = lockSpecialFacing(e, b, move, area);
  let destination: { x: number; z: number } | undefined;
  if (!follower && spec.close) ({ area, destination } = aimCloseMove(e, move, target));
  commitSpecial(sys, e, move, timing, target, area, destination);
  if (spec.throwProp) sys.props.pickupSpecial(e, b.specialAttack!);
  announceSpecial(sys, e, move, timing, target, area);
  if (members) startHerdFollowers(sys, e, members, move, target, area);
  return true;
}

export function commitSpecial(sys: SpecialsContext, e: EntitySnapshot, move: InfectedSpecialMove, timing: SpecialTiming,
  target: SpecialTarget, area: SpecialArea, destination?: { x: number; z: number }): void {
  const b = e.infected!, tick = sys.world.tick, attackId = sys.nextAttackId(), activeTick = tick + timing.windup;
  b.attackId = attackId;
  b.specialAttack = {
    move,
    attackId,
    stage: 'telegraph',
    startTick: tick,
    activeTick,
    cooldownExpiry: activeTick + timing.cooldown,
    recoveryUntil: 0,
    target: { ...target },
    area: { ...area },
    hitIds: [],
    ...(destination ? { destination } : {}),
  };
}

// A charge only needs the legs. A pounce also needs the hands for the pin.
// The roar works even when crawling. Lifts, slams and the bash need both arms.
export function alphaCanPerform(e: EntitySnapshot, move: InfectedSpecialMove): boolean {
  if (!e.body?.missing.length) return true;
  const spec = infectedSpecialMoves[move];
  if (spec.roar) return true;
  if (spec.travel && legsLeft(e) < 2) return false;
  return spec.travel?.style === 'charge' || !oneHanded(e);
}

/** Cooldowns, stuns, the alpha's move list and finite inputs: may this body start `move` at all? */
export function specialReady(
  e: EntitySnapshot,
  b: InfectedBrain,
  move: InfectedSpecialMove,
  timing: SpecialTiming,
  tick: number,
  target: SpecialTarget,
  area: SpecialArea,
): boolean {
  if (
    e.archetype !== infectedSpecialMoves[move].archetype ||
    e.health.current <= 0 ||
    b.specialAttack ||
    b.state === 'attack' ||
    tick < b.cooldown ||
    tick < (b.specialRecoveryUntil ?? 0) ||
    tick + timing.windup < (b.specialCooldowns?.[move] ?? 0) ||
    Status.stunned(e, tick)
  )
    return false;
  if (infectedTraits(e.archetype)?.alpha) {
    if (b.alphaType && !alphaTypes[b.alphaType].moves.includes(move)) return false;
    if (!alphaCanPerform(e, move)) return false;
  }
  return [target.x, target.z, area.x, area.z, area.radius, area.dx, area.dz].every(Number.isFinite) && !(area.radius < 0);
}

/** Alphas start in the player's view (the mega roar excepted) and at most two alpha specials start per second. */
export function alphaMayStart(sys: SpecialsContext, e: EntitySnapshot, tick: number): boolean {
  if (!sys.director.inPlayerView(e.transform, 32)) return false;
  return alphaStartBudget(sys, tick);
}
export function alphaStartBudget(sys: SpecialsContext, tick: number): boolean {
  let starts = 0;
  for (const other of sys.world.entities.iterate())
    if ((other.infected?.alphaSpecialStarted ?? -Infinity) > tick - 60 && ++starts >= 2) return false;
  return true;
}

/** A visible moving victim standing on the target point is led by its velocity over the windup. */
export function leadMovingTarget(sys: SpecialsContext, e: EntitySnapshot, target: SpecialTarget, windup: number): SpecialTarget {
  const victim = sys.world.entities.get(target.id),
    velocity = victim?.survivor?.velocity ?? victim?.motion?.velocity;
  if (
    velocity &&
    victim &&
    !victim.hidden &&
    dHypot(target.x - victim.transform.x, target.z - victim.transform.z) < 0.05 &&
    sys.world.systems.combat!.query.visible(e.transform, victim.transform)
  )
    return { id: target.id, x: target.x + (velocity.x * windup) / 60, z: target.z + (velocity.z * windup) / 60 };
  return target;
}

/** Distance from `e` to where a visible moving victim will stand when a move started now becomes active. */
export function distanceAtActive(e: EntitySnapshot, victim: EntitySnapshot, windup: number): number {
  const velocity = victim.survivor?.velocity ?? victim.motion?.velocity,
    lead = velocity && !victim.hidden ? windup / 60 : 0;
  return dHypot(
    victim.transform.x + (velocity?.x ?? 0) * lead - e.transform.x,
    victim.transform.z + (velocity?.z ?? 0) * lead - e.transform.z,
  );
}

/** Ready, visible herd mates near the leader that join a stampede or dive (leader first). */
export function gatherHerd(
  sys: SpecialsContext,
  e: EntitySnapshot,
  move: InfectedSpecialMove,
  timing: SpecialTiming,
  tick: number,
): EntitySnapshot[] {
  const limit = infectedSpecialMoves[move].herd!.limit;
  const members = [e];
  for (const other of sys.active) {
    const ob = other.infected!;
    if (
      other.id === e.id ||
      other.archetype !== e.archetype ||
      other.health.current <= 0 ||
      other.hidden ||
      other.emerging ||
      ob.specialAttack ||
      ob.state === 'attack' ||
      tick < ob.cooldown ||
      tick < (ob.specialRecoveryUntil ?? 0) ||
      tick + timing.windup < (ob.specialCooldowns?.[move] ?? 0) ||
      Status.stunned(other, tick) ||
      dHypot(other.transform.x - e.transform.x, other.transform.z - e.transform.z) > 12 ||
      !sys.world.systems.combat!.query.visible(e.transform, other.transform) ||
      !physicalPropVisible(sys, e.transform, other.transform)
    )
      continue;
    members.push(other);
    if (members.length === limit) break;
  }
  return members;
}

/** Centred moves (roars, the human grab) centre on the body; `lockFacing` moves (throws, barrages, roars) lock the facing direction. */
export function lockSpecialFacing(e: EntitySnapshot, b: InfectedBrain, move: InfectedSpecialMove, area: SpecialArea): SpecialArea {
  const spec = infectedSpecialMoves[move],
    centred = spec.centred;
  if (centred)
    area = {
      ...area,
      x: e.transform.x,
      z: e.transform.z,
      radius:
        centred.screamerRadius !== undefined && b.alphaType === 'screamer'
            ? centred.screamerRadius
            : centred.radius,
    };
  if (spec.lockFacing) {
    if (e.locomotion) resetResponse(e.locomotion);
    b.dx = area.dx;
    b.dz = area.dz;
  }
  return area;
}

/** A close move's hit area and facing; a zebra kicks backwards, a flamingo dives onto the target, a lion flanks. */
export function aimCloseMove(
  e: EntitySnapshot,
  move: InfectedSpecialMove,
  target: SpecialTarget,
): { area: SpecialArea; destination?: { x: number; z: number } } {
  const close = infectedSpecialMoves[move].close!;
  const dx = target.x - e.transform.x,
    dz = target.z - e.transform.z,
    length = dHypot(dx, dz);
  const area: SpecialArea = {
    x: e.transform.x,
    z: e.transform.z,
    radius: close.radius ?? 1,
    dx: length > 0.001 ? dx / length : dCos(e.transform.yaw),
    dz: length > 0.001 ? dz / length : -dSin(e.transform.yaw),
  };
  let destination: { x: number; z: number } | undefined;
  if (close.aim === 'backward') {
    area.dx = -dCos(e.transform.yaw);
    area.dz = dSin(e.transform.yaw);
  }
  if (close.aim === 'at-target') {
    area.x = target.x;
    area.z = target.z;
  }
  if (close.aim === 'flank') destination = flankDestination(e, target, area, length);
  if (e.locomotion) resetResponse(e.locomotion);
  if (close.aim !== 'backward') e.transform.yaw = -dAtan2(area.dz, area.dx);
  return { area, destination };
}

/** A lion flank ends at the visible target's side: a deterministic 75 degree approach offset. Re-aims `area`. */
function flankDestination(e: EntitySnapshot, target: SpecialTarget, area: SpecialArea, length: number): { x: number; z: number } {
  const side = sideOf(keyed(e)),
    r = Math.min(6, Math.max(2, length));
  const destination = {
    x: target.x - area.dx * r * dCos((Math.PI * 5) / 12) - area.dz * side * r * dSin((Math.PI * 5) / 12),
    z: target.z - area.dz * r * dCos((Math.PI * 5) / 12) + area.dx * side * r * dSin((Math.PI * 5) / 12),
  };
  const fx = destination.x - area.x,
    fz = destination.z - area.z,
    d = dHypot(fx, fz);
  area.dx = fx / (d || 1);
  area.dz = fz / (d || 1);
  return destination;
}

/** Marks the start, picks up a throwable prop for throw moves and emits the telegraph. */
export function announceSpecial(
  sys: SpecialsContext,
  e: EntitySnapshot,
  move: InfectedSpecialMove,
  timing: SpecialTiming,
  target: SpecialTarget,
  area: SpecialArea,
): void {
  const b = e.infected!,
    special = b.specialAttack!,
    tick = special.startTick;
  if (infectedTraits(e.archetype)?.alpha) b.alphaSpecialStarted = tick;
  e.combat!.attacking = true;
  sys.world.events.emit({
    type: 'telegraph',
    tick,
    sourceId: e.id,
    attackId: special.attackId,
    special: move,
    move,
    duration: timing.windup / 60,
    startTick: tick,
    activeTick: special.activeTick,
    cooldownExpiry: special.cooldownExpiry,
    target: { ...target },
    area: { ...area },
  });
}

/** Herd followers start the same move on the leader's target; the leader keeps the member list. */
export function startHerdFollowers(
  sys: SpecialsContext,
  e: EntitySnapshot,
  members: EntitySnapshot[],
  move: InfectedSpecialMove,
  target: SpecialTarget,
  area: SpecialArea,
): void {
  const ids = members.map(member => member.id);
  Object.assign(e.infected!.specialAttack!, { members: ids, leaderId: e.id });
  for (const member of members.slice(1)) {
    const memberArea = infectedSpecialMoves[move].herd!.shareArea ? area : { ...area, x: member.transform.x, z: member.transform.z };
    startSpecial(sys, member.id, move, target, memberArea, true);
    Object.assign(member.infected!.specialAttack!, { members: ids, leaderId: e.id });
    if (member.locomotion) resetResponse(member.locomotion);
    member.transform.yaw = -dAtan2(area.dz, area.dx);
  }
}
/** Zoo animals pick their special from the archetype's `animalMoves` distance bands (InfectedDef). */
export function tryAnimalSpecial(sys: SpecialsContext, e: EntitySnapshot, target: EntitySnapshot): boolean {
  const bands = infectedTraits(e.archetype)?.animalMoves;
  if (!bands) return false;
  const distance = dHypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z);
  if (!sys.hearing.tracks(e, target.transform)) return false;
  const rear =
    (target.transform.x - e.transform.x) * -dCos(e.transform.yaw) + (target.transform.z - e.transform.z) * dSin(e.transform.yaw) >=
    distance * Math.SQRT1_2;
  const band = bands.find(band => distance <= band.maxM && (!band.rear || rear));
  const moves = band?.moves ?? [];
  for (const move of moves)
    if (
      (!infectedSpecialMoves[move].throwProp || !!sys.props.nearestObject(e, infectedSpecialMoves[move].throwProp!.radiusM)) &&
      (!infectedSpecialMoves[move].needsSight || sys.hearing.sees(e, target.transform)) &&
      startSpecial(
        sys,
        e.id,
        move,
        { id: target.id, x: target.transform.x, z: target.transform.z },
        { x: e.transform.x, z: e.transform.z, radius: 1, dx: 1, dz: 0 },
      )
    )
      return true;
  return false;
}
export function updateSpecial(sys: SpecialsContext, e: EntitySnapshot): boolean {
  const b = e.infected!, a = b.specialAttack, tick = sys.world.tick;
  if (!a) return tick < (b.specialRecoveryUntil ?? 0);
  const authored = sys.prepareSpecialUpdate(e.id);
  if (authored !== undefined) return authored;
  prepareSpecialPose(sys, e);
  if (a.stage === 'telegraph' && Status.stunned(e, tick)) { cancelSpecial(sys, e.id); return true; }
  if (a.stage === 'telegraph' && tick >= a.activeTick) { activateSpecial(sys, e); announceActiveSpecial(sys, e); }
  if (a.stage === 'active' && !!infectedTraits(e.archetype)?.alpha && Status.stunned(e, tick)) {
    cancelSpecial(sys, e.id); return true;
  }
  resolveSpecialSupport(sys, e);
  if (!finishSpecialTick(sys, e)) return false;
  const spec = infectedSpecialMoves[a.move];
  if (a.stage === 'active' && (spec.strike || spec.travel || spec.flank)) resolvePhysical(sys, e);
  return true;
}
export function prepareSpecialPose(sys: SpecialsContext, e: EntitySnapshot): void {
  const a = e.infected!.specialAttack!, spec = infectedSpecialMoves[a.move];
  if (a.stage === 'telegraph' && spec.lockFacing === 'turn') {
    const yaw = -dAtan2(a.area.dz, a.area.dx),
      delta = dAtan2(dSin(yaw - e.transform.yaw), dCos(yaw - e.transform.yaw));
    e.transform.yaw += Math.max(-hearingTurnRadS / 60, Math.min(hearingTurnRadS / 60, delta));
  }
  if (a.pickup) sys.props.holdSpecial(e, a);
 }
export function resolveSpecialSupport(sys: SpecialsContext, e: EntitySnapshot): void {
  const spec = infectedSpecialMoves[e.infected!.specialAttack!.move];
  if (spec.resolve === 'human-grab') resolveAlphaHumanGrab(sys, e);
  else sys.alphaSupport.update(e);
}
export function activateSpecial(sys: SpecialsContext, e: EntitySnapshot): void {
  const b = e.infected!, a = b.specialAttack!;
  a.stage = 'active';
  (b.specialCooldowns ??= {})[a.move] = a.cooldownExpiry;
}
export function announceActiveSpecial(sys: SpecialsContext, e: EntitySnapshot): void {
  const a = e.infected!.specialAttack!, tick = sys.world.tick;
  sys.world.events.emit({ type: 'infected.special', tick, sourceId: e.id, move: a.move, attackId: a.attackId, stage: 'active' });
}
export function finishSpecialTick(sys: SpecialsContext, e: EntitySnapshot): boolean {
  const b = e.infected!, a = b.specialAttack!, tick = sys.world.tick, spec = infectedSpecialMoves[a.move];
  if (a.stage === 'active' && spec.resolve === 'herd-dive') resolveHerdDive(sys, e);
  if (a.stage === 'recovery' && tick >= a.recoveryUntil) {
    sys.world.events.emit({ type: 'infected.special', tick, sourceId: e.id, move: a.move, attackId: a.attackId, stage: 'expiry' });
    delete b.specialAttack;
    return false;
  }
  return true;
}
export function playerPinned(sys: SpecialsContext): boolean {
  for (const e of sys.active) {
    const b = e.infected!;
    if (
      e.health.current > 0 &&
      (b.heardTargetId ?? 0) <= 1 &&
      b.grabUntil > sys.world.tick &&
      (b.special === 'pounce' || b.special === 'pin' || b.alphaType === 'leaper')
    )
      return true;
  }
  return false;
}
export function playerSpeedScale(sys: SpecialsContext): number {
  for (const e of sys.active) {
    const b = e.infected!;
    if (
      e.health.current > 0 &&
      (b.heardTargetId ?? 0) <= 1 &&
      b.grabUntil > sys.world.tick &&
      (b.special === 'grab' || b.special === 'cling' || b.special === 'combo-grab')
    )
      return 0.5;
  }
  return 1;
}
