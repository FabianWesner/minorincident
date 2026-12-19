/**
 * Bites: the human brain's grab-and-bite on a living human, including numeric wound profiles for authored contact recipients.
 * Context (`BitesContext`): hooks, humanPerception, world; plus what awareness.ts needs.
 */
import { isCorgi, storyProtected } from '../../targeting/storyProtection';
import { campaignTuning } from '../../../data/campaignTuning';
import type { HumanTarget } from '../../outbreak/types';
import { grabGraceActive } from '../../npc/grabGrace';
import { WorldHumans } from '../Perception';
import type { HumanBrain } from '../Search';
import { combatHeightReachable } from '../../targeting/height';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { perceive, type AwarenessContext } from './awareness';
import { ticks } from '../../../core/maths';
import type { InfectedSystem } from './InfectedSystem';
import { dAtan2, dHypot } from '../../../core/deterministicMath';
import { lostLimbGameplay } from '../../../data/bodyDamage';
import { canGrab } from '../../combat/bodyState';

export type BitesContext = Pick<InfectedSystem, 'contactDamage' | 'hooks' | 'humanPerception' | 'world'> & AwarenessContext;

export function startBite(sys: BitesContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain, target: HumanTarget): void {
  const tick = sys.world.tick,
    victim = sys.world.entities.get(target.id);
  // A fighter catching up after a grab stays a target and can be hurt; only a new hold may not start.
  if (victim?.civilian?.ally?.follow?.breakFree && grabGraceActive(sys.world, victim)) return;
  brain.mode = 'bite';
  b.state = 'bite';
  brain.biteTargetId = target.id;
  b.grabHits = 0;
  // No arms: no hold, a quick bite only (combat/bodyState).
  b.grabUntil = tick + ticks(canGrab(e) ? campaignTuning.civilians.grabS : lostLimbGameplay.armlessBiteS);
  e.combat!.attacking = true;
  e.transform.yaw = -dAtan2(target.position.z - e.transform.z, target.position.x - e.transform.x);
  sys.world.events.emit({
    type: 'civilian.grabbed',
    tick,
    sourceId: e.id,
    targetId: target.id,
    variant: victim?.civilian?.variant ?? victim?.archetype ?? '',
    rescueUntil: b.grabUntil,
  });
}
export function updateBite(sys: BitesContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const victim = victimPosition(sys, brain.biteTargetId);
  // Any hit on the infected during the grab rescues the victim (rescue window = the 1.0 s grab).
  if (
    b.grabHits > 0 ||
    !victim ||
    !sys.world.entities.get(brain.biteTargetId) ||
    !combatHeightReachable(e, sys.world.entities.get(brain.biteTargetId)!) ||
    dHypot(victim.x - e.transform.x, victim.z - e.transform.z) >
      e.combat!.radius + (sys.world.entities.get(brain.biteTargetId)?.combat?.radius ?? 0.35) + 1.1 ||
    !sys.humanPerception!.lineOfSight(e.transform, victim)
  ) {
    endBite(sys, e, b, brain, false);
    return;
  }
  e.transform.yaw = -dAtan2(victim.z - e.transform.z, victim.x - e.transform.x);
  if (sys.world.tick >= b.grabUntil) endBite(sys, e, b, brain, true);
}
/** A grabbed civilian may leave the huntable set (lane D marks it grabbed); its body is still where the bite lands. */
export function victimPosition(sys: BitesContext, id: number): { x: number; z: number } | undefined {
  const human = sys.humanPerception!.humans.get(id);
  if (human) return human.position;
  const e = sys.world.entities.get(id);
  return e?.civilian && e.health.current > 0 && !e.hidden && ['grabbed', 'calm', 'alarmed', 'flee', 'hide'].includes(e.civilian.state)
    ? e.transform
    : undefined;
}
export function endBite(sys: BitesContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain, bitten: boolean): void {
  const tick = sys.world.tick,
    victimId = brain.biteTargetId,
    victim = victimPosition(sys, victimId);
  b.grabUntil = 0;
  e.combat!.attacking = false;
  brain.biteTargetId = 0;
  const target = sys.world.entities.get(victimId);
  // A level's evacuee or squad member: the bite costs its shown health first; only the bite that empties it kills or turns.
  if (bitten && victim && target && woundContactRecipient(sys, target, e)) bitten = false;
  if (bitten && victim && (!target || (!isCorgi(target) && !storyProtected(sys.world, target)))) {
    if (sys.humanPerception!.humans instanceof WorldHumans) sys.humanPerception!.humans.bitten.add(victimId);
    sys.world.events.emit({
      type: 'outbreak.bite',
      tick,
      sourceId: e.id,
      targetId: victimId,
      position: { x: victim.x, z: victim.z },
      turns: true,
    });
    // Every bite turns; at a full infected cap the body waits for a free slot (Outbreak.transform).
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
/** A surviving recipient loses contact HP and shoves the biter away; a lethal bite follows the ordinary infection path. */
function woundContactRecipient(sys: BitesContext, target: EntitySnapshot, biter: EntitySnapshot): boolean {
  const profile = sys.contactDamage.get(target.id);
  if (!profile || profile.biteDamage <= 0) return false;
  const { biteDamage: damage, shoveTicks } = profile,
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
