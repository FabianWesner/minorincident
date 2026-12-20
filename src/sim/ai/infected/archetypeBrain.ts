/**
 * Archetype brain: alphas, heavies, animals and other non-human infected. Picks a target, chases it through `seek`,
 * and starts strikes and special moves.
 * Context (`ArchetypeBrainContext`): alphaSupport, barricades, hearing, hooks, infectedNav, nextAttackId, props, rng,
 * rules, world; plus what awareness.ts, bodies.ts, melee.ts, routing.ts, specials.ts need.
 */
import { draw } from '../../../core/Rng';
import { agentOf, keyed } from '../../world/AgentKeys';
import { onBeat } from '../../../core/agent';
import { moveAgent } from '../../locomotion/AgentMotion';
import {
  infectedSpecialMoves,
  infectedDef,
  infectedTraits,
  type InfectedSpecialMoveDef,
  type InfectedSpecialMove,
  dogTuning,
} from '../../../data/infected';
import { ticks } from '../../../core/maths';
import { Status } from '../../status/Status';
import { lureProtected } from '../../status/behaviour';
import { combatHeightReachable } from '../../targeting/height';
import type { EntitySnapshot } from '../../world/types';
import { alphaTypes, untypedAlphaMoves } from '../../../data/alphaTypes';
import type { InfectedState } from '../types';
import { alert, alerted, seesPlayer, type AwarenessContext } from './awareness';
import {
  victimOf,
  windup,
  revivable,
  strikeRange,
  lungeStartRange,
  lungeRangeM,
  resolve,
  attackVictim,
  nativeCivilianContact,
  type MeleeContext,
} from './melee';
import { archetypeRetarget } from './targetChoice';
import { place, type BodiesContext } from './bodies';
import { distanceAtActive, startSpecial, tryAnimalSpecial, type SpecialsContext } from './specials';
import { seek, type RoutingContext } from './routing';
import { coverChase } from './cover';
import { hearingReactionTicks, hearingTurnRadS } from './constants';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot, dCos, dSin, dAtan2 } from '../../../core/deterministicMath';
import { oneHanded } from '../../body/bodyState';

export type ArchetypeBrainContext = Pick<
  InfectedSystem,
  'alphaSupport' | 'barricades' | 'hearing' | 'hooks' | 'infectedNav' | 'nextAttackId' | 'props' | 'rules' | 'world'
> &
  AwarenessContext &
  BodiesContext &
  MeleeContext &
  RoutingContext &
  SpecialsContext;

/** Phase 7 (archetype brains): hearing, smoke, lures, clings, then the idle/wander → alerted → chase/attack state machine. */
/** Stop point short of a lure (scratch, written before each read). */
const lureTarget = { x: 0, z: 0 };
export function updateArchetype(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState): void {
  // A turning civilian keeps their id and positive health. The assignment would override
  // the loss of the heard target below, even after the civilian has joined the infected.
  if (b.pressureTarget && sys.world.tick < b.pressureTarget.until) {
    const target = sys.world.entities.get(b.pressureTarget.id);
    if (target?.infection || target?.infected) delete b.pressureTarget;
  }
  if (b.heardTargetId && !sys.hearing.humans.get(b.heardTargetId)) {
    b.heardTargetId = 0;
    b.grabUntil = 0;
    b.state = 'idle';
    e.combat!.attacking = false;
  }
  archetypeRetarget(sys, e, b);
  const player = victimOf(sys, e);
  releaseOutrunChaser(sys, e, b, player);
  senseSmokeAndHearing(sys, e, b, player);
  coverChase(sys, e, b, player);
  if (sys.world.debug.inspectionGhost && b.targetId <= 1 && !['idle', 'wander', 'migration'].includes(b.state)) {
    b.state = 'idle';
    b.grabUntil = 0;
    e.combat!.attacking = false;
  }
  if (followLure(sys, e, b)) return;
  if (
    b.grabUntil > sys.world.tick &&
    ((b.special === 'grab' && b.grabHits >= 3) ||
      (b.special === 'cling' && dHypot(player.transform.x - b.grabX, player.transform.z - b.grabZ) >= 3))
  )
    b.grabUntil = 0;
  const dx = player.transform.x - e.transform.x,
    dz = player.transform.z - e.transform.z,
    distance = dHypot(dx, dz);
  if (updateCling(sys, e, b, player, distance)) return;
  if (b.state === 'idle' || b.state === 'wander') return idleOrWander(sys, e, b, player);
  if (b.state === 'migration') return;
  if (b.state === 'attracted') return investigateNoise(sys, e, b);
  if (b.state === 'alerted') {
    if (b.heardTargetId) turnToward(e, victimOf(sys, e).transform);
    if (sys.world.tick >= b.until) b.state = 'chase';
    else return;
  }
  if (Status.stunned(e, sys.world.tick)) {
    b.state = 'stagger';
    return;
  }
  if (b.state === 'stagger') b.state = 'chase';
  if (b.state === 'attack') return updateAttack(sys, e, b, player);
  if (b.state === 'chase') chase(sys, e, b, player, dx, dz, distance);
}

/** A body that heard a noise (`reactions` noise answer) walks to the heard point until `until`, then idles there. */
function investigateNoise(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState): void {
  const at = b.investigate;
  if (at && sys.world.tick < b.until) {
    if (!Status.stunned(e, sys.world.tick) && dHypot(e.transform.x - at.x, e.transform.z - at.z) > 1.5) seek(sys, e, at);
    place(sys, e);
    return;
  }
  delete b.investigate;
  b.state = 'idle';
}

/** A region chaser the courier has outrun (and nobody pressures) goes back to wandering. */
function releaseOutrunChaser(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState, player: EntitySnapshot): void {
  if (
    b.encounterRegion &&
    !sys.world.systems.infected!.holdsTargeting(e.id, 'outrun') &&
    b.state === 'chase' &&
    player.id === 1 &&
    !(b.pressureTarget?.id === 1 && sys.world.tick < b.pressureTarget.until) &&
    player.transform.x - e.transform.x > sys.world.rules.infected.outrunGapM &&
    !sys.hearing.tracks(e, player.transform, 1)
  ) {
    b.heardTargetId = 0;
    delete b.pressureTarget;
    delete b.investigate;
    b.state = 'wander';
    b.until = sys.world.tick + 120;
    wanderDirection(e, b);
    e.combat!.attacking = false;
  }
}

/** Smoke between body and victim drops the target; otherwise an idle body reacts to the closest heard human. */
function senseSmokeAndHearing(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState, player: EntitySnapshot): void {
  // Smoke also cancels a windup or hearing reaction already in progress.
  const smoked = !sys.world.systems.infected!.holdsTargeting(e.id, 'smoke') && sys.world.systems.combat!.effects.smokeBlocks(e.transform, player.transform);
  if (smoked && (b.state === 'chase' || b.state === 'attack' || b.state === 'alerted')) {
    b.state = 'wander';
    b.until = sys.world.tick + 90;
    e.combat!.attacking = false;
    b.grabUntil = 0;
    wanderDirection(e, b);
    sys.world.events.emit({ type: 'ai.lostTarget', tick: sys.world.tick, sourceId: e.id, targetId: player.id, cause: 'smoke' });
  }
  if (!smoked && (b.state === 'idle' || b.state === 'wander') && !Status.stunned(e, sys.world.tick) && !e.emerging) {
    const heard = sys.hearing.closestHeard(e);
    if (heard && !(heard.id === 1 && seesPlayer(sys, e, player))) {
      b.heardTargetId = heard.id;
      b.state = 'alerted';
      const alpha = !!infectedTraits(e.archetype)?.alpha;
      b.until = sys.world.tick + (alpha ? 36 : hearingReactionTicks);
      if (alpha) roarTelegraph(sys, e);
      alerted(sys, e, heard.id, 'hearing');
    }
  }
}

/** A live noise lure pulls the body to a stop just short of it. Returns true when the lure owns this tick. */
function followLure(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState): boolean {
  const lure = e.noiseTarget && sys.world.tick < e.noiseTarget.until ? sys.world.entities.get(e.noiseTarget.id) : undefined;
  if (!lure || b.state === 'migration') return false;
  if (lure.companion ? lureProtected(e, sys.world.tick) : Status.stunned(e, sys.world.tick)) return false;
  b.state = 'chase';
  e.combat!.attacking = false;
  const dx = e.transform.x - lure.transform.x,
    dz = e.transform.z - lure.transform.z,
    distance = dHypot(dx, dz);
  const stop = (lure.combat?.radius ?? 0.6) + sys.infectedNav.clearance + sys.infectedNav.cellSize;
  if (distance > stop + 0.5) {
    lureTarget.x = lure.transform.x + (dx / distance) * stop;
    lureTarget.z = lure.transform.z + (dz / distance) * stop;
    seek(sys, e, lureTarget);
  }
  if (lure.companion && infectedTraits(e.archetype)?.dogLook) biteCorgi(sys, e, b, lure, distance);
  place(sys, e);
  return true;
}

/**
 * PO 12-17 (corgi vs dogs): the corgi fighting an infected dog is its lure, and the dog bites it at its own cadence: the
 * pounce windup (attack pose), then the bite while still in reach. The corgi is immortal (npc/companionDogFight.ts:
 * `Companion.bitten`: a yelp and a knock back); the bite cycle lives in `cooldown` (start = cooldown - interval).
 */
function biteCorgi(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState, corgi: EntitySnapshot, distance: number): void {
  const def = infectedDef(e.archetype),
    tick = sys.world.tick,
    interval = ticks(def.attackInterval ?? def.windup + 1),
    windupTicks = ticks(def.windup),
    reach = def.range + 0.4;
  turnToward(e, corgi.transform);
  const started = b.cooldown - interval;
  if (tick >= b.cooldown && distance <= reach && combatHeightReachable(e, corgi)) {
    b.cooldown = tick + interval;
    b.attackId = sys.nextAttackId();
    e.combat!.attacking = true;
    return;
  }
  if (tick < started + windupTicks) {
    e.combat!.attacking = true;
    return;
  }
  if (tick !== started + windupTicks || distance > reach) return;
  sys.world.events.emit({
    type: 'infected.attack',
    tick,
    sourceId: e.id,
    attackId: b.attackId,
    targetId: corgi.id,
    special: b.special,
    amount: 0,
  });
  sys.world.systems.npcs?.companion.bitten(corgi, e);
}

/** A perched clinger drops when the victim comes close; a clinging one rides the victim. True ends the tick. */
function updateCling(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState, player: EntitySnapshot, distance: number): boolean {
  if (b.special === 'cling' && b.hidden) {
    if (distance > 5 || sys.world.debug.inspectionGhost) return true;
    b.hidden = false;
    b.perched = false;
    if (!b.heardTargetId) b.state = 'chase';
    e.transform.y = 0.7;
  }
  if (b.grabUntil > sys.world.tick && b.special === 'cling') {
    if (sys.world.tick >= b.grabNextTick) {
      attackVictim(sys, e, 3);
      b.grabNextTick += 60;
    }
    e.transform.x = player.transform.x;
    e.transform.y = player.transform.y + 0.3;
    e.transform.z = player.transform.z;
    place(sys, e);
    return true;
  }
  return false;
}

/** Idle bodies start a short wander on a staggered four-second beat; both notice a visible player. */
function idleOrWander(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState, player: EntitySnapshot): void {
  if (!sys.world.debug.inspectionGhost && seesPlayer(sys, e, player)) alert(sys, e);
  if (b.state === 'wander') {
    moveAgent(e, (b.dx * b.speed) / 2, (b.dz * b.speed) / 2, sys.infectedNav, sys.world.tick);
    place(sys, e);
    if (sys.world.tick >= b.until) b.state = 'idle';
  } else if (sys.world.tick >= 240 && onBeat(keyed(e), sys.world.tick, 240)) {
    b.state = 'wander';
    b.until = sys.world.tick + 120;
    wanderDirection(e, b);
  }
}

/** Attack state: a lunge tracks a visible player during its windup; a resolved strike chains a combo or cools down. */
function updateAttack(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState, player: EntitySnapshot): void {
  if (
    sys.world.tick < b.until &&
    b.special === 'lunge' &&
    !b.targetId &&
    sys.world.systems.combat!.query.visible(e.transform, player.transform)
  ) {
    seek(sys, e, player.transform);
    place(sys, e);
  }
  if (sys.world.tick >= b.until && resolve(sys, e)) {
    if (b.strike) b.strike.endedAt = sys.world.tick;
    // One arm left: a single one-handed swipe, no combo chain (combat/bodyState).
    if (b.special === 'combo-grab' && b.combo < 2 && !oneHanded(e) && sys.world.tick >= (player.survivor?.knockdown?.until ?? 0)) {
      b.combo++;
      windup(sys, e);
      return;
    }
    const def = infectedDef(e.archetype);
    b.state = 'chase';
    b.cooldown = Math.max(
      b.cooldown,
      sys.world.tick + (def.attackInterval === undefined ? (b.special === 'scream' ? 300 : 60) : ticks(def.attackInterval - def.windup)),
    );
    e.combat!.attacking = false;
  }
}

/** Chase: Alpha/zoo specials, barricade obstacles, then the strike window or the approach (pack pounces flank first). */
export function chase(
  sys: ArchetypeBrainContext,
  e: EntitySnapshot,
  b: InfectedState,
  player: EntitySnapshot,
  dx: number,
  dz: number,
  distance: number,
): void {
  if (nativeCivilianContact(sys, e, player, distance)) return;
  if (
    !sys.world.debug.inspectionGhost &&
    combatHeightReachable(e, player) &&
    (sys.alphaSupport.tryStart(e, player) || tryAnimalSpecial(sys, e, player))
  )
    return;
  if (
    !!infectedTraits(e.archetype)?.alpha &&
    combatHeightReachable(e, player) &&
    !sys.world.debug.inspectionGhost &&
    sys.world.tick >= b.cooldown &&
    sys.world.tick >= (b.specialRecoveryUntil ?? 0) &&
    tryAlphaSpecial(sys, e, b, player, dx, dz, distance)
  )
    return;
  if (attackObstacleInWay(sys, e, player)) return;
  const range = strikeStartRange(sys, e, b, player);
  const packAngle = (b.packIndex * Math.PI) / 2;
  const packReady =
    !b.pack ||
    b.special !== 'pounce' ||
    distance <= strikeRange(sys, e, player) ||
    (-dx * dCos(packAngle) - dz * dSin(packAngle)) / Math.max(0.01, distance) >= 0.85;
  // During the short scripted Mega reveal nobody starts a new swing at the courier; they keep closing in, so pressure resumes right after.
  const revealHold = sys.world.systems.infected!.revealHeld();
  if (
    !revealHold &&
    packReady &&
    distance <= range &&
    combatHeightReachable(e, player) &&
    sys.world.tick >= b.cooldown &&
    sys.world.systems.combat!.query.visible(e.transform, player.transform)
  ) {
    b.combo = 0;
    windup(sys, e);
    return;
  }
  if (b.special === 'pounce' && b.pack && combatHeightReachable(e, player) && (!packReady || distance > 4)) {
    seek(sys, e, { x: player.transform.x + dCos(packAngle) * 3, z: player.transform.z + dSin(packAngle) * 3 });
  } else seek(sys, e, player.transform);
  place(sys, e);
}

/** Starts the first eligible alpha special on a visible player, rotating the start of the eligible list every two seconds. */
function tryAlphaSpecial(
  sys: ArchetypeBrainContext,
  e: EntitySnapshot,
  b: InfectedState,
  player: EntitySnapshot,
  dx: number,
  dz: number,
  distance: number,
): boolean {
  const authored = sys.world.systems.infected!.prepareAlphaSpecial(e.id, player.id);
  if (authored !== undefined) return authored;
  const moves = b.alphaType ? alphaTypes[b.alphaType].moves : untypedAlphaMoves;
  const eligible = moves.filter(move => alphaMoveFits(sys, e, b, move, distance, undefined, player));
  return startAlphaMoves(sys, e, player, dx, dz, distance, eligible);
}
export function startAlphaMoves(sys: ArchetypeBrainContext, e: EntitySnapshot, player: EntitySnapshot,
  dx: number, dz: number, distance: number, eligible: readonly InfectedSpecialMove[]): boolean {
  // Rotate through the available set so a ready special does not starve every other move.
  const offset = Math.floor(sys.world.tick / 120) % Math.max(1, eligible.length);
  const ordered = eligible.length ? [...eligible.slice(offset), ...eligible.slice(0, offset)] : [];
  for (const move of ordered)
    if (
      sys.world.systems.combat!.query.visible(e.transform, player.transform) &&
      startSpecial(
        sys,
        e.id,
        move,
        { id: player.id, x: player.transform.x, z: player.transform.z },
        {
          x: e.transform.x,
          z: e.transform.z,
          // Close moves (and the mega's own moves) re-aim their own area in startSpecial.
          radius: 4,
          dx: dx / Math.max(0.001, distance),
          dz: dz / Math.max(0.001, distance),
        },
      )
    )
      return true;
  return false;
}

/** Off cooldown and in this move's distance band (throws also need an object to throw). */
export function alphaMoveFits(
  sys: ArchetypeBrainContext,
  e: EntitySnapshot,
  b: InfectedState,
  move: InfectedSpecialMove,
  distance: number,
  band = infectedSpecialMoves[move].alphaBand,
  victim?: EntitySnapshot,
): boolean {
  const spec = infectedSpecialMoves[move];
  if (sys.world.tick + spec.windup < (b.specialCooldowns?.[move] ?? 0)) return false;
  // A move that hits around the planted body when it becomes active (slam, bash, human grab) starts only when a walking
  // victim will still stand in its band then; the drawn area stays the body-centred hit area.
  const planted = !spec.travel && (!!spec.strike || spec.resolve === 'human-grab');
  return (
    !!band &&
    (band.above === undefined || distance > band.above) &&
    (band.min === undefined || distance >= band.min) &&
    distance <= band.max &&
    (!planted || !victim || distanceAtActive(e, victim, spec.windup) <= band.max) &&
    (!band.prop || propNear(sys, e, spec.throwProp!))
  );
}

/** Is a prop of the move's throw kind within its pick-up radius? */
function propNear(sys: ArchetypeBrainContext, e: EntitySnapshot, prop: NonNullable<InfectedSpecialMoveDef['throwProp']>): boolean {
  return prop.kind === 'living'
    ? !!sys.props.nearestLiving(e, prop.radiusM)
    : prop.kind === 'light'
      ? !!sys.props.nearestLight(e, prop.radiusM)
      : !!sys.props.nearestObject(e, prop.radiusM);
}

/** A barricade (or a live non-barricade blocker within 2 m) in the way is vaulted, approached or hit. True ends the tick. */
function attackObstacleInWay(sys: ArchetypeBrainContext, e: EntitySnapshot, player: EntitySnapshot): boolean {
  let obstacle = sys.world.systems.barricades?.attackTarget(e, player.transform);
  for (const target of sys.barricades)
    if (
      !obstacle &&
      !target.barricade &&
      target.health.current > 0 &&
      dHypot(e.transform.x - target.transform.x, e.transform.z - target.transform.z) <= 2
    ) {
      obstacle = target;
      break;
    }
  if (!obstacle) return false;
  // Hold at an obstructing brace during cooldown. Seeking an unreachable goal here
  // makes the nearest-cell fallback pull attackers away between their hits.
  if (sys.world.systems.barricades!.vault(e, obstacle)) return true;
  if (!sys.world.systems.barricades!.withinReach(e, obstacle)) {
    seek(sys, e, sys.world.systems.barricades!.approach(e, obstacle));
    place(sys, e);
  } else attackObstacle(sys, e.id, obstacle.id);
  return true;
}

/** Distance at which this body starts its strike or special telegraph. */
function strikeStartRange(sys: ArchetypeBrainContext, e: EntitySnapshot, b: InfectedState, player: EntitySnapshot): number {
  let range = strikeRange(sys, e, player);
  // Crawlers telegraph the grab while closing the last leg; damage still needs the strike distance.
  if (b.special === 'grab') range += b.speed;
  if (b.special === 'lunge') range = lungeStartRange(sys, e, player, lungeRangeM());
  if (b.special === 'aura') range = 3;
  if (b.special === 'charge') range = 8;
  if (b.special === 'pin' && !infectedTraits(e.archetype)?.pinsBySpecial) range = 10;
  if (b.special === 'cling') range = 6;
  if (b.special === 'pounce') range = dogTuning.pounceStartM;
  if (b.special === 'dive') range = 6;
  if (b.special === 'scream') range = 20;
  if (b.special === 'revive' && revivable(sys, e)) range = 20;
  return range;
}
/** Authored Alpha jobs reuse the ordinary, telegraphed E26 strike rather than forcing another type's special. */
export function attackObstacle(sys: ArchetypeBrainContext, sourceId: number, targetId: number): boolean {
  const e = sys.world.entities.get(sourceId),
    b = e?.infected,
    target = sys.world.entities.get(targetId);
  if (
    !e ||
    !b ||
    !target ||
    e.health.current <= 0 ||
    target.health.current <= 0 ||
    (!target.barricade && target.kind !== 'physics-prop' && target.kind !== 'barricade') ||
    b.state === 'attack' ||
    b.specialAttack ||
    sys.world.tick < b.cooldown ||
    sys.world.tick < (b.specialRecoveryUntil ?? 0) ||
    Status.stunned(e, sys.world.tick) ||
    !sys.world.systems.barricades?.withinReach(e, target)
  )
    return false;
  windup(sys, e, target);
  b.targetId = target.id;
  return true;
}
export function wanderDirection(e: EntitySnapshot, b: InfectedState): void {
  const angle = draw(agentOf(e)) * Math.PI * 2;
  b.dx = dCos(angle);
  b.dz = dSin(angle);
}
/** Hearing reactions turn the body toward the source at a capped rate. */
export function turnToward(e: EntitySnapshot, target: { x: number; z: number }): void {
  const yaw = -dAtan2(target.z - e.transform.z, target.x - e.transform.x);
  const delta = dAtan2(dSin(yaw - e.transform.yaw), dCos(yaw - e.transform.yaw));
  e.transform.yaw += Math.max(-hearingTurnRadS / 60, Math.min(hearingTurnRadS / 60, delta));
}
export function roarTelegraph(sys: ArchetypeBrainContext, e: EntitySnapshot): void {
  sys.world.events.emit({
    type: 'telegraph',
    tick: sys.world.tick,
    sourceId: e.id,
    attackId: sys.nextAttackId(),
    special: 'alpha.roar',
    duration: 0.6,
  });
}
