/**
 * Archetype brain: alphas, heavies, animals and other non-human infected. Picks a target, chases it through `seek`,
 * and starts strikes and special moves.
 */
import { moveAgent } from '../../locomotion/AgentMotion';
import { infectedSpecialMoves, infectedDef } from '../../../data/infected';
import { Status } from '../../combat/Status';
import { combatHeightReachable } from '../../combat/height';
import type { EntitySnapshot } from '../../world/types';
import { alphaTypes } from '../../../data/alphaTypes';
import { updateFlock } from '../Flock';
import type { InfectedState } from '../types';
import { alert, alerted, seesPlayer } from './perception';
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
} from './melee';
import { place } from './bodies';
import { startSpecial, tryZooSpecial } from './specials';
import { seek } from './routing';
import { hearingReactionTicks, hearingTurnRadS } from './constants';
import type { InfectedSystem } from './InfectedSystem';

/** Phase 7 (archetype brains): hearing, smoke, lures, clings, then the idle/wander → alerted → chase/attack state machine. */
export function updateArchetype(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState): void {
  if (b.heardTargetId && !sys.hearing.humans.get(b.heardTargetId)) {
    b.heardTargetId = 0;
    b.grabUntil = 0;
    b.state = 'idle';
    e.combat!.attacking = false;
  }
  const player = victimOf(sys, e);
  if (
    sys.world.scenario === 'L10' &&
    b.cureRegion &&
    !b.pursuit &&
    b.state === 'chase' &&
    player.id === 1 &&
    !(b.pressureTarget?.id === 1 && sys.world.tick < b.pressureTarget.until) &&
    player.transform.x - e.transform.x > sys.hearing.rangeM &&
    !sys.hearing.tracks(e, player.transform, 1)
  ) {
    b.heardTargetId = 0;
    delete b.pressureTarget;
    delete b.investigate;
    b.state = 'wander';
    b.until = sys.world.tick + 120;
    wanderDirection(sys, b);
    e.combat!.attacking = false;
  }
  // Smoke also cancels a windup or hearing reaction already in progress.
  const smoked = !b.pursuit && sys.world.combat!.effects.smokeBlocks(e.transform, player.transform);
  if (smoked && (b.state === 'chase' || b.state === 'attack' || b.state === 'alerted')) {
    b.state = 'wander';
    b.until = sys.world.tick + 90;
    e.combat!.attacking = false;
    b.grabUntil = 0;
    wanderDirection(sys, b);
    sys.world.events.emit({ type: 'ai.lostTarget', tick: sys.world.tick, sourceId: e.id, targetId: player.id, cause: 'smoke' });
  }
  if (!smoked && (b.state === 'idle' || b.state === 'wander') && !Status.stunned(e, sys.world.tick) && !e.emerging) {
    const heard = sys.hearing.closestHeard(e);
    if (heard && !(heard.id === 1 && seesPlayer(sys, e, player))) {
      b.heardTargetId = heard.id;
      b.state = 'alerted';
      b.until = sys.world.tick + (e.archetype === 'infected.alpha' ? 36 : hearingReactionTicks);
      if (e.archetype === 'infected.alpha') roarTelegraph(sys, e);
      alerted(sys, e, heard.id, 'hearing');
    }
  }
  if (sys.world.inspectionGhost && b.targetId <= 1 && !['idle', 'wander', 'migration'].includes(b.state)) {
    b.state = 'idle';
    b.grabUntil = 0;
    e.combat!.attacking = false;
  }
  const lure = e.noiseTarget && sys.world.tick < e.noiseTarget.until ? sys.world.entities.get(e.noiseTarget.id) : undefined;
  if (lure && b.state !== 'migration' && !Status.stunned(e, sys.world.tick)) {
    b.state = 'chase';
    e.combat!.attacking = false;
    const dx = e.transform.x - lure.transform.x,
      dz = e.transform.z - lure.transform.z,
      distance = Math.hypot(dx, dz);
    const stop = (lure.combat?.radius ?? 0.6) + sys.infectedNav.clearance + sys.infectedNav.cellSize;
    if (distance > stop + 0.5) {
      sys.lureTarget.x = lure.transform.x + (dx / distance) * stop;
      sys.lureTarget.z = lure.transform.z + (dz / distance) * stop;
      seek(sys, e, sys.lureTarget);
    }
    place(sys, e);
    return;
  }
  if (
    b.grabUntil > sys.world.tick &&
    ((b.special === 'grab' && b.grabHits >= 3) ||
      (b.special === 'cling' && Math.hypot(player.transform.x - b.grabX, player.transform.z - b.grabZ) >= 3))
  )
    b.grabUntil = 0;
  if (b.special === 'dive' && !sys.world.inspectionGhost) {
    updateFlock(e, sys.world.tick, player.transform);
    if (sys.world.tick < b.scatterUntil) {
      b.state = 'scatter';
      return;
    }
    if (b.state === 'scatter') b.state = 'chase';
  }
  const dx = player.transform.x - e.transform.x,
    dz = player.transform.z - e.transform.z,
    distance = Math.hypot(dx, dz);
  if (b.special === 'cling' && b.hidden) {
    if (distance > 5 || sys.world.inspectionGhost) return;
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
    return;
  }
  if (b.state === 'idle' || b.state === 'wander') {
    if (!sys.world.inspectionGhost && seesPlayer(sys, e, player)) alert(sys, e);
    if (b.state === 'wander') {
      moveAgent(e, (b.dx * b.speed) / 2, (b.dz * b.speed) / 2, sys.infectedNav, sys.world.tick);
      place(sys, e);
      if (sys.world.tick >= b.until) b.state = 'idle';
    } else if (sys.world.tick >= 240 && sys.world.tick % 240 === e.id % 240) {
      b.state = 'wander';
      b.until = sys.world.tick + 120;
      wanderDirection(sys, b);
    }
    return;
  }
  if (b.state === 'migration') return;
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
  if (b.state === 'attack') {
    if (
      sys.world.tick < b.until &&
      b.special === 'lunge' &&
      !b.targetId &&
      sys.world.combat!.query.visible(e.transform, player.transform)
    ) {
      seek(sys, e, player.transform);
      place(sys, e);
    }
    if (sys.world.tick >= b.until && resolve(sys, e)) {
      if (b.special === 'combo-grab' && b.combo < 2) {
        b.combo++;
        windup(sys, e);
        return;
      }
      const def = infectedDef(e.archetype);
      b.state = 'chase';
      b.cooldown = Math.max(
        b.cooldown,
        sys.world.tick +
          (def.attackInterval === undefined ? (b.special === 'scream' ? 300 : 60) : Math.round((def.attackInterval - def.windup) * 60)),
      );
      e.combat!.attacking = false;
    }
    return;
  }
  if (b.state === 'chase') chase(sys, e, b, player, dx, dz, distance);
}
/** Chase: Alpha/zoo specials, barricade obstacles, then the strike window or the approach (pack pounces flank first). */
export function chase(
  sys: InfectedSystem,
  e: EntitySnapshot,
  b: InfectedState,
  player: EntitySnapshot,
  dx: number,
  dz: number,
  distance: number,
): void {
  if (nativeCivilianContact(sys, e, player, distance)) return;
  if (
    !sys.world.inspectionGhost &&
    combatHeightReachable(e, player) &&
    (sys.alphaSupport.tryStart(e, player) || tryZooSpecial(sys, e, player))
  )
    return;
  if (
    e.archetype === 'infected.alpha' &&
    combatHeightReachable(e, player) &&
    !sys.world.inspectionGhost &&
    sys.world.tick >= b.cooldown &&
    sys.world.tick >= (b.specialRecoveryUntil ?? 0)
  ) {
    const moves = b.pursuit
      ? ['alpha.grab-throw' as const, 'alpha.ground-slam' as const, 'alpha.pounce' as const, 'alpha.charge' as const]
      : b.alphaType
        ? alphaTypes[b.alphaType].moves
        : ['alpha.ground-slam' as const, 'alpha.charge' as const];
    const eligible = moves.filter(move => {
      if (sys.world.tick + infectedSpecialMoves[move].windup < (b.specialCooldowns?.[move] ?? 0)) return false;
      if (move === 'alpha.charge') return distance > 2.5 && distance <= (b.pursuit ? 20 : 12);
      if (move === 'alpha.ground-slam') return distance <= 4;
      if (move === 'alpha.grab-human') return distance <= 2.5;
      if (move === 'alpha.grab-throw') return b.pursuit ? distance <= 2.5 : distance <= 25 && !!sys.props.nearestObject(e, 2);
      if (move === 'alpha.living-missile') return distance >= 4 && distance <= 25 && !!sys.props.nearestLiving(e, 2);
      if (move === 'alpha.barrage') return distance <= 8 && !!sys.props.nearestLight(e, 2);
      if (move === 'alpha.roar') return distance <= 8;
      if (move === 'alpha.pounce') return b.pursuit ? distance >= 12 && distance <= 25 : distance >= 8 && distance <= 12;
      return move === 'alpha.shield-bash' && distance <= 2.5;
    });
    // Rotate through the available set so a ready special does not starve every other move.
    const offset = Math.floor(sys.world.tick / 120) % Math.max(1, eligible.length);
    const ordered = eligible.length ? [...eligible.slice(offset), ...eligible.slice(0, offset)] : [];
    for (const move of ordered)
      if (
        sys.world.combat!.query.visible(e.transform, player.transform) &&
        startSpecial(
          sys,
          e.id,
          move,
          { id: player.id, x: player.transform.x, z: player.transform.z },
          {
            x: e.transform.x,
            z: e.transform.z,
            radius: move === 'alpha.charge' || move === 'alpha.pounce' ? 1 : move === 'alpha.shield-bash' ? 2.5 : 4,
            dx: dx / Math.max(0.001, distance),
            dz: dz / Math.max(0.001, distance),
          },
        )
      )
        return;
  }
  let obstacle = sys.world.barricades?.attackTarget(e, player.transform);
  for (const target of sys.barricades)
    if (
      !obstacle &&
      !target.barricade &&
      target.health.current > 0 &&
      Math.hypot(e.transform.x - target.transform.x, e.transform.z - target.transform.z) <= 2
    ) {
      obstacle = target;
      break;
    }
  // Hold at an obstructing brace during cooldown. Seeking an unreachable goal here
  // makes the nearest-cell fallback pull attackers away between their hits.
  if (obstacle) {
    if (sys.world.barricades!.vault(e, obstacle)) return;
    if (!sys.world.barricades!.withinReach(e, obstacle)) {
      seek(sys, e, sys.world.barricades!.approach(e, obstacle));
      place(sys, e);
    } else attackObstacle(sys, e.id, obstacle.id);
    return;
  }
  let range = strikeRange(sys, e, player);
  // Crawlers telegraph the reaching grab while closing the last short leg.
  // Waiting for contact lets the occupied melee ring hold them in chase
  // indefinitely. The active approach below keeps their ordinary crawl pace
  // and still requires the original strike distance before applying damage.
  if (b.special === 'grab') range += b.speed;
  if (b.special === 'lunge') range = lungeStartRange(sys, e, player, lungeRangeM());
  if (b.special === 'aura') range = 3;
  if (b.special === 'charge') range = 8;
  if (b.special === 'pin' && e.archetype !== 'infected.lion') range = 10;
  if (b.special === 'cling') range = 6;
  // L10's ranged road fights need an approach telegraph before the last
  // few metres. This starts the existing leap earlier; its bite still uses
  // the unchanged 1.1 m strike reach, 0.65 s windup and two-second cooldown.
  if (b.special === 'pounce') range = sys.world.scenario === 'L10' ? 8 : 4;
  if (b.special === 'dive') range = 6;
  if (b.special === 'scream') range = 20;
  if (b.special === 'revive' && revivable(sys, e)) range = 20;
  const packAngle = (b.packIndex * Math.PI) / 2;
  const packReady =
    !b.pack ||
    b.special !== 'pounce' ||
    distance <= strikeRange(sys, e, player) ||
    (-dx * Math.cos(packAngle) - dz * Math.sin(packAngle)) / Math.max(0.01, distance) >= 0.85;
  // PO 2026-11-22 (L10): "the camera is going over to the Mega ... at the same moment I'm attacked by zombies and I cannot do anything".
  // During the short scripted Mega reveal nobody starts a new swing at the courier; they keep closing in, so pressure resumes right after.
  const revealHold = sys.world.scenario === 'L10' && !!sys.world.missions?.state.states['mega-reveal-active'];
  if (
    !revealHold &&
    packReady &&
    distance <= range &&
    combatHeightReachable(e, player) &&
    sys.world.tick >= b.cooldown &&
    sys.world.combat!.query.visible(e.transform, player.transform)
  ) {
    b.combo = 0;
    windup(sys, e);
    return;
  }
  if (b.special === 'pounce' && b.pack && combatHeightReachable(e, player) && (!packReady || distance > 4)) {
    sys.waypoint.x = player.transform.x + Math.cos(packAngle) * 3;
    sys.waypoint.z = player.transform.z + Math.sin(packAngle) * 3;
    seek(sys, e, sys.waypoint);
  } else seek(sys, e, player.transform);
  place(sys, e);
}
/** Authored Alpha jobs reuse the ordinary, telegraphed E26 strike rather than forcing another type's special. */
export function attackObstacle(sys: InfectedSystem, sourceId: number, targetId: number): boolean {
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
    !sys.world.barricades?.withinReach(e, target)
  )
    return false;
  windup(sys, e, target);
  b.targetId = target.id;
  return true;
}
export function wanderDirection(sys: InfectedSystem, b: InfectedState): void {
  const angle = sys.rng.next() * Math.PI * 2;
  b.dx = Math.cos(angle);
  b.dz = Math.sin(angle);
}
/** Hearing reactions turn the body toward the source at a capped rate. */
export function turnToward(e: EntitySnapshot, target: { x: number; z: number }): void {
  const yaw = -Math.atan2(target.z - e.transform.z, target.x - e.transform.x);
  const delta = Math.atan2(Math.sin(yaw - e.transform.yaw), Math.cos(yaw - e.transform.yaw));
  e.transform.yaw += Math.max(-hearingTurnRadS / 60, Math.min(hearingTurnRadS / 60, delta));
}
export function roarTelegraph(sys: InfectedSystem, e: EntitySnapshot): void {
  sys.world.events.emit({
    type: 'telegraph',
    tick: sys.world.tick,
    sourceId: e.id,
    attackId: sys.nextAttackId(),
    special: 'alpha.roar',
    duration: 0.6,
  });
}
