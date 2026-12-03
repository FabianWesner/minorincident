import { dropPath } from '../../steering/route';
/**
 * Per-tick gates that may consume an infected before its brain runs: held or dead bodies, mega pursuit and vaults,
 * far crowd slots, scripted walks, roar/pin holds, and the level boundary set pieces.
 * Context (`GatesContext`): alphaSupport, director, hearing, hooks, infectedNav, rules, world; plus what
 * archetypeBrain.ts, awareness.ts, bodies.ts, melee.ts, routing.ts, specialLifecycle.ts, specials.ts need.
 */
import { onBeat } from '../../../core/agent';
import { keyed } from '../../world/AgentKeys';
import { moveAgent } from '../../locomotion/AgentMotion';
import { resetResponse } from '../../../core/MotionResponse';
import { Status } from '../../status/Status';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { provokerOf, alerted, type AwarenessContext } from './awareness';
import { turnToward, roarTelegraph, type ArchetypeBrainContext } from './archetypeBrain';
import { attackVictim, type MeleeContext } from './melee';
import { place, dead, type BodiesContext } from './bodies';
import { type SpecialsContext } from './specials';
import { cancelSpecial, releasePin, type SpecialLifecycleContext } from './specialLifecycle';
import { steerHuman, seek, type RoutingContext } from './routing';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot } from '../../../core/deterministicMath';
import { worldFlag } from '../../level/worldFlags';

export type GatesContext = Pick<
  InfectedSystem,
  'alphaSupport' | 'director' | 'farBrainEveryTicks' | 'hearing' | 'hooks' | 'infectedNav' | 'rules' | 'world'
> &
  ArchetypeBrainContext &
  AwarenessContext &
  BodiesContext &
  MeleeContext &
  RoutingContext &
  SpecialLifecycleContext &
  SpecialsContext;

/** Phase 1: civilian holds, death, rising, attachment and the cure release leave no brain tick. */
export function heldOrDead(sys: GatesContext, e: EntitySnapshot, b: InfectedState, courier: EntitySnapshot): boolean {
  if (sys.world.systems.npcs?.civilians.holds(e.id)) {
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
  if (worldFlag(sys.world, 'hostilesCalmed')) {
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
export function pursuitOrVault(sys: GatesContext, e: EntitySnapshot, b: InfectedState): boolean {
  // Mega notices nearby humans too, while its global target stays the courier.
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
  // Mega Alpha: global pursuit owns its movement; close range and recovery hand the tick to the Alpha brain below.
  if (b.pursuit && !Status.stunned(e, sys.world.tick) && sys.alphaSupport.tryStart(e, sys.world.entities.get(1)!)) return false;
  if (b.pursuit && sys.world.systems.megaPursuit?.drive(e)) return true;
  return sys.world.systems.barricades?.vault(e) ?? false;
}
/** Far crowds keep swept motion every tick, with decision work spread over the configured stable slots.
 * Nearby humans, reactions and the rescue fight retain the full-rate brain. */
export function farCrowdSlot(sys: GatesContext, e: EntitySnapshot, b: InfectedState, courier: EntitySnapshot): boolean {
  if (
    sys.farBrainEveryTicks <= 1 ||
    !b.human ||
    !e.locomotion ||
    b.specialAttack ||
    e.emerging ||
    onBeat(keyed(e), sys.world.tick, sys.farBrainEveryTicks) ||
    dHypot(e.transform.x - courier.transform.x, e.transform.z - courier.transform.z) <= 35 ||
    (e.combat?.reaction && sys.world.tick < e.combat.reaction.until) ||
    !sys.director.offscreen(e.transform, e.transform.y - 0.7) ||
    sys.hearing.humans.within(e.transform, 18).length !== 0
  )
    return false;
  if (!b.human.looking) moveAgent(e, e.locomotion.vx, e.locomotion.vz, sys.infectedNav, sys.world.tick, e.combat!.radius, true);
  e.transform.y = (sys.world.systems.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0) + 0.7;
  place(sys, e);
  return true;
}
/** Phase 4: an unnoticed scripted walker keeps its authored point. */
export function followScript(sys: GatesContext, e: EntitySnapshot, b: InfectedState): boolean {
  const provoker = provokerOf(sys, b);
  const ai = sys.world.systems.infected!;
  const order = ai.authoredOrder(e.id);
  const levelLeg = order?.leg === b.breachApproach ? order : undefined;
  const keepsAuthoredLeg = levelLeg?.hitPolicy === 'keep-until-breach' && !!b.scripted;
  // A hit interrupts authored travel, except for actors still crossing an
  // authored breach mouth before they resume ordinary pursuit.
  if (provoker && !keepsAuthoredLeg) {
    delete b.scripted;
    delete b.breachApproach;
    return false;
  }
  // A windup already in progress must resolve before scripted travel resumes.
  if (!b.scripted || b.specialAttack || b.state === 'attack') return false;
  const retreatRun = b.clearingStreet;
  const point = order?.point ?? b.scripted!;
  const orderedPace = order?.paceMs;
  const scriptedSpeed = retreatRun
    ? (b.human?.runSpeed ?? Math.max(b.speed, b.clearingStreet ? 4.8 : 3.4))
    : (orderedPace ?? (b.breachApproach ? b.human?.runSpeed : undefined));
  const arrival = order?.arrivalM ?? 0.6;
  const remaining = dHypot(e.transform.x - point.x, e.transform.z - point.z);
  if (remaining > arrival) {
    if (!Status.stunned(e, sys.world.tick)) {
      seek(sys, e, point, scriptedSpeed);
    }
  } else if (levelLeg?.nextLeg) {
    b.scripted = { ...levelLeg.nextLeg.point };
    b.breachApproach = levelLeg.nextLeg.key;
    ai.setAuthoredOrder(e.id, { ...levelLeg, leg: levelLeg.nextLeg.key, point: { ...levelLeg.nextLeg.point }, nextLeg: undefined });
  } else if (levelLeg?.targetId !== undefined) {
    ai.setAuthoredOrder(e.id, {
      ...levelLeg,
      point: e.transform,
      leg: undefined,
      nextLeg: undefined,
      hitPolicy: 'interrupt',
      holdsFocus: true,
    });
    ai.pursueTarget(e.id, b.pressureTarget?.id ?? levelLeg.targetId, 30);
  }
  e.combat!.attacking = false;
  place(sys, e);
  return true;
}
/** Phase 6: a roar buff drives its follower to the roarer; a pin holds its victim (or releases a lost one). */
export function roarOrPinHold(sys: GatesContext, e: EntitySnapshot, b: InfectedState): boolean {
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
      dropPath(b, 'path');
      b.goal = -1;
    } else if (!Status.stunned(e, sys.world.tick)) {
      e.combat!.attacking = false;
      if (b.human)
        steerHuman(
          sys,
          e,
          b.human,
          roar,
          b.human.runSpeed * (roar.speedUntil === undefined || sys.world.tick < roar.speedUntil ? (roar.speedScale ?? 1.25) : 1),
        );
      else seek(sys, e, roar);
      place(sys, e);
      return true;
    }
  }
  if ((b.special === 'pin' || b.alphaType === 'leaper') && b.grabHits >= 2) releasePin(sys, e);
  if ((b.special === 'pin' || b.alphaType === 'leaper') && b.grabUntil > sys.world.tick) {
    const held = sys.world.entities.get(b.heardTargetId || 1);
    if (!held || held.health.current <= 0 || held.hidden || sys.world.debug.inspectionGhost) releasePin(sys, e);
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
