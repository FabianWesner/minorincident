/**
 * Reactions between the world and both brains: hits that provoke, noise, authored pursuit orders, the approach-party
 * notice and the archetype target pick (Alpha acquisition, territory leash).
 * Context (`ReactionsContext`): active, approachParty, director, hearing, humanPerception, rules, world; plus what
 * archetypeBrain.ts, awareness.ts, bodies.ts, humanSearch.ts, routing.ts, specialLifecycle.ts need.
 */
import { coverHeard } from './cover';
import { concealedAt } from '../../targeting/concealment';
import { isCorgi } from '../../targeting/storyProtection';
import { campaignTuning } from '../../../data/campaignTuning';
import type { HumanBrain } from '../Search';
import { Status } from '../../status/Status';
import { SCRIPTED_WALKER_NOTICE_M } from '../../outbreak/HouseEmergence';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { alert, alerted, partyMember, provokerOf, type AwarenessContext } from './awareness';
import { roarTelegraph, type ArchetypeBrainContext } from './archetypeBrain';
import { place, type BodiesContext } from './bodies';
import { rush, press, type HumanSearchContext } from './humanSearch';
import { cancelSpecial, type SpecialLifecycleContext } from './specialLifecycle';
import { seek, type RoutingContext } from './routing';
import { provokeTicks, provokeFocusBiasM, provokeEngageM, provokeFocusTicks } from './constants';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot, dAtan2 } from '../../../core/deterministicMath';
import { infectedTraits } from '../../../data/infected';

export type ReactionsContext = Pick<
  InfectedSystem,
  'active' | 'approachParty' | 'director' | 'hearing' | 'humanPerception' | 'rules' | 'world'
> &
  ArchetypeBrainContext &
  AwarenessContext &
  BodiesContext &
  HumanSearchContext &
  RoutingContext &
  SpecialLifecycleContext;
/** Hits wake the victim even out of sight. The vision brain visits the hit-time shooter position once, then uses normal perception;
 * archetype brains pursue the shooter for 12 s after the last hit. Mega pursuit keeps its own orders. */
export function provoke(sys: ReactionsContext, target: EntitySnapshot, sourceId: number): void {
  const b = target.infected!,
    source = sys.world.entities.get(sourceId);
  if (!source || target.health.current <= 0 || sys.world.systems.infected!.holdsTargeting(target.id, 'hit') || source.infected || !partyMember(source)) return;
  // The corgi's bites (npc/companionDogFight.ts) draw the dog through its lure; the corgi is never a chase target itself.
  if (source.companion) return;
  // Only the courier's own hit breaks a corgi lure; ally fire does not pull the crowd off the corgi.
  if (sourceId !== 1 && b.human?.mode === 'lured') return;
  // A hit from the courier outranks a director assignment and whoever the infected was chasing. Bites already break off through grabHits.
  if (sourceId === 1) delete b.pressureTarget;
  if (b.pressureTarget && sys.world.tick < b.pressureTarget.until && sourceId !== b.pressureTarget.id) return;
  if (sys.world.systems.infected!.orderInterruptionHeld(target.id, sourceId, 'hit')) return;
  delete b.scripted;
  sys.world.systems.infected!.events.emit({ type: 'order.interrupted', tick: sys.world.tick, actorId: target.id });
  b.provoked = { id: source.id, until: sys.world.tick + provokeTicks };
  if (sourceId === 1 && b.human && engageCourier(sys, target, b.human, source)) return;
  // Active director pressure already owns this actor's attack move and target.
  if (b.human && !(b.human.focusId && sys.world.tick < (b.human.focusUntil ?? 0))) rush(sys, target.id, source.transform, b.provoked.until);
}
/** The shot human brain drops its survivor (or director focus), snaps toward the courier and chases her; a grab in contact is left to
 * finish/break off through the rescue rule (grabHits), after which `closest` prefers her through the focus bias. */
export function engageCourier(sys: ReactionsContext, target: EntitySnapshot, brain: HumanBrain, courier: EntitySnapshot): boolean {
  const b = target.infected!,
    tick = sys.world.tick;
  // Only a close shot redirects; a far one keeps the level's authored flow and the 12 s provocation.
  if (dHypot(courier.transform.x - target.transform.x, courier.transform.z - target.transform.z) > provokeEngageM) return false;
  const until = Math.min(b.provoked!.until, tick + provokeFocusTicks);
  brain.focusId = 1;
  brain.focusUntil = until;
  brain.focusBiasM = provokeFocusBiasM;
  const order = sys.world.systems.infected!.authoredOrder(target.id);
  if (order?.holdsFocus) sys.world.systems.infected!.setAuthoredOrder(target.id, { ...order, holdsFocus: false });
  if (brain.mode === 'bite' || b.state === 'attack' || b.specialAttack || (brain.mode === 'chase' && brain.targetId === 1)) return true;
  brain.mode = 'chase';
  b.state = 'chase';
  brain.targetId = 1;
  brain.hasGoal = false;
  brain.distractionId = 0;
  brain.cueUntil = 0;
  brain.search.completeApproach = false;
  brain.seenX = courier.transform.x;
  brain.seenZ = courier.transform.z;
  brain.seenTick = tick;
  brain.looking = true;
  brain.lookYaw = -dAtan2(courier.transform.z - target.transform.z, courier.transform.x - target.transform.x);
  brain.pauseUntil = tick + 9;
  brain.hearingUntil = tick + 9;
  brain.ignoreId = 0;
  brain.ignoreUntil = 0;
  return true;
}
/** Hearing ignores facing; sight uses a 110° cone and collider line of sight. */
export function hearNoise(
  sys: ReactionsContext,
  position: { x: number; z: number },
  radius: number,
  sourceId?: number,
): void {
  const source = sourceId === undefined ? undefined : sys.world.entities.get(sourceId);
  // A gunshot is an authored noise cue, even while a walker owns a script.
  // Investigate its heard position; sight/contact then chooses a live victim.
  if (source && partyMember(source))
    for (const e of sys.active) {
      const b = e.infected!;
      if (
        !b.scripted ||
        e.health.current <= 0 ||
        e.emerging ||
        b.specialAttack ||
        b.state === 'attack' ||
        Status.stunned(e, sys.world.tick) ||
        dHypot(e.transform.x - position.x, e.transform.z - position.z) > radius ||
        sys.world.systems.combat?.effects.inSmoke(e.transform)
      )
        continue;
      if (sys.world.systems.infected!.orderInterruptionHeld(e.id, source.id, 'noise')) continue;
      delete b.scripted;
      sys.world.systems.infected!.events.emit({ type: 'order.interrupted', tick: sys.world.tick, actorId: e.id });
      if (b.human) rush(sys, e.id, position, sys.world.tick + 360);
      else {
        b.investigate = { ...position };
        b.until = sys.world.tick + 360;
        b.state = 'attracted';
      }
      alerted(sys, e, source.id, 'noise');
    }
  const rules = sys.rules;
  // Some levels ignore distant shots; elsewhere infected investigate the heard point (a chase/bite keeps its target).
  if (sys.humanPerception && !campaignTuning.infected.hearsPlayer && rules.ignoresDistantShots) return;
  // A level may cap the answering range (packs that otherwise hold their authored road lanes).
  const hearingM = sys.world.rules.perception.shotHearingM,
    heard = Math.min(radius, hearingM);
  for (const e of sys.active)
    if (e.health.current > 0 && dHypot(e.transform.x - position.x, e.transform.z - position.z) <= heard) {
      if (sourceId !== undefined && sys.world.systems.combat?.effects.inSmoke(e.transform)) continue;
      if (sourceId !== undefined && (e.infected!.state === 'idle' || e.infected!.state === 'wander')) alerted(sys, e, sourceId, 'noise');
      if (e.infected!.human && source && partyMember(source)) {
        const rushM = sys.world.rules.perception.shotRushM;
        if (dHypot(e.transform.x - position.x, e.transform.z - position.z) <= rushM) rush(sys, e.id, position, sys.world.tick + 360);
      } else if (!coverHeard(sys, e, source)) alert(sys, e);
    }
}
/** Mission-authored assaults can begin with actors outside perception range. Start an ordinary pursuit after their entrance route. */
export function pursueTarget(sys: ReactionsContext, id: number, targetId: number, focusBiasM?: number): boolean {
  const e = sys.world.entities.get(id),
    target = sys.world.entities.get(targetId),
    b = e?.infected;
  if (!e || !target || !b || e.health.current <= 0) return false;
  const brain = b.human;
  if (brain) {
    brain.mode = 'wander';
    brain.targetId = 0;
    brain.pauseUntil = 0;
    brain.looking = false;
    brain.distractionId = 0;
    brain.ignoreId = 0;
    brain.ignoreUntil = 0;
    brain.hasGoal = false;
  }
  delete b.scripted;
  sys.world.systems.infected!.events.emit({ type: 'order.interrupted', tick: sys.world.tick, actorId: e.id });
  delete b.investigate;
  delete e.noiseTarget;
  b.state = 'wander';
  b.targetId = 0;
  b.heardTargetId = 0;
  e.combat!.attacking = false;
  return press(sys, id, targetId, sys.world.tick + 3600, focusBiasM);
}
/** Authored travel never disables the ordinary senses. Only the courier's party
 * interrupts a set-piece approach; distant camp defenders keep their authored battle. */
export function noticeDuringApproach(sys: ReactionsContext, e: EntitySnapshot, courier: EntitySnapshot): void {
  const b = e.infected!,
    brain = b.human;
  if (
    !(
      b.scripted ||
      b.investigate ||
      e.noiseTarget ||
      brain?.mode === 'attracted' ||
      (!brain && b.heardTargetId) ||
      (b.pressureTarget && sys.world.tick < b.pressureTarget.until)
    ) ||
    e.emerging ||
    b.specialAttack ||
    b.state === 'attack' ||
    b.grabUntil > sys.world.tick ||
    Status.stunned(e, sys.world.tick) ||
    corgiLure(sys, e)
  )
    return;
  const courierDistance = dHypot(e.transform.x - courier.transform.x, e.transform.z - courier.transform.z);
  if (sys.world.systems.infected!.orderInterruptionHeld(e.id, courier.id, 'notice')) return;
  const target = approachNoticeTarget(sys, e, courier, courierDistance);
  if (!target) return;
  chaseNoticed(sys, e, target);
  alerted(sys, e, target.id, sys.hearing.sees(e, target.transform) ? 'sight' : 'hearing');
}
/** The corgi fighting this dog is its live lure (npc/companionDogFight.ts): the fight owns its target. */
function corgiLure(sys: ReactionsContext, e: EntitySnapshot): boolean {
  const lure = e.noiseTarget;
  return !!lure && sys.world.tick < lure.until && !!sys.world.entities.get(lure.id)?.companion;
}
/** A scripted walker notices the courier close by; otherwise the nearest noticed party member (the corgi stands for its courier). */
function approachNoticeTarget(
  sys: ReactionsContext,
  e: EntitySnapshot,
  courier: EntitySnapshot,
  courierDistance: number,
): EntitySnapshot | undefined {
  const b = e.infected!,
    brain = b.human,
    order = sys.world.systems.infected!.authoredOrder(e.id),
    holdsFocus = sys.world.systems.infected!.retainsFocus(e.id, order?.targetId ?? 0, 'approach');
  const courierNotice =
    !!b.scripted &&
    !courier.hidden &&
    courier.health.current > 0 &&
    courierDistance <= SCRIPTED_WALKER_NOTICE_M &&
    (sys.world.systems.infected!.authoredOrder(e.id)?.goalRadiusM === undefined ||
      sys.world.systems.combat!.query.visible(e.transform, courier.transform));
  if (courierNotice) return courier;
  let target: EntitySnapshot | undefined,
    nearest = Infinity;
  for (const candidate of sys.approachParty) {
    const distance = dHypot(candidate.transform.x - e.transform.x, candidate.transform.z - e.transform.z);
    // A directed arrival keeps its announced target beyond the authored interruption radius.
    const pressFocus =
      b.pressureTarget && sys.world.tick < b.pressureTarget.until
        ? b.pressureTarget.id
        : holdsFocus && sys.world.tick < (brain?.focusUntil ?? 0)
          ? brain?.focusId
          : 0;
    if (pressFocus && candidate.id !== pressFocus && distance > sys.rules.pressInterruptM) continue;
    if (distance >= nearest || !sys.hearing.notices(e, candidate.transform, candidate.id)) continue;
    // The corgi can alert an approaching group, but remains outside every bite
    // and damage target query. Its courier becomes the ordinary chase target.
    // A courier hidden in concealing cover is not given away by her corgi (PO 12-17).
    target = isCorgi(candidate)
      ? !courier.hidden && courier.health.current > 0 && !concealedAt(sys.world, courier.transform.x, courier.transform.z)
        ? courier
        : undefined
      : candidate;
    if (target) nearest = distance;
  }
  return target;
}
/** Drops the authored approach and chases the noticed target (the vision brain also clears its search and focus). */
function chaseNoticed(sys: ReactionsContext, e: EntitySnapshot, target: EntitySnapshot): void {
  const b = e.infected!,
    brain = b.human,
    order = sys.world.systems.infected!.authoredOrder(e.id);
  b.heardTargetId = target.id;
  b.state = 'chase';
  e.combat!.attacking = false;
  if (b.pressureTarget && b.pressureTarget.id !== target.id) delete b.pressureTarget;
  delete b.scripted;
  sys.world.systems.infected!.events.emit({ type: 'order.interrupted', tick: sys.world.tick, actorId: e.id });
  delete b.investigate;
  delete e.noiseTarget;
  if (!brain) return;
  brain.mode = 'chase';
  brain.targetId = target.id;
  brain.lockedAt = sys.world.tick;
  brain.seenX = target.transform.x;
  brain.seenZ = target.transform.z;
  brain.seenTick = sys.world.tick;
  brain.pauseUntil = 0;
  brain.looking = false;
  brain.distractionId = 0;
  brain.ignoreId = 0;
  brain.ignoreUntil = 0;
  brain.hasGoal = false;
  brain.search.completeApproach = false;
  // An old pressure assignment must not steal this sighting; a level may keep every press, or a gate-side press, on its focus.
  if (!sys.world.systems.infected!.retainsFocus(e.id, target.id)) {
    if (order?.holdsFocus) sys.world.systems.infected!.setAuthoredOrder(e.id, { ...order, holdsFocus: false });
    delete brain.focusId;
    delete brain.focusUntil;
    delete brain.focusBiasM;
  }
}
/** Phase 5: provocation by hits, the Alpha's sight/hearing acquisition and its territory leash. */
export function perceiveTargets(sys: ReactionsContext, e: EntitySnapshot, b: InfectedState): boolean {
  sys.world.systems.infected!.events.emit({ type: 'actor.perceiving', tick: sys.world.tick, actorId: e.id });
  const heldTarget = sys.world.systems.infected!.holdsTargeting(e.id, 'notice');
  const provoker = provokerOf(sys, b);
  if (provoker && !b.human && !heldTarget && !b.specialAttack && !e.emerging && !Status.stunned(e, sys.world.tick)) {
    b.heardTargetId = provoker.id;
    delete b.investigate;
    if (b.state === 'idle' || b.state === 'wander' || b.state === 'alerted' || b.state === 'attracted') {
      b.state = 'chase';
      e.combat!.attacking = false;
      b.grabUntil = 0;
    }
  }
  if (!!infectedTraits(e.archetype)?.alpha && !b.specialAttack && !heldTarget && !(provoker && !b.human) && alphaAcquire(sys, e, b))
    return true;
  return sys.world.hooks.infected?.territoryReturn?.(sys.world, e, provoker) ?? false;
}
/** A courier shot nearby retargets the body and starts its configured cooldown. */
export function answerCourierShot(sys: ReactionsContext, e: EntitySnapshot, b: InfectedState, refreshTicks: number): void {
  b.shotRefreshAt = sys.world.tick + refreshTicks;
  delete b.pressureTarget;
  if (b.human) {
    const gateApproach =
      b.human.focusId === 1 &&
      sys.world.systems.infected!.authoredOrder(e.id)?.holdsFocus === true &&
      sys.world.tick < (b.human.focusUntil ?? 0);
    rush(sys, e.id, sys.world.entities.get(1)!.transform, sys.world.tick + provokeTicks, gateApproach);
  } else {
    b.heardTargetId = 1;
    delete b.investigate;
  }
}
/** The Alpha's sight/hearing acquisition (authored sight also investigates or idles). True when it owns this tick. */
function alphaAcquire(sys: ReactionsContext, e: EntitySnapshot, b: InfectedState): boolean {
  const authoredSight = sys.rules.alphaAuthoredSight;
  const seen = authoredSight ? sys.hearing.closest(e, b.heardTargetId ?? 0) : sys.hearing.closestHeard(e);
  if (seen) {
    if (sys.world.systems.infected!.prepareAlphaAcquisition(e.id, seen)) return false;
    applyAlphaAcquisition(sys, e, b, seen);
  } else if (authoredSight) {
    b.heardTargetId = 0;
    e.combat!.attacking = false;
    if (b.investigate && sys.world.tick < b.until) {
      if (!Status.stunned(e, sys.world.tick) && dHypot(e.transform.x - b.investigate.x, e.transform.z - b.investigate.z) > 1.5)
        seek(sys, e, b.investigate);
      place(sys, e);
      return true;
    }
    delete b.investigate;
    b.state = 'idle';
  }
  return false;
}

/** Shared Alpha acquisition step used by ordinary perception and the one authored retargeting seam. */
export function applyAlphaAcquisition(
  sys: ReactionsContext,
  e: EntitySnapshot,
  b: InfectedState,
  seen: NonNullable<ReturnType<ReactionsContext['hearing']['closestHeard']>>,
  options: { retargetInChase?: boolean } = {},
): void {
  const newHeard = (b.heardTargetId || (b.state === 'chase' ? 1 : 0)) !== seen.id && !sys.hearing.sees(e, seen.position);
  delete b.investigate;
  b.heardTargetId = seen.id;
  if (b.state === 'attracted') b.state = 'idle';
  if (b.state === 'idle' || b.state === 'wander' || (options.retargetInChase !== false && newHeard && b.state === 'chase')) {
    const heard = !sys.hearing.sees(e, seen.position);
    alert(sys, e);
    if (newHeard) b.state = 'alerted';
    if (heard) {
      b.until = sys.world.tick + 36;
      roarTelegraph(sys, e);
    }
    alerted(sys, e, seen.id, heard ? 'hearing' : 'sight');
  }
}
/** A target outside the territory cancels the pursuit and walks the body home. True when it owns this tick. */
export function leashToTerritory(
  sys: ReactionsContext,
  e: EntitySnapshot,
  b: InfectedState,
  territory: NonNullable<InfectedState['territory']>,
): boolean {
  const target =
    b.specialAttack?.target ?? b.investigate ?? (b.heardTargetId ? sys.world.entities.get(b.heardTargetId)?.transform : undefined);
  if (!(target && dHypot(target.x - territory.x, target.z - territory.z) > territory.radius)) return false;
  cancelSpecial(sys, e.id);
  delete b.investigate;
  b.heardTargetId = 0;
  b.state = 'idle';
  e.combat!.attacking = false;
  if (!Status.stunned(e, sys.world.tick) && dHypot(e.transform.x - territory.x, e.transform.z - territory.z) > 1) seek(sys, e, territory);
  place(sys, e);
  return true;
}
