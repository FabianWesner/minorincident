/**
 * Special moves (alpha, animal and mega moves): start, per-tick update, hit/finish/cancel, pins and the player
 * slow-down they cause.
 */
import { megaAlpha } from '../../../data/megaAlpha';
import { resetResponse } from '../../locomotion/MotionResponse';
import { infectedSpecialMoves, infectedSpecialRecoveryTicks, type InfectedSpecialMove } from '../../../data/infected';
import { Status } from '../../combat/Status';
import type { EntitySnapshot } from '../../world/types';
import { alphaTypes } from '../../../data/alphaTypes';
import {
  resolvePhysical,
  resolveFlockDive,
  megaSpecialClear,
  releaseMegaGrab,
  resolveMegaGrab,
  resolveAlphaHumanGrab,
  physicalPropVisible,
} from './physical';
import { hearingTurnRadS } from './constants';
import type { InfectedSystem } from './InfectedSystem';

type SpecialTarget = { id: number; x: number; z: number };
type SpecialArea = { x: number; z: number; radius: number; dx: number; dz: number };
type SpecialTiming = { windup: number; cooldown: number };
type InfectedBrain = NonNullable<EntitySnapshot['infected']>;

/** The move resolver chooses a visible/last-seen target. This copies and locks its position. */
export function startSpecial(
  sys: InfectedSystem,
  sourceId: number,
  move: InfectedSpecialMove,
  target: SpecialTarget,
  area: SpecialArea,
  follower = false,
): boolean {
  const e = sys.world.entities.get(sourceId),
    b = e?.infected,
    timing: SpecialTiming =
      e?.infected?.pursuit && move in megaAlpha.moves ? megaAlpha.moves[move as keyof typeof megaAlpha.moves] : infectedSpecialMoves[move],
    tick = sys.world.tick;
  if (!e || !b || !specialReady(e, b, move, timing, tick, target, area)) return false;
  const megaCloseGrab = !!b.pursuit && move === 'alpha.grab-throw' && Math.hypot(target.x - e.transform.x, target.z - e.transform.z) <= 2.5;
  const rageSupport =
    !!b.pursuit && !megaCloseGrab && ['alpha.grab-throw', 'alpha.barrage', 'alpha.living-missile', 'alpha.roar'].includes(move);
  const extendedMove = !!b.pursuit && (move === 'alpha.charge' || move === 'alpha.pounce');
  if (!megaMoveInRange(sys, e, b, move, target, rageSupport, extendedMove)) return false;
  if (e.archetype === 'infected.alpha' && !alphaMayStart(sys, e, b, move, tick)) return false;
  if (!follower) target = leadMovingTarget(sys, e, target, timing.windup);
  if (rageSupport && (move === 'alpha.grab-throw' || move === 'alpha.living-missile')) {
    const dx = target.x - e.transform.x,
      dz = target.z - e.transform.z,
      length = Math.hypot(dx, dz) || 1;
    area = { ...area, dx: dx / length, dz: dz / length };
  }
  let members: EntitySnapshot[] | undefined;
  if (!follower && (move === 'zebra.stampede' || move === 'flamingo.dive')) {
    members = gatherHerd(sys, e, move, timing, tick);
    if (members.length < (move === 'zebra.stampede' ? 2 : 3)) return false;
  }
  const attackId = sys.nextAttackId(),
    activeTick = tick + timing.windup;
  b.attackId = attackId;
  area = lockSpecialFacing(e, b, move, area);
  let destination: { x: number; z: number } | undefined;
  if (!follower && closeMoves.includes(move)) ({ area, destination } = aimCloseMove(e, move, target));
  if (b.pursuit && !rageSupport) area = aimMegaMove(e, move, target);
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
    ...(megaCloseGrab ? { megaCloseGrab: true as const } : {}),
    ...(destination ? { destination } : {}),
  };
  announceSpecial(sys, e, move, timing, rageSupport, target, area);
  if (members) startHerdFollowers(sys, e, members, move, target, area);
  return true;
}

/** Cooldowns, stuns, the alpha's move list and finite inputs: may this body start `move` at all? */
function specialReady(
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
  if (b.pursuit && tick < (b.alphaSpecialStarted ?? -Infinity) + 180) return false;
  if (e.archetype === 'infected.alpha' && !b.pursuit && b.alphaType && !alphaTypes[b.alphaType].moves.includes(move)) return false;
  return [target.x, target.z, area.x, area.z, area.radius, area.dx, area.dz].every(Number.isFinite) && !(area.radius < 0);
}

/** The mega alpha (pursuit) only uses its own moves, within the move's range and from clear ground. */
function megaMoveInRange(
  sys: InfectedSystem,
  e: EntitySnapshot,
  b: InfectedBrain,
  move: InfectedSpecialMove,
  target: SpecialTarget,
  rageSupport: boolean,
  extendedMove: boolean,
): boolean {
  if (!b.pursuit) return true;
  const specialRange =
    move === 'alpha.roar'
      ? Infinity
      : rageSupport
        ? 35
        : extendedMove
          ? megaAlpha.moves[move as 'alpha.charge' | 'alpha.pounce'].range
          : megaAlpha.closeM;
  return (
    move in megaAlpha.moves &&
    !(Math.hypot(target.x - e.transform.x, target.z - e.transform.z) > specialRange) &&
    (rageSupport || extendedMove ? sys.infectedNav.clear(e.transform.x, e.transform.z, e.combat!.radius) : megaSpecialClear(sys, e))
  );
}

/** Alphas start in the player's view (the mega roar excepted) and at most two alpha specials start per second. */
function alphaMayStart(sys: InfectedSystem, e: EntitySnapshot, b: InfectedBrain, move: InfectedSpecialMove, tick: number): boolean {
  if (!(b.pursuit && move === 'alpha.roar') && !sys.director.inPlayerView(e.transform, 32)) return false;
  let starts = 0;
  for (const other of sys.world.entities.iterate())
    if ((other.infected?.alphaSpecialStarted ?? -Infinity) > tick - 60 && ++starts >= 2) return false;
  return true;
}

/** A visible moving victim standing on the target point is led by its velocity over the windup. */
function leadMovingTarget(sys: InfectedSystem, e: EntitySnapshot, target: SpecialTarget, windup: number): SpecialTarget {
  const victim = sys.world.entities.get(target.id),
    velocity = victim?.survivor?.velocity ?? victim?.motion?.velocity;
  if (
    velocity &&
    victim &&
    !victim.hidden &&
    Math.hypot(target.x - victim.transform.x, target.z - victim.transform.z) < 0.05 &&
    sys.world.combat!.query.visible(e.transform, victim.transform)
  )
    return { id: target.id, x: target.x + (velocity.x * windup) / 60, z: target.z + (velocity.z * windup) / 60 };
  return target;
}

/** Ready, visible herd mates near the leader that join a stampede or dive (leader first). */
function gatherHerd(
  sys: InfectedSystem,
  e: EntitySnapshot,
  move: InfectedSpecialMove,
  timing: SpecialTiming,
  tick: number,
): EntitySnapshot[] {
  const limit = move === 'zebra.stampede' ? 4 : 8;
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
      Math.hypot(other.transform.x - e.transform.x, other.transform.z - e.transform.z) > 12 ||
      !sys.world.combat!.query.visible(e.transform, other.transform) ||
      !physicalPropVisible(sys, e.transform, other.transform)
    )
      continue;
    members.push(other);
    if (members.length === limit) break;
  }
  return members;
}

/** Roars and the human grab centre on the alpha; throws, barrages and roars lock the facing direction. */
function lockSpecialFacing(e: EntitySnapshot, b: InfectedBrain, move: InfectedSpecialMove, area: SpecialArea): SpecialArea {
  if (move === 'alpha.roar' || move === 'alpha.grab-human')
    area = {
      ...area,
      x: e.transform.x,
      z: e.transform.z,
      radius: move === 'alpha.grab-human' ? 2.5 : b.pursuit ? 30 : b.alphaType === 'screamer' ? 8 : 18,
    };
  if (
    move === 'alpha.grab-throw' ||
    move === 'alpha.living-missile' ||
    move === 'alpha.barrage' ||
    move === 'alpha.grab-human' ||
    move === 'gorilla.grab-throw' ||
    move === 'alpha.roar'
  ) {
    if (e.locomotion) resetResponse(e.locomotion);
    b.dx = area.dx;
    b.dz = area.dz;
  }
  return area;
}

/** Moves whose hit area starts at the body and points at the target. */
const closeMoves: readonly InfectedSpecialMove[] = [
  'zebra.kick',
  'zebra.stampede',
  'flamingo.dive',
  'alpha.charge',
  'alpha.ground-slam',
  'alpha.pounce',
  'alpha.shield-bash',
  'lion.pounce',
  'lion.flank',
  'gorilla.pound',
  'gorilla.roar',
  'elephant.charge',
  'elephant.swipe',
  'gorilla.grab-throw',
];
/** Hit radius per close move (metres); any other close move uses 1. */
const closeMoveRadius: Partial<Record<InfectedSpecialMove, number>> = {
  'zebra.kick': 2,
  'zebra.stampede': 0.75,
  'flamingo.dive': 3,
  'elephant.charge': 1.75,
  'elephant.swipe': 3,
  'gorilla.pound': 5,
  'gorilla.roar': 20,
  'alpha.ground-slam': 4,
  'alpha.shield-bash': 2.5,
};

/** A close move's hit area and facing; a zebra kicks backwards, a flamingo dives onto the target, a lion flanks. */
function aimCloseMove(
  e: EntitySnapshot,
  move: InfectedSpecialMove,
  target: SpecialTarget,
): { area: SpecialArea; destination?: { x: number; z: number } } {
  const dx = target.x - e.transform.x,
    dz = target.z - e.transform.z,
    length = Math.hypot(dx, dz);
  const area: SpecialArea = {
    x: e.transform.x,
    z: e.transform.z,
    radius: closeMoveRadius[move] ?? 1,
    dx: length > 0.001 ? dx / length : Math.cos(e.transform.yaw),
    dz: length > 0.001 ? dz / length : -Math.sin(e.transform.yaw),
  };
  let destination: { x: number; z: number } | undefined;
  if (move === 'zebra.kick') {
    area.dx = -Math.cos(e.transform.yaw);
    area.dz = Math.sin(e.transform.yaw);
  }
  if (move === 'flamingo.dive') {
    area.x = target.x;
    area.z = target.z;
  }
  if (move === 'lion.flank') destination = flankDestination(e, target, area, length);
  if (e.locomotion) resetResponse(e.locomotion);
  if (move !== 'zebra.kick') e.transform.yaw = -Math.atan2(area.dz, area.dx);
  return { area, destination };
}

/** A lion flank ends at the visible target's side: a deterministic 75 degree approach offset. Re-aims `area`. */
function flankDestination(e: EntitySnapshot, target: SpecialTarget, area: SpecialArea, length: number): { x: number; z: number } {
  const side = e.id % 2 ? 1 : -1,
    r = Math.min(6, Math.max(2, length));
  const destination = {
    x: target.x - area.dx * r * Math.cos((Math.PI * 5) / 12) - area.dz * side * r * Math.sin((Math.PI * 5) / 12),
    z: target.z - area.dz * r * Math.cos((Math.PI * 5) / 12) + area.dx * side * r * Math.sin((Math.PI * 5) / 12),
  };
  const fx = destination.x - area.x,
    fz = destination.z - area.z,
    d = Math.hypot(fx, fz);
  area.dx = fx / (d || 1);
  area.dz = fz / (d || 1);
  return destination;
}

/** The mega alpha's own moves use its tuned radius, aimed straight at the target. */
function aimMegaMove(e: EntitySnapshot, move: InfectedSpecialMove, target: SpecialTarget): SpecialArea {
  const tune = megaAlpha.moves[move as keyof typeof megaAlpha.moves];
  const dx = target.x - e.transform.x,
    dz = target.z - e.transform.z,
    length = Math.hypot(dx, dz);
  const area = { x: e.transform.x, z: e.transform.z, radius: tune.radius, dx: dx / (length || 1), dz: dz / (length || 1) };
  e.transform.yaw = -Math.atan2(area.dz, area.dx);
  return area;
}

/** Marks the start, picks up a throwable prop for throw moves and emits the telegraph. */
function announceSpecial(
  sys: InfectedSystem,
  e: EntitySnapshot,
  move: InfectedSpecialMove,
  timing: SpecialTiming,
  rageSupport: boolean,
  target: SpecialTarget,
  area: SpecialArea,
): void {
  const b = e.infected!,
    special = b.specialAttack!,
    tick = special.startTick;
  if (e.archetype === 'infected.alpha') b.alphaSpecialStarted = tick;
  if (
    ((!b.pursuit || rageSupport) && move === 'alpha.grab-throw') ||
    move === 'alpha.living-missile' ||
    move === 'alpha.barrage' ||
    move === 'gorilla.grab-throw'
  )
    sys.props.pickupSpecial(e, special, b.pursuit ? 3 : rageSupport ? 6 : undefined);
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
function startHerdFollowers(
  sys: InfectedSystem,
  e: EntitySnapshot,
  members: EntitySnapshot[],
  move: InfectedSpecialMove,
  target: SpecialTarget,
  area: SpecialArea,
): void {
  const ids = members.map(member => member.id);
  Object.assign(e.infected!.specialAttack!, { members: ids, leaderId: e.id });
  for (const member of members.slice(1)) {
    const memberArea = move === 'flamingo.dive' ? area : { ...area, x: member.transform.x, z: member.transform.z };
    startSpecial(sys, member.id, move, target, memberArea, true);
    Object.assign(member.infected!.specialAttack!, { members: ids, leaderId: e.id });
    if (member.locomotion) resetResponse(member.locomotion);
    member.transform.yaw = -Math.atan2(area.dz, area.dx);
  }
}
export function tryZooSpecial(sys: InfectedSystem, e: EntitySnapshot, target: EntitySnapshot): boolean {
  if (
    e.archetype !== 'infected.lion' &&
    e.archetype !== 'infected.gorilla' &&
    e.archetype !== 'infected.elephant' &&
    e.archetype !== 'infected.zebra' &&
    e.archetype !== 'infected.flamingo'
  )
    return false;
  const distance = Math.hypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z);
  if (!sys.hearing.tracks(e, target.transform)) return false;
  const rear =
    (target.transform.x - e.transform.x) * -Math.cos(e.transform.yaw) + (target.transform.z - e.transform.z) * Math.sin(e.transform.yaw) >=
    distance * Math.SQRT1_2;
  const moves: InfectedSpecialMove[] =
    e.archetype === 'infected.zebra'
      ? distance <= 2 && rear
        ? ['zebra.kick', 'zebra.stampede']
        : distance <= 15
          ? ['zebra.stampede']
          : []
      : e.archetype === 'infected.flamingo'
        ? distance <= 12
          ? ['flamingo.dive']
          : []
        : e.archetype === 'infected.lion'
          ? distance <= 8
            ? ['lion.pounce', 'lion.flank']
            : distance <= 14
              ? ['lion.flank']
              : []
          : e.archetype === 'infected.elephant'
            ? distance <= 3
              ? ['elephant.swipe', 'elephant.charge']
              : distance <= 16
                ? ['elephant.charge']
                : []
            : distance <= 5
              ? ['gorilla.grab-throw', 'gorilla.pound', 'gorilla.roar']
              : distance <= 15
                ? ['gorilla.grab-throw', 'gorilla.roar']
                : [];
  for (const move of moves)
    if (
      (move !== 'gorilla.grab-throw' || !!sys.props.nearestObject(e, 3)) &&
      (move !== 'lion.flank' || sys.hearing.sees(e, target.transform)) &&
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
/** Active resolvers call this before each target effect, never during the windup. */
export function specialHit(sys: InfectedSystem, sourceId: number, targetId: number): boolean {
  const a = sys.world.entities.get(sourceId)?.infected?.specialAttack;
  if (!a || a.stage !== 'active' || a.hitIds.includes(targetId)) return false;
  a.hitIds.push(targetId);
  return true;
}
export function finishSpecial(sys: InfectedSystem, sourceId: number): boolean {
  const e = sys.world.entities.get(sourceId),
    b = e?.infected,
    a = b?.specialAttack;
  if (!e || !b || !a || a.stage !== 'active') return false;
  sys.props.settleSpecial(a);
  if (a.move === 'lion.pounce' || a.move === 'alpha.pounce')
    e.transform.y = (sys.world.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) + 0.7;
  if (e.locomotion) resetResponse(e.locomotion);
  a.stage = 'recovery';
  a.recoveryUntil = Math.max(
    sys.world.tick + (b.pursuit ? megaAlpha.recoveryTicks : b.alphaType ? 48 : infectedSpecialRecoveryTicks),
    a.obstructionUntil ?? 0,
  );
  b.specialRecoveryUntil = a.recoveryUntil;
  e.combat!.attacking = false;
  sys.world.events.emit({
    type: 'infected.special',
    tick: sys.world.tick,
    sourceId,
    move: a.move,
    attackId: a.attackId,
    stage: 'recovery',
  });
  return true;
}
export function cancelSpecial(sys: InfectedSystem, sourceId: number): void {
  const e = sys.world.entities.get(sourceId),
    b = e?.infected,
    a = b?.specialAttack;
  if (
    a &&
    sys.world.scenario === 'L10' &&
    sys.world.missions?.state.states['l10-overpass-mega-staged'] &&
    sys.world.missions.state.counters['l10-overpass-mega-attack'] === a.attackId &&
    a.move === 'alpha.grab-throw'
  )
    return;
  if (!e || !b || !a) return;
  if (b.pursuit || a.stage === 'active') (b.specialCooldowns ??= {})[a.move] = a.cooldownExpiry;
  releaseMegaGrab(sys, a);
  sys.props.settleSpecial(a);
  if (a.move === 'lion.pounce' || a.move === 'alpha.pounce')
    e.transform.y = (sys.world.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) + 0.7;
  b.specialRecoveryUntil = Math.max(
    b.specialRecoveryUntil ?? 0,
    sys.world.tick + (b.pursuit ? megaAlpha.recoveryTicks : b.alphaType ? 48 : infectedSpecialRecoveryTicks),
  );
  sys.world.events.emit({
    type: 'infected.special',
    tick: sys.world.tick,
    sourceId,
    move: a.move,
    attackId: a.attackId,
    stage: 'cancelled',
  });
  if (b.alphaType && e.health.current > 0) {
    a.stage = 'recovery';
    a.recoveryUntil = b.specialRecoveryUntil;
  } else delete b.specialAttack;
  e.combat!.attacking = false;
}
export function updateSpecial(sys: InfectedSystem, e: EntitySnapshot): boolean {
  const b = e.infected!,
    a = b.specialAttack,
    tick = sys.world.tick;
  if (!a) return tick < (b.specialRecoveryUntil ?? 0);
  const authoredOverpassThrow =
    sys.world.scenario === 'L10' &&
    sys.world.missions?.state.states['l10-overpass-mega-staged'] &&
    sys.world.missions.state.counters['l10-overpass-mega-attack'] === a.attackId &&
    b.pursuit &&
    a.move === 'alpha.grab-throw' &&
    a.stage !== 'recovery';
  if (
    a.stage === 'telegraph' &&
    (a.move === 'alpha.grab-throw' || a.move === 'alpha.grab-human' || a.move === 'gorilla.grab-throw' || a.move === 'alpha.roar')
  ) {
    const yaw = -Math.atan2(a.area.dz, a.area.dx),
      delta = Math.atan2(Math.sin(yaw - e.transform.yaw), Math.cos(yaw - e.transform.yaw));
    e.transform.yaw += Math.max(-hearingTurnRadS / 60, Math.min(hearingTurnRadS / 60, delta));
  }
  if (a.pickup) sys.props.holdSpecial(e, a);
  if (a.stage === 'telegraph' && Status.stunned(e, tick) && !authoredOverpassThrow) {
    cancelSpecial(sys, e.id);
    return true;
  }
  if (a.stage === 'telegraph' && tick >= a.activeTick) {
    if (Status.stunned(e, tick) && !authoredOverpassThrow) {
      cancelSpecial(sys, e.id);
      return true;
    }
    a.stage = 'active';
    (b.specialCooldowns ??= {})[a.move] = a.cooldownExpiry;
    if (b.pursuit && (a.move === 'alpha.grab-throw' || a.move === 'alpha.living-missile')) {
      b.specialCooldowns['alpha.grab-throw'] = a.cooldownExpiry;
      b.specialCooldowns['alpha.living-missile'] = a.cooldownExpiry;
    }
    sys.world.events.emit({ type: 'infected.special', tick, sourceId: e.id, move: a.move, attackId: a.attackId, stage: 'active' });
  }
  const rageSupport =
    !!b.pursuit && !a.megaCloseGrab && ['alpha.grab-throw', 'alpha.barrage', 'alpha.living-missile', 'alpha.roar'].includes(a.move);
  if (
    (b.pursuit &&
      a.stage !== 'recovery' &&
      ((Status.stunned(e, tick) && !authoredOverpassThrow) || (!rageSupport && !megaSpecialClear(sys, e)))) ||
    (a.stage === 'active' && e.archetype === 'infected.alpha' && Status.stunned(e, tick) && !authoredOverpassThrow)
  ) {
    cancelSpecial(sys, e.id);
    return true;
  }
  if (b.pursuit && a.move === 'alpha.grab-throw' && !rageSupport) resolveMegaGrab(sys, e);
  else if (a.move === 'alpha.grab-human') resolveAlphaHumanGrab(sys, e);
  else sys.alphaSupport.update(e);
  if (a.stage === 'active' && a.move === 'flamingo.dive') resolveFlockDive(sys, e);
  if (a.stage === 'recovery' && tick >= a.recoveryUntil) {
    sys.world.events.emit({ type: 'infected.special', tick, sourceId: e.id, move: a.move, attackId: a.attackId, stage: 'expiry' });
    delete b.specialAttack;
    return false;
  }
  if (
    a.stage === 'active' &&
    [
      'alpha.charge',
      'alpha.ground-slam',
      'alpha.pounce',
      'alpha.shield-bash',
      'lion.pounce',
      'lion.flank',
      'gorilla.pound',
      'elephant.charge',
      'elephant.swipe',
      'zebra.kick',
      'zebra.stampede',
    ].includes(a.move)
  )
    resolvePhysical(sys, e);
  return true;
}
export function releasePin(sys: InfectedSystem, source: EntitySnapshot): void {
  const b = source.infected!,
    target = sys.world.entities.get(b.heardTargetId || 1),
    until = b.grabUntil;
  b.grabUntil = 0;
  if (b.arenaBoss?.arena === 'lion' && until > sys.world.tick) {
    const recoveryUntil = sys.world.tick + 90;
    b.arenaBoss.exposedUntil = recoveryUntil;
    b.arenaBoss.readyAt = Math.max(b.arenaBoss.readyAt, recoveryUntil);
    if (b.specialAttack) {
      b.specialAttack.stage = 'recovery';
      b.specialAttack.recoveryUntil = recoveryUntil;
    }
  }
  if (
    (source.archetype !== 'infected.lion' && source.archetype !== 'infected.lioness' && b.alphaType !== 'leaper') ||
    until <= sys.world.tick ||
    !target
  )
    return;
  if (target.civilian?.knockedUntil === until) target.civilian.knockedUntil = sys.world.tick;
  if (target.escort?.knockedUntil === until) target.escort.knockedUntil = sys.world.tick;
  if (target.survivor?.knockdown?.until === until) delete target.survivor.knockdown;
  if (target.combat?.staggerUntil === until) target.combat.staggerUntil = sys.world.tick;
  if (target.combat?.reaction?.until === until) delete target.combat.reaction;
}
export function playerPinned(sys: InfectedSystem): boolean {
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
/** L8 lion pins accept discrete struggle presses even while knockdown blocks attacks. */
export function struggleLion(sys: InfectedSystem, pressed: boolean): boolean {
  const lion = sys.active.find(
    e =>
      e.health.current > 0 &&
      e.infected?.arenaBoss?.arena === 'lion' &&
      e.infected.grabUntil > sys.world.tick &&
      (e.infected.heardTargetId ?? 0) <= 1,
  );
  if (!lion) return false;
  if (pressed && ++lion.infected!.grabHits >= 2) releasePin(sys, lion);
  return true;
}
export function playerSpeedScale(sys: InfectedSystem): number {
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
