/**
 * Bites: the human brain's grab-and-bite on a living human, including the L3 officer wound rules.
 */
import { isCorgi, storyProtected } from '../../npc/storyProtection';
import { infectedHumanBite } from '../../../data/infected';
import { l1v2 } from '../../../data/l1v2';
import type { HumanTarget } from '../../outbreak/types';
import { WorldHumans } from '../Perception';
import type { L1Brain } from '../Search';
import { combatHeightReachable } from '../../combat/height';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { perceive } from './humanBrain';
import { l1Ticks } from './constants';
import type { InfectedSystem } from './InfectedSystem';

export function startBite(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain, target: HumanTarget): void {
  const tick = sys.world.tick,
    victim = sys.world.entities.get(target.id);
  brain.mode = 'bite';
  b.state = 'bite';
  brain.biteTargetId = target.id;
  b.grabHits = 0;
  b.grabUntil = tick + l1Ticks(l1v2.civilians.grabS);
  e.combat!.attacking = true;
  e.transform.yaw = -Math.atan2(target.position.z - e.transform.z, target.position.x - e.transform.x);
  sys.world.events.emit({
    type: 'civilian.grabbed',
    tick,
    sourceId: e.id,
    targetId: target.id,
    variant: victim?.civilian?.variant ?? victim?.archetype ?? '',
    rescueUntil: b.grabUntil,
  });
}
export function updateBite(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain): void {
  const victim = victimPosition(sys, brain.biteTargetId);
  // Any hit on the infected during the grab rescues the victim (rescue window = the 1.0 s grab).
  if (
    b.grabHits > 0 ||
    !victim ||
    !sys.world.entities.get(brain.biteTargetId) ||
    !combatHeightReachable(e, sys.world.entities.get(brain.biteTargetId)!) ||
    Math.hypot(victim.x - e.transform.x, victim.z - e.transform.z) >
      e.combat!.radius + (sys.world.entities.get(brain.biteTargetId)?.combat?.radius ?? 0.35) + 1.1 ||
    !sys.l1!.lineOfSight(e.transform, victim)
  ) {
    endBite(sys, e, b, brain, false);
    return;
  }
  e.transform.yaw = -Math.atan2(victim.z - e.transform.z, victim.x - e.transform.x);
  if (sys.world.tick >= b.grabUntil) endBite(sys, e, b, brain, true);
}
/** A grabbed civilian may leave the huntable set (lane D marks it grabbed); its body is still where the bite lands. */
export function victimPosition(sys: InfectedSystem, id: number): { x: number; z: number } | undefined {
  const human = sys.l1!.humans.get(id);
  if (human) return human.position;
  const e = sys.world.entities.get(id);
  return e?.civilian && e.health.current > 0 && !e.hidden && ['grabbed', 'calm', 'alarmed', 'flee', 'hide'].includes(e.civilian.state)
    ? e.transform
    : undefined;
}
export function endBite(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain, bitten: boolean): void {
  const tick = sys.world.tick,
    victimId = brain.biteTargetId,
    victim = victimPosition(sys, victimId);
  b.grabUntil = 0;
  e.combat!.attacking = false;
  brain.biteTargetId = 0;
  const target = sys.world.entities.get(victimId);
  // r5-l7: an L7 evacuee's bite costs its shown health first; only the bite that empties it kills or turns.
  if (bitten && victim && target && sys.world.l7Encounters?.woundFollower(target, e)) bitten = false;
  if (bitten && victim && target && l3WoundOfficer(sys, target, e)) bitten = false;
  if (bitten && victim && (!target || (!isCorgi(target) && !storyProtected(sys.world, target)))) {
    if (sys.l1!.humans instanceof WorldHumans) sys.l1!.humans.bitten.add(victimId);
    sys.world.events.emit({
      type: 'outbreak.bite',
      tick,
      sourceId: e.id,
      targetId: victimId,
      position: { x: victim.x, z: victim.z },
      turns: true,
    });
    // PO 11-29: every bite turns; at a full infected cap the body waits for a free slot (Outbreak.transform).
  }
  // Back to the closest visible human at once (switch back to the player after a bite); else look around.
  brain.mode = 'wander';
  b.state = 'wander';
  brain.targetId = 0;
  brain.hasGoal = false;
  brain.looking = true;
  brain.lookYaw = e.transform.yaw + Math.PI * 0.6;
  brain.pauseUntil = tick + (bitten ? 30 : 24);
  perceive(sys, e, b, brain);
}
/** PO 2026-11-07 ("The police crew that should follow me has zero chance to survive"): like the L7 evacuees (r5-l7), a bite on
 * a following L3 squad officer costs his shown health first and shoves the biter off; only the bite that empties it turns him. */
export function l3IsOfficer(sys: InfectedSystem, id: number): boolean {
  return sys.world.scenario === 'L3' && !!sys.world.missions?.state.l3?.squad.some(m => m.id === id);
}
/** A normal melee hit on a following L3 squad officer (Damage ignores civilians): same damage as on the courier; the last hit kills. */
export function l3HitOfficer(sys: InfectedSystem, e: EntitySnapshot, target: EntitySnapshot, amount: number): void {
  const prev = target.health.current;
  target.health.current = Math.max(0, prev - amount);
  const amountDealt = prev - target.health.current;
  // PO 11-29: the last hit turns him like a bite (fatalByInfected); he only stays dead where turning is impossible.
  if (target.health.current <= 0 && target.civilian && !sys.world.npcs?.civilians.outbreak?.fatalByInfected(target, e.id)) {
    target.civilian.state = 'finished';
    target.civilian.entered = sys.world.tick;
    target.civilian.story = null;
  }
  sys.world.events.emit({
    type: 'infected.attack',
    tick: sys.world.tick,
    sourceId: e.id,
    attackId: e.infected!.attackId,
    targetId: target.id,
    special: e.infected!.special,
    amount: amountDealt,
  });
}
export function l3WoundOfficer(sys: InfectedSystem, target: EntitySnapshot, biter: EntitySnapshot): boolean {
  const squad = sys.world.scenario === 'L3' ? sys.world.missions?.state.l3?.squad : undefined;
  if (!squad?.some(m => m.id === target.id)) return false;
  const { damage, shoveTicks } = infectedHumanBite,
    tick = sys.world.tick;
  if (target.health.current <= damage) return false;
  target.health.current -= damage;
  if (biter.combat) biter.combat.staggerUntil = Math.max(biter.combat.staggerUntil, tick + shoveTicks);
  sys.world.events.emit({
    type: 'infected.attack',
    tick,
    sourceId: biter.id,
    attackId: 0,
    targetId: target.id,
    special: 'bite',
    amount: damage,
  });
  return true;
}
