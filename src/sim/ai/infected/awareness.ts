/**
 * Perception glue between the world and both brains: hits that provoke, noise, alerts, authored pursuit orders,
 * the approach-party notice and the archetype target pick. The vision/hearing model itself lives in ../Perception.ts.
 */
import { isCorgi } from '../../npc/storyProtection';
import { campaignTuning } from '../../../data/campaignTuning';
import type { HumanBrain } from '../Search';
import { Status } from '../../combat/Status';
import { SCRIPTED_WALKER_NOTICE_M } from '../../outbreak/HouseEmergence';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { roarTelegraph } from './archetypeBrain';
import { place } from './bodies';
import { rush, press } from './humanSearch';
import { cancelSpecial } from './specials';
import { seek } from './routing';
import { provokeTicks, provokeFocusBiasM, provokeEngageM, provokeFocusTicks } from './constants';
import type { InfectedSystem } from './InfectedSystem';

/** Hits wake the victim even out of sight. The vision brain visits the hit-time shooter position once, then uses normal perception;
 * archetype brains pursue the shooter for 12 s after the last hit. Mega pursuit keeps its own orders. */
export function provoke(sys: InfectedSystem, target: EntitySnapshot, sourceId: number): void {
  const b = target.infected!,
    source = sys.world.entities.get(sourceId);
  if (!source || target.health.current <= 0 || b.pursuit || source.infected || !partyMember(source)) return;
  // A hit from the courier outranks a director assignment and whoever the infected was chasing. Bites already break off through grabHits.
  if (sourceId === 1) delete b.pressureTarget;
  if (b.pressureTarget && sys.world.tick < b.pressureTarget.until && sourceId !== b.pressureTarget.id) return;
  // A marching breach cohort keeps its courier assignment when a defender shoots it.
  if (sourceId !== 1 && sys.rules.authoredApproach && b.breachApproach && !b.l4FlankTarget) return;
  delete b.scripted;
  delete b.breachApproach;
  b.provoked = { id: source.id, until: sys.world.tick + provokeTicks };
  if (sourceId === 1 && b.human && engageCourier(sys, target, b.human, source)) return;
  // Active director pressure already owns this actor's attack move and target.
  if (b.human && !(b.human.focusId && sys.world.tick < (b.human.focusUntil ?? 0))) rush(sys, target.id, source.transform, b.provoked.until);
}
/** The shot human brain drops its survivor (or director focus), snaps toward the courier and chases her; a grab in contact is left to
 * finish/break off through the rescue rule (grabHits), after which `closest` prefers her through the focus bias. */
export function engageCourier(sys: InfectedSystem, target: EntitySnapshot, brain: HumanBrain, courier: EntitySnapshot): boolean {
  const b = target.infected!,
    tick = sys.world.tick;
  // Only a close shot redirects; a far one keeps the level's authored flow and the 12 s provocation.
  if (Math.hypot(courier.transform.x - target.transform.x, courier.transform.z - target.transform.z) > provokeEngageM) return false;
  const until = Math.min(b.provoked!.until, tick + provokeFocusTicks);
  brain.focusId = 1;
  brain.focusUntil = until;
  brain.focusBiasM = provokeFocusBiasM;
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
  brain.lookYaw = -Math.atan2(courier.transform.z - target.transform.z, courier.transform.x - target.transform.x);
  brain.pauseUntil = tick + 9;
  brain.hearingUntil = tick + 9;
  brain.ignoreId = 0;
  brain.ignoreUntil = 0;
  return true;
}
export function provokerOf(sys: InfectedSystem, b: InfectedState): EntitySnapshot | undefined {
  const p = b.provoked;
  if (!p) return undefined;
  const source = sys.world.entities.get(p.id);
  if (sys.world.tick >= p.until || !source || source.health.current <= 0 || source.hidden) {
    delete b.provoked;
    return undefined;
  }
  return source;
}
/** Hearing ignores facing; sight uses a 110° cone and collider line of sight. */
export function hearNoise(sys: InfectedSystem, position: { x: number; z: number }, radius: number, loud = false, sourceId?: number): void {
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
        Math.hypot(e.transform.x - position.x, e.transform.z - position.z) > radius ||
        sys.world.combat?.effects.inSmoke(e.transform)
      )
        continue;
      // A breach cohort routed to the courier keeps its wire, vault or inside leg when she fires
      // (an exterior leg may take the heard shortcut, except on the low tier).
      if (
        sys.rules.authoredApproach &&
        b.breachApproach &&
        (sys.director.tier === 'low' || b.breachApproach !== 'outside') &&
        (b.pressureTarget?.id ?? b.human?.focusId ?? b.l4FlankTarget ?? 1) === source.id
      )
        continue;
      delete b.scripted;
      delete b.breachApproach;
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
  const heard = rules.shotHearingM === null ? radius : Math.min(radius, rules.shotHearingM);
  for (const e of sys.active)
    if (e.health.current > 0 && Math.hypot(e.transform.x - position.x, e.transform.z - position.z) <= heard) {
      if (sourceId !== undefined && sys.world.combat?.effects.inSmoke(e.transform)) continue;
      if (sourceId !== undefined && (e.infected!.state === 'idle' || e.infected!.state === 'wander')) alerted(sys, e, sourceId, 'noise');
      if (loud && e.archetype === 'infected.crow') {
        e.infected!.state = 'scatter';
        e.infected!.scatterUntil = sys.world.tick + 300;
      } else if (e.infected!.human && source && partyMember(source)) {
        if (rules.shotRushM === null || Math.hypot(e.transform.x - position.x, e.transform.z - position.z) <= rules.shotRushM)
          rush(sys, e.id, position, sys.world.tick + 360);
      } else alert(sys, e);
    }
}
export function alert(sys: InfectedSystem, entity: EntitySnapshot): void {
  if (entity.infected!.state === 'idle' || entity.infected!.state === 'wander') {
    entity.infected!.state = 'alerted';
    entity.infected!.until = sys.world.tick + 6;
  }
}
export function alerted(sys: InfectedSystem, e: EntitySnapshot, sourceId: number, cause: 'hearing' | 'sight' | 'noise'): void {
  sys.world.events.emit({ type: 'ai.alerted', tick: sys.world.tick, sourceId, targetId: e.id, cause, position: { ...e.transform } });
}
/** Mission-authored assaults can begin with actors outside perception range. Start an ordinary pursuit after their entrance route. */
export function pursueTarget(sys: InfectedSystem, id: number, targetId: number, focusBiasM?: number, authoredAssault = false): boolean {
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
  delete b.breachApproach;
  delete b.investigate;
  delete e.noiseTarget;
  b.state = 'wander';
  b.targetId = 0;
  b.heardTargetId = 0;
  e.combat!.attacking = false;
  return press(sys, id, targetId, sys.world.tick + 3600, focusBiasM, authoredAssault);
}
/** Authored travel never disables the ordinary senses. Only the courier's party
 * interrupts a set-piece approach; distant camp defenders keep their authored battle. */
export function noticeDuringApproach(sys: InfectedSystem, e: EntitySnapshot, courier: EntitySnapshot): void {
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
    Status.stunned(e, sys.world.tick)
  )
    return;
  const courierDistance = Math.hypot(e.transform.x - courier.transform.x, e.transform.z - courier.transform.z);
  if (
    sys.rules.authoredApproach &&
    b.breachApproach &&
    b.scripted &&
    (courierDistance > 3 || !sys.world.combat!.query.visible(e.transform, courier.transform))
  )
    return;
  if (sys.rules.authoredApproach && b.breachApproach && b.scripted) {
    const assigned = sys.world.entities.get(b.pressureTarget?.id ?? brain?.focusId ?? b.l4FlankTarget ?? 1) ?? courier;
    // Hearing the courtyard through a reception shed must not cancel the
    // routed breach leg and strand this body in the shared direct chase flow.
    if (
      Math.hypot(e.transform.x - assigned.transform.x, e.transform.z - assigned.transform.z) > 3 ||
      !sys.world.combat!.query.visible(e.transform, assigned.transform)
    )
      return;
  }
  const target = approachNoticeTarget(sys, e, courier, courierDistance);
  if (!target) return;
  chaseNoticed(sys, e, target);
  alerted(sys, e, target.id, sys.hearing.sees(e, target.transform) ? 'sight' : 'hearing');
}

/** A scripted walker notices the courier close by; otherwise the nearest noticed party member (the corgi stands for its courier). */
function approachNoticeTarget(
  sys: InfectedSystem,
  e: EntitySnapshot,
  courier: EntitySnapshot,
  courierDistance: number,
): EntitySnapshot | undefined {
  const b = e.infected!,
    brain = b.human;
  const courierNotice =
    !!b.scripted &&
    !courier.hidden &&
    courier.health.current > 0 &&
    courierDistance <= SCRIPTED_WALKER_NOTICE_M &&
    (!sys.rules.authoredApproach || sys.world.combat!.query.visible(e.transform, courier.transform));
  if (courierNotice) return courier;
  let target: EntitySnapshot | undefined,
    nearest = Infinity;
  for (const candidate of sys.approachParty) {
    const distance = Math.hypot(candidate.transform.x - e.transform.x, candidate.transform.z - e.transform.z);
    // Gate-side sprinters retain their announced courier approach. A person at actual grab contact still interrupts it.
    const gateFocus =
      b.pressureTarget && sys.world.tick < b.pressureTarget.until
        ? b.pressureTarget.id
        : brain?.focusBiasM === 30 && sys.world.tick < (brain.focusUntil ?? 0)
          ? brain.focusId
          : 0;
    if (sys.rules.gatePress && gateFocus && candidate.id !== gateFocus && distance > 1.5) continue;
    if (distance >= nearest || !sys.hearing.notices(e, candidate.transform, candidate.id)) continue;
    // The corgi can alert an approaching group, but remains outside every bite
    // and damage target query. Its courier becomes the ordinary chase target.
    target = isCorgi(candidate) ? (!courier.hidden && courier.health.current > 0 ? courier : undefined) : candidate;
    if (target) nearest = distance;
  }
  return target;
}

/** Drops the authored approach and chases the noticed target (the vision brain also clears its search and focus). */
function chaseNoticed(sys: InfectedSystem, e: EntitySnapshot, target: EntitySnapshot): void {
  const b = e.infected!,
    brain = b.human;
  b.heardTargetId = target.id;
  b.state = 'chase';
  e.combat!.attacking = false;
  if (b.pressureTarget && b.pressureTarget.id !== target.id) delete b.pressureTarget;
  delete b.scripted;
  delete b.breachApproach;
  delete b.investigate;
  delete e.noiseTarget;
  if (!brain) return;
  brain.mode = 'chase';
  brain.targetId = target.id;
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
  const rules = sys.rules,
    keeps = rules.sightingKeepsFocus;
  const retainsCourierFocus = keeps === 'always' || (rules.gatePress && brain.focusBiasM === 30);
  if (keeps === 'none' || (!retainsCourierFocus && brain.focusId !== target.id)) {
    delete brain.focusId;
    delete brain.focusUntil;
    delete brain.focusBiasM;
  }
}
export function partyMember(e: EntitySnapshot): boolean {
  return (
    e.id === 1 ||
    !!e.companion ||
    (!!e.escort && !e.escort.child && !['dead', 'downed'].includes(e.escort.state)) ||
    e.civilian?.survivor?.mode === 'follow' ||
    e.civilian?.ally?.follow?.targetId === 1
  );
}
/** Phase 5: provocation by hits, the Alpha's sight/hearing acquisition and its territory leash. */
export function perceiveTargets(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState): boolean {
  if (
    sys.rules.answersCourierShots &&
    sys.world.tick >= (b.l8ShotRefreshAt ?? 0) &&
    sys.hearing.courierShotNearby(e) &&
    !b.pursuit &&
    !b.specialAttack &&
    !e.emerging
  )
    answerCourierShot(sys, e, b);
  const provoker = provokerOf(sys, b);
  if (provoker && !b.human && !b.pursuit && !b.specialAttack && !e.emerging && !Status.stunned(e, sys.world.tick)) {
    b.heardTargetId = provoker.id;
    delete b.investigate;
    if (b.state === 'idle' || b.state === 'wander' || b.state === 'alerted' || b.state === 'attracted') {
      b.state = 'chase';
      e.combat!.attacking = false;
      b.grabUntil = 0;
    }
  }
  if (e.archetype === 'infected.alpha' && !b.specialAttack && !b.pursuit && !(provoker && !b.human) && alphaAcquire(sys, e, b)) return true;
  const territory = provoker ? undefined : b.territory;
  return !!territory && leashToTerritory(sys, e, b, territory);
}

/** A courier shot nearby re-targets the body on her (at most once a second). */
function answerCourierShot(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState): void {
  b.l8ShotRefreshAt = sys.world.tick + 60;
  delete b.pressureTarget;
  if (b.human) {
    const gateApproach = b.human.focusId === 1 && b.human.focusBiasM === 30 && sys.world.tick < (b.human.focusUntil ?? 0);
    rush(sys, e.id, sys.world.entities.get(1)!.transform, sys.world.tick + provokeTicks, gateApproach);
  } else {
    b.heardTargetId = 1;
    delete b.investigate;
  }
}

/** The Alpha's sight/hearing acquisition (authored sight also investigates or idles). True when it owns this tick. */
function alphaAcquire(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState): boolean {
  const authoredSight = sys.rules.alphaAuthoredSight;
  const seen = authoredSight ? sys.hearing.closest(e, b.heardTargetId ?? 0) : sys.hearing.closestHeard(e);
  if (seen) {
    const newHeard =
      sys.rules.alphaRetargetsByHearing &&
      (b.heardTargetId || (b.state === 'chase' ? 1 : 0)) !== seen.id &&
      !sys.hearing.sees(e, seen.position);
    delete b.investigate;
    b.heardTargetId = seen.id;
    if (b.state === 'attracted') b.state = 'idle';
    if (b.state === 'idle' || b.state === 'wander' || (newHeard && b.state === 'chase')) {
      const heard = !sys.hearing.sees(e, seen.position);
      alert(sys, e);
      if (newHeard) b.state = 'alerted';
      if (heard) {
        b.until = sys.world.tick + 36;
        roarTelegraph(sys, e);
      }
      alerted(sys, e, seen.id, heard ? 'hearing' : 'sight');
    }
  } else if (authoredSight) {
    b.heardTargetId = 0;
    e.combat!.attacking = false;
    if (b.investigate && sys.world.tick < b.until) {
      if (!Status.stunned(e, sys.world.tick) && Math.hypot(e.transform.x - b.investigate.x, e.transform.z - b.investigate.z) > 1.5)
        seek(sys, e, b.investigate);
      place(sys, e);
      return true;
    }
    delete b.investigate;
    b.state = 'idle';
  }
  return false;
}

/** A target outside the territory cancels the pursuit and walks the body home. True when it owns this tick. */
function leashToTerritory(
  sys: InfectedSystem,
  e: EntitySnapshot,
  b: InfectedState,
  territory: NonNullable<InfectedState['territory']>,
): boolean {
  const target =
    b.specialAttack?.target ?? b.investigate ?? (b.heardTargetId ? sys.world.entities.get(b.heardTargetId)?.transform : undefined);
  if (!(target && Math.hypot(target.x - territory.x, target.z - territory.z) > territory.radius)) return false;
  cancelSpecial(sys, e.id);
  delete b.investigate;
  b.heardTargetId = 0;
  b.state = 'idle';
  e.combat!.attacking = false;
  if (!Status.stunned(e, sys.world.tick) && Math.hypot(e.transform.x - territory.x, e.transform.z - territory.z) > 1)
    seek(sys, e, territory);
  place(sys, e);
  return true;
}
/** Existing archetype vision: 110 degrees / 14 m, weather, light and smoke unchanged. */
export function seesPlayer(sys: InfectedSystem, e: EntitySnapshot, player: EntitySnapshot): boolean {
  const dx = player.transform.x - e.transform.x,
    dz = player.transform.z - e.transform.z,
    distance = Math.hypot(dx, dz);
  const range = 14 * (sys.world.weather?.modifiers.infectedSight ?? 1) * (sys.world.lightPower?.sightMultiplier(player.transform) ?? 1);
  const concealedM = sys.rules.concealedSightM,
    hooks = sys.hooks;
  const concealed = (p: { x: number; z: number }) => !!hooks.sight?.concealedAt?.(sys.world, p.x, p.z);
  return (
    distance <= (concealedM === null ? range : Math.min(range, concealed(e.transform) || concealed(player.transform) ? concealedM : 14)) &&
    !(concealedM !== null && hooks.sight?.blocked?.(sys.world, e.transform, player.transform)) &&
    (distance === 0 || (dx * Math.cos(e.transform.yaw) - dz * Math.sin(e.transform.yaw)) / distance >= Math.cos((55 * Math.PI) / 180)) &&
    sys.world.combat!.query.visible(e.transform, player.transform) &&
    !sys.world.combat!.effects.smokeBlocks(e.transform, player.transform)
  );
}
