/**
 * Per-tick gates that may consume an infected before its brain runs: held or dead bodies, mega pursuit and vaults,
 * far crowd slots, scripted walks, roar/pin holds, and the level boundary set pieces.
 */
import { cureHangar, insideCureHangar } from '../../../data/l10Story';
import { moveAgent } from '../../locomotion/AgentMotion';
import { resetResponse } from '../../locomotion/MotionResponse';
import { Status } from '../../combat/Status';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { provokerOf, alerted, pursueTarget } from './perception';
import { turnToward, roarTelegraph } from './archetypeBrain';
import { attackVictim } from './melee';
import { place, dead } from './bodies';
import { cancelSpecial, updateSpecial, releasePin } from './specials';
import { steerHuman, seek } from './routing';
import type { InfectedSystem } from './InfectedSystem';

/** Phase 1: civilian holds, death, rising, attachment and the L10 cure release leave no brain tick. */
export function heldOrDead(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, courier: EntitySnapshot): boolean {
  if (sys.world.npcs?.civilians.holds(e.id)) {
    e.combat!.attacking = false;
    return true;
  }
  if (e.health.current <= 0) {
    dead(sys, e);
    return true;
  }
  if (e.infectionRise && sys.world.tick < e.infectionRise.until) {
    e.combat!.attacking = false;
    return true;
  }
  if (e.attachedTo !== undefined || b.thrownBy !== undefined) {
    e.combat!.attacking = false;
    return true;
  }
  if (sys.world.missions?.state.states['cure-released']) {
    cancelSpecial(sys, e.id);
    if (b.special === 'pin' || b.alphaType === 'leaper') releasePin(sys, e);
    e.combat!.attacking = false;
    b.grabUntil = 0;
    b.state = 'chase';
    seek(sys, e, courier.transform);
    place(sys, e);
    return true;
  }
  return false;
}
/** Phase 2: the Mega Alpha's proximity notice and global pursuit, then barricade vaults for everyone. */
export function pursuitOrVault(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState): boolean {
  // The temporary L10 overpass stunt uses the Mega's special-move presentation,
  // but MegaPursuit must continue owning the real actor's route and identity.
  if (b.pursuit && sys.world.missions?.state.actors['l10-overpass-stunt'] === e.id) {
    updateSpecial(sys, e);
    e.combat!.attacking = false;
    return true;
  }
  // PO 10-16: Mega notices nearby humans too, while its E32 global target stays the courier.
  if (
    b.pursuit &&
    !b.specialAttack &&
    b.state !== 'attack' &&
    b.state !== 'stagger' &&
    b.grabUntil <= sys.world.tick &&
    sys.world.tick >= (b.specialRecoveryUntil ?? 0) &&
    !Status.stunned(e, sys.world.tick)
  ) {
    const heard = sys.hearing.closestHeard(e);
    if (!heard) delete b.proximityNotice;
    else {
      if (!b.proximityNotice) {
        b.proximityNotice = { id: heard.id, until: sys.world.tick + 36 };
        alerted(sys, e, heard.id, 'hearing');
        roarTelegraph(sys, e);
      }
      if (heard.id !== 1 && sys.world.tick < b.proximityNotice.until) {
        turnToward(e, heard.position);
        if (e.locomotion) resetResponse(e.locomotion);
        e.combat!.attacking = false;
        return true;
      }
    }
  }
  // E32 Mega Alpha: global pursuit owns its movement; close range and recovery hand the tick to the Alpha brain below.
  if (b.pursuit && !Status.stunned(e, sys.world.tick) && sys.alphaSupport.tryStart(e, sys.world.entities.get(1)!)) return false;
  if (b.pursuit && sys.world.megaPursuit?.drive(e)) return true;
  return sys.world.barricades?.vault(e) ?? false;
}
/** Phase 3 (E18): far L3 crowds keep swept motion every tick, with decision work spread over six stable slots.
 * Nearby humans, reactions and the rescue fight retain the full-rate brain. */
export function farCrowdSlot(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, courier: EntitySnapshot): boolean {
  if (
    sys.world.scenario !== 'L3' ||
    sys.world.missions?.state.l3?.finaleAt ||
    !b.l1 ||
    !e.locomotion ||
    b.specialAttack ||
    e.emerging ||
    sys.world.tick % 6 === e.id % 6 ||
    Math.hypot(e.transform.x - courier.transform.x, e.transform.z - courier.transform.z) <= 35 ||
    (e.combat?.reaction && sys.world.tick < e.combat.reaction.until) ||
    !sys.director.offscreen(e.transform, e.transform.y - 0.7) ||
    sys.hearing.humans.within(e.transform, 18).length !== 0
  )
    return false;
  if (!b.l1.looking) moveAgent(e, e.locomotion.vx, e.locomotion.vz, sys.infectedNav, sys.world.tick, e.combat!.radius, true);
  e.transform.y = (sys.world.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0) + 0.7;
  place(sys, e);
  return true;
}
/** Phase 4: an unnoticed scripted walker keeps its authored point. */
export function followScript(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState): boolean {
  const provoker = provokerOf(sys, b);
  const l8GateApproach = sys.world.scenario === 'L8' && b.breachApproach?.startsWith('l8-');
  // A hit interrupts authored travel, except for actors still crossing an
  // authored breach mouth before they resume ordinary pursuit.
  if (provoker && !l8GateApproach && !(sys.world.scenario === 'L4' && b.breachApproach && b.scripted)) {
    delete b.scripted;
    delete b.breachApproach;
    return false;
  }
  // A windup already in progress must resolve before scripted travel resumes.
  if (!b.scripted || b.specialAttack || b.state === 'attack') return false;
  const retreatRun = b.clearingStreet || (b.l4ArmyApproach && sys.world.missions?.state.l4?.phase === 'collapse');
  const scriptedSpeed = retreatRun
    ? (b.l1?.runSpeed ?? Math.max(b.speed, b.clearingStreet ? 4.8 : 3.4))
    : b.breachApproach
      ? b.l1?.runSpeed
      : undefined;
  const line = sys.world.scenario === 'L4' && b.alphaType ? sys.world.missions?.state.l4 : undefined;
  const breach = line?.director.alphaJobs.find(job => job.alphaId === e.id)?.breach;
  // The generic arrival band can stop just beyond the rail's attack reach.
  const arrival = breach && !line?.breaches?.[breach]?.openAt ? 0.1 : 0.6;
  const remaining = Math.hypot(e.transform.x - b.scripted.x, e.transform.z - b.scripted.z);
  if (remaining > arrival) {
    if (!Status.stunned(e, sys.world.tick)) {
      seek(sys, e, b.scripted, scriptedSpeed);
    }
  } else if (l8GateApproach && b.breachApproach === 'l8-north-gate') {
    b.scripted = { x: e.id % 2 ? -7 : 7, z: 82 };
    b.breachApproach = 'l8-north-side';
  } else if (l8GateApproach && b.breachApproach === 'l8-north-side') {
    b.scripted = { x: b.scripted.x, z: 70 };
    b.breachApproach = 'l8-north-attack';
  } else if (l8GateApproach) pursueTarget(sys, e.id, b.pressureTarget?.id ?? 1, 30);
  e.combat!.attacking = false;
  place(sys, e);
  return true;
}
/** Phase 6: a roar buff drives its follower to the roarer; a pin holds its victim (or releases a lost one). */
export function roarOrPinHold(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState): boolean {
  if (b.roar) {
    const roar = b.roar;
    if (sys.world.tick >= roar.until) {
      sys.world.events.emit({
        type: 'infected.roar-buff',
        tick: sys.world.tick,
        sourceId: roar.sourceId,
        targetId: e.id,
        attackId: roar.attackId,
        stage: 'expiry',
        until: roar.until,
      });
      delete b.roar;
      b.path.length = 0;
      b.goal = -1;
    } else if (!Status.stunned(e, sys.world.tick)) {
      e.combat!.attacking = false;
      if (b.l1)
        steerHuman(
          sys,
          e,
          b.l1,
          roar,
          b.l1.runSpeed * (roar.speedUntil === undefined || sys.world.tick < roar.speedUntil ? (roar.speedScale ?? 1.25) : 1),
        );
      else seek(sys, e, roar);
      place(sys, e);
      return true;
    }
  }
  if ((b.special === 'pin' || b.alphaType === 'leaper') && b.grabHits >= 2) releasePin(sys, e);
  if ((b.special === 'pin' || b.alphaType === 'leaper') && b.grabUntil > sys.world.tick) {
    const held = sys.world.entities.get(b.heardTargetId || 1);
    if (!held || held.health.current <= 0 || held.hidden || sys.world.inspectionGhost) releasePin(sys, e);
    else {
      if (b.alphaType === 'leaper' && sys.world.tick >= b.grabNextTick && b.grabNextTick > 0) {
        attackVictim(sys, e, 10);
        b.grabNextTick = 0;
      }
      e.combat!.attacking = false;
      return true;
    }
  }
  return false;
}
/** Researchers hold the sealed doorway. The hunt walks to the exterior and resumes as soon as the courier leaves. */
export function l10HangarBoundary(sys: InfectedSystem, e: EntitySnapshot, courier: EntitySnapshot): boolean {
  if (sys.world.scenario !== 'L10' || Math.hypot(e.transform.x - cureHangar.centre.x, e.transform.z - cureHangar.centre.z) > 65)
    return false;
  const b = e.infected!,
    target = sys.world.entities.get(b.targetId || b.pressureTarget?.id || 1);
  // Guards/researchers cannot lure hunters through the doorway before the courier arrives.
  if (!insideCureHangar(courier.transform) && !insideCureHangar(e.transform) && !(target?.civilian && insideCureHangar(target.transform)))
    return false;
  const at = { x: cureHangar.outside.x + ((e.id % 5) - 2) * 2, z: cureHangar.outside.z };
  b.hidden = false;
  if (b.pursuit && sys.world.megaPursuit) sys.world.megaPursuit.state.mode = 'detailed';
  if (b.specialAttack) cancelSpecial(sys, e.id);
  b.state = 'wander';
  b.grabUntil = 0;
  e.combat!.attacking = false;
  const distance = Math.hypot(e.transform.x - at.x, e.transform.z - at.z);
  let vx = 0,
    vz = 0;
  if (!Status.stunned(e, sys.world.tick) && distance > 1 && sys.nav.steer(e.transform, at, b, e.combat!.radius, sys.hangarWaypoint)) {
    const dx = sys.hangarWaypoint.x - e.transform.x,
      dz = sys.hangarWaypoint.z - e.transform.z,
      d = Math.hypot(dx, dz) || 1;
    vx = (dx / d) * b.speed;
    vz = (dz / d) * b.speed;
  }
  moveAgent(e, vx, vz, sys.infectedNav, sys.world.tick, e.combat!.radius, true);
  place(sys, e);
  return true;
}
export function obstacleOf(sys: InfectedSystem, e: EntitySnapshot) {
  let obstacle = sys.obstacles.get(e);
  if (!obstacle) {
    obstacle = { transform: e.transform, radius: e.combat!.radius };
    sys.obstacles.set(e, obstacle);
  } else obstacle.radius = e.combat!.radius;
  return obstacle;
}
