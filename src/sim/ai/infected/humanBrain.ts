import { barricadeTraitsOf } from '../../../data/barricades';
/**
 * Human brain: the vision/search brain every walking human infected uses in all levels (spec epic-19 5.2-5.4).
 * Speed tiers, herd turns, chase and the per-tick state machine. Perception, sight and herd cues are in awareness.ts,
 * search/wander/lures in humanSearch.ts, bites in bites.ts, steering in routing.ts.
 * Context (`HumanBrainContext`): active, director, hearing, hooks, humanPerception, infectedNav, rules,
 * speedTiers, world; plus what awareness.ts, bites.ts, bodies.ts, humanSearch.ts, melee.ts, routing.ts need.
 */
import { packIntent, spells, standM, yieldStrike } from './packIntent';
import { closeFootwork } from './pack';
import { infectedStrikes } from '../../../data/motionTimings';
import { infectedContactDistance } from '../CharacterSeparation';
import { infectedDef, humanReactionS, humanTierSpeed, type InfectedSpeedTier } from '../../../data/infected';
import { campaignTuning } from '../../../data/campaignTuning';
import type { HumanTarget, HumanTargetQuery } from '../../outbreak/types';
import { Perception } from '../Perception';
import { searchPlan, type HumanBrain } from '../Search';
import { Rng } from '../../../core/Rng';
import { agentRng, keyed, ordinalOf } from '../../world/AgentKeys';
import { onBeat } from '../../../core/agent';
import { Status } from '../../status/Status';
import { combatHeightReachable } from '../../targeting/height';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { perceive, sight, startSearch, type AwarenessContext } from './awareness';
import { windup, lungeStartRange, lungeRangeM, resolve, clearLastAttacker, lastAttackerWas, type MeleeContext } from './melee';
import { place, type BodiesContext } from './bodies';
import { attractedHuman, searchHuman, wanderHuman, look, goTo, type HumanSearchContext } from './humanSearch';
import { startBite, updateBite, endBite, type BitesContext } from './bites';
import { steerHuman, seek, type RoutingContext } from './routing';
import { updateHumanLure } from './lure';
import { ticks, ticksCeil } from '../../../core/maths';
import type { InfectedSystem } from './InfectedSystem';
import { dAtan2, dHypot, dSin, dCos } from '../../../core/deterministicMath';
import { restartStall } from '../../steering/route';
import { flankAim, isFlanker, mayFlank, prowl, prowlAim, ring, ringAim, ringMaxTan } from './pursuit';

export type HumanBrainContext = Pick<
  InfectedSystem,
  'active' | 'director' | 'hearing' | 'hooks' | 'humanPerception' | 'infectedNav' | 'rules' | 'speedTiers' | 'world'
> &
  AwarenessContext &
  BitesContext &
  BodiesContext &
  HumanSearchContext &
  MeleeContext &
  RoutingContext;

/** Apply the shared courier strike rule to a move observation; returns whether it started an attack. */
export function tryCourierStrike(
  sys: HumanBrainContext,
  e: EntitySnapshot,
  b: InfectedState,
  target: HumanTarget,
  reachM: number,
): boolean {
  if (target.kind !== 'player' || sys.world.tick < b.cooldown) return false;
  const distance = dHypot(target.position.x - e.transform.x, target.position.z - e.transform.z);
  if (distance > reachM || !(sys.humanPerception!.lineOfSight(e.transform, target.position) || distance <= 1.6)) return false;
  if (yieldStrike(sys.world, e)) return false;
  b.combo = 0;
  windup(sys, e);
  return true;
}

/** Apply the shared civilian contact test and bite when a human infected reaches a civilian during movement. */
export function tryCivilianContact(
  sys: HumanBrainContext,
  e: EntitySnapshot,
  b: InfectedState,
  target: HumanTarget,
  reachM: number,
): boolean {
  if (target.kind === 'player' || !b.human) return false;
  const victim = sys.world.entities.get(target.id);
  if (!victim || dHypot(target.position.x - e.transform.x, target.position.z - e.transform.z) > reachM) return false;
  if (!combatHeightReachable(e, victim) || !sys.humanPerception!.lineOfSight(e.transform, target.position)) return false;
  startBite(sys, e, b, b.human, target);
  return true;
}

/** Per-tier golden-ratio sequences (seeded start, stepped by the agent's spawn ordinal) that spread the human brain's speed jitter. */
export class SpeedTiers {
  readonly start = { frail: 0, average: 0, athletic: 0 };
}
/** Enables the shared human brain for future spawns; native campaign compositions enable it automatically. */
export function configureHumanBrain(sys: HumanBrainContext, humans?: HumanTargetQuery): Perception {
  if (!sys.humanPerception) {
    sys.humanPerception = sys.hearing;
    // Fixed per-tier starts keyed by the level seed (no shared stream whose position depends on other draws).
    for (const tier of ['frail', 'average', 'athletic'] as const)
      sys.speedTiers.start[tier] = new Rng(sys.world.seed, `infected-speed:${tier}`).next();
  }
  if (humans) sys.humanPerception.humans = humans;
  return sys.humanPerception;
}
export function initHumanBrain(sys: HumanBrainContext, e: EntitySnapshot, tier: InfectedSpeedTier): void {
  // Per-tier golden-ratio sequence from a seeded start, stepped by the agent's own spawn ordinal (no shared spawn count,
  // so another infected's spawn never moves this one's speed): jitter is spread over the run, fixed per entity, and
  // infected spawned together never share a speed (no synchronized group).
  const u = (sys.speedTiers.start[tier] + ordinalOf(e) * 0.6180339887498949) % 1,
    rng = agentRng(e);
  const brain: HumanBrain = e.infected!.human ?? {
    mode: 'wander',
    tier,
    runSpeed: 0,
    wanderSpeed: 0,
    targetId: 0,
    seenX: 0,
    seenZ: 0,
    seenTick: 0,
    headingX: 0,
    headingZ: 0,
    looking: false,
    lookYaw: 0,
    pauseUntil: 0,
    goalX: 0,
    goalZ: 0,
    hasGoal: false,
    search: searchPlan(),
    episodes: 0,
    distractionId: 0,
    biteTargetId: 0,
    homeX: 0,
    homeZ: 0,
    cueUntil: 0,
    cueYaw: 0,
    cueSource: 0,
    ignoreId: 0,
    ignoreUntil: 0,
  };
  const [low, high] = campaignTuning.infected.wanderSpeed;
  Object.assign(brain, {
    mode: 'wander',
    hearingUntil: 0,
    leashM: 0,
    tier,
    runSpeed: humanTierSpeed(tier, u),
    reaction: ticks(humanReactionS(u)),
    wanderSpeed: low + rng.next() * (high - low),
    targetId: 0,
    headingX: 0,
    headingZ: 0,
    looking: true,
    lookYaw: e.transform.yaw,
    pauseUntil: sys.world.tick + 20 + Math.floor(rng.next() * 40),
    hasGoal: false,
    episodes: 0,
    distractionId: 0,
    biteTargetId: 0,
    homeX: e.transform.x,
    homeZ: e.transform.z,
    cueUntil: 0,
    ignoreId: 0,
    ignoreUntil: 0,
  });
  const route = e.infected!;
  delete route.direct;
  delete route.retry;
  delete route.escape;
  restartStall(route, e.transform, sys.world.tick);
  brain.search.until = 0;
  e.infected!.human = brain;
  e.infected!.speed = brain.runSpeed;
  e.infected!.state = 'wander';
}
export function updateHuman(sys: HumanBrainContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const tick = sys.world.tick;
  if (Status.stunned(e, tick)) {
    if (brain.mode === 'bite') endBite(sys, e, b, brain, false);
    if (b.state === 'attack') {
      b.state = 'chase';
      e.combat!.attacking = false;
      resumeAfterAttack(brain);
    }
    return;
  }
  if (sys.world.systems.infected!.beginHumanTick(e.id)) return;
  if (b.state === 'attack') return updateHumanAttack(sys, e, b, brain);
  if (brain.mode === 'attack') resumeAfterAttack(brain);
  if (attackPursuitObstacle(sys, e, b, brain)) return;
  if (brain.mode === 'bite') {
    updateBite(sys, e, b, brain);
    return;
  }
  const lure = updateHumanLure(sys, e, b, brain);
  if (lure === 'owned') return;
  if (brain.cueUntil > 0) {
    herdTurn(sys, e, b, brain);
    place(sys, e);
    return;
  }
  if (lure !== 'released' && onBeat(keyed(e), tick, ticks(campaignTuning.infected.targetReevalS))) perceive(sys, e, b, brain);
  // A new chase gets a new flank allowance; a body that is not chasing does not flank.
  if (e.mind && (brain.mode !== 'chase' || brain.targetId !== 1)) delete e.mind;
  if (brain.mode !== 'chase' && (brain.flanking || brain.flankTicks)) {
    brain.flanking = false;
    brain.flankTicks = 0;
  }
  if (brain.mode === 'chase') chaseHuman(sys, e, b, brain);
  else if (brain.mode === 'attracted') attractedHuman(sys, e, b, brain);
  else if (brain.mode === 'search') searchHuman(sys, e, b, brain);
  else wanderHuman(sys, e, brain);
  place(sys, e);
}

/** Attack state: a lunge keeps closing during its visible warning; a resolved strike cools down (a missed lunge also pauses). */
function updateHumanAttack(sys: HumanBrainContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const tick = sys.world.tick;
  // Keep the approach moving during a visible warning. Planted windups
  // give a moving courier a free head start on every attack cycle.
  if (b.special === 'lunge' && !b.targetId && brain.targetId === 1 && tick < b.until) {
    const target = sys.world.entities.get(1)!;
    if (sys.humanPerception!.lineOfSight(e.transform, target.transform)) {
      steerHuman(sys, e, brain, target.transform, brain.runSpeed, true, true);
      place(sys, e);
    }
  }
  const attackTarget = sys.world.entities.get(b.targetId),
    attackCooldownTicks = attackTarget?.barricade ? barricadeTraitsOf(attackTarget.archetype).attackCooldownTicks : 0;
  if (!(tick >= b.until && (clearLastAttacker(), resolve(sys, e)))) return;
  // A lunge that missed (she side-stepped or outran it) costs a recovery beat: it stops and turns back onto her.
  // This is the dodge window of a run-away game now that the lunge homes and the chaser no longer loses her.
  if (
    (sys.world.level?.hooks?.infected?.lungeRecovery?.(sys.world, attackTarget) ?? true) &&
    b.special === 'lunge' &&
    !lastAttackerWas(e.id) &&
    brain.targetId === 1
  ) {
    const p = sys.world.entities.get(1)!.transform;
    brain.pauseUntil = tick + campaignTuning.infected.lungeRecoveryTicks;
    brain.looking = true;
    brain.lookYaw = -dAtan2(p.z - e.transform.z, p.x - e.transform.x);
  }
  if (b.strike) b.strike.endedAt = tick;
  b.state = 'chase';
  resumeAfterAttack(brain);
  b.cooldown = Math.max(
    b.cooldown,
    tick +
      Math.max(attackCooldownTicks, b.strike ? infectedStrikes[b.strike.move].recovery :
        ticks(campaignTuning.infected.attackCycleS) - ticksCeil(infectedDef(e.archetype).windup)),
  );
  e.combat!.attacking = false;
  // The lunge ends planted: bleed its 7 m/s impulse so the next step can turn back onto the courier at once.
  const m = e.locomotion,
    v = m ? dHypot(m.vx, m.vz) : 0;
  if (m && v > 2.5) {
    m.vx *= 2.5 / v;
    m.vz *= 2.5 / v;
    m.ax = m.az = 0;
  }
}

/** Restore the intent that owned movement before this attack windup. */
function resumeAfterAttack(brain: HumanBrain): void {
  brain.mode = brain.attackReturnMode ?? 'chase';
  delete brain.attackReturnMode;
}

/**
 * A declared pursuit obstacle can stop a remembered pursuit or assigned approach. Use the last sighting/assigned point,
 * never a hidden human's live position. True when the obstacle owns this tick.
 */
function attackPursuitObstacle(sys: HumanBrainContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): boolean {
  const pursuitObstacle = sys.world.level?.hooks?.infected?.pursuitObstacle;
  if (!pursuitObstacle) return false;
  const assignedApproach = brain.mode === 'attracted' && brain.hasGoal;
  if (!((brain.seenTick > 0 || assignedApproach) && (brain.mode === 'chase' || brain.mode === 'search' || brain.mode === 'attracted')))
    return false;
  const obstacle = sys.world.systems.barricades!.attackTarget(
    e,
    assignedApproach ? { x: brain.search.originX, z: brain.search.originZ } : { x: brain.seenX, z: brain.seenZ },
    target => pursuitObstacle(sys.world, target),
  );
  if (!obstacle) return false;
  if (!sys.world.systems.barricades!.withinReach(e, obstacle))
    steerHuman(sys, e, brain, sys.world.systems.barricades!.approach(e, obstacle), brain.runSpeed, false, false);
  else if (sys.world.tick >= b.cooldown) {
    windup(sys, e, obstacle);
    b.targetId = obstacle.id;
  }
  place(sys, e);
  return true;
}
export function herdTurn(sys: HumanBrainContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const tick = sys.world.tick,
    delta = dAtan2(dSin(brain.cueYaw - e.transform.yaw), dCos(brain.cueYaw - e.transform.yaw)),
    step = 10 / 60;
  e.transform.yaw += Math.abs(delta) <= step ? delta : Math.sign(delta) * step;
  if (Math.abs(delta) > step && tick < brain.cueUntil) return;
  brain.cueUntil = 0;
  const seen = sys.humanPerception!.closest(e, 0, sys.world.tick < brain.ignoreUntil ? brain.ignoreId : 0);
  if (seen && sight(sys, e, b, brain, seen)) return;
  if (brain.distractionId !== 0) return; // a car alarm outranks a cue that showed no human (visible human > distraction > wander)
  const rng = agentRng(e),
    run = 8 + rng.next() * 4,
    fx = dCos(brain.cueYaw),
    fz = -dSin(brain.cueYaw);
  goTo(sys, e.id, { x: e.transform.x + fx * run, z: e.transform.z + fz * run }, tick + ticks(2 + rng.next()), 0);
}
export function chaseHuman(sys: HumanBrainContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const target = sys.humanPerception!.humans.get(brain.targetId);
  if (!target) {
    startSearch(sys, e, brain, { x: brain.seenX, z: brain.seenZ }, { x: brain.headingX, z: brain.headingZ });
    return;
  }
  if (sys.world.tick < brain.pauseUntil) {
    look(sys, e, brain);
    return;
  }
  brain.looking = false;
  const victim = sys.world.entities.get(target.id);
  if (victim && !combatHeightReachable(e, victim)) {
    seek(sys, e, victim.transform, brain.runSpeed);
    return;
  }
  const distance = dHypot(target.position.x - e.transform.x, target.position.z - e.transform.z);
  if (target.kind === 'player') return chaseCourier(sys, e, b, brain, target, distance);
  // Civilians: runner lunge burst inside 2.5 m, then grab on contact.
  const lunge = lungeRangeM();
  const contact = e.combat!.radius + (sys.world.entities.get(target.id)?.combat?.radius ?? 0.35) + 0.3;
  const victimEntity = sys.world.entities.get(target.id);
  if (
    distance <= contact &&
    victimEntity &&
    combatHeightReachable(e, victimEntity) &&
    sys.humanPerception!.lineOfSight(e.transform, target.position)
  ) {
    // On a following squad member the infected land their normal melee hit, never a hold bite: officers stay a live,
    // reachable target for the whole pack and lose shown health on every contact (the last hit can still turn them).
    if ((sys.contactDamage.get(target.id)?.meleeScale ?? 0) > 0) {
      e.transform.yaw = -dAtan2(target.position.z - e.transform.z, target.position.x - e.transform.x);
      if (sys.world.tick >= b.cooldown) {
        b.combo = 0;
        windup(sys, e, victimEntity);
      }
      return;
    }
    startBite(sys, e, b, brain, target);
    return;
  }
  steerHuman(sys, e, brain, target.position, distance <= lunge ? Math.min(7, brain.runSpeed * 1.25) : brain.runSpeed, false, true);
  sys.world.systems.infected!.events.emit({ type: 'human.moved', tick: sys.world.tick, actorId: e.id, target, reachM: contact });
}

/** Chasing the courier: strike in lunge range with sight, hold at arm's reach, else close in. */
function chaseCourier(
  sys: HumanBrainContext,
  e: EntitySnapshot,
  b: InfectedState,
  brain: HumanBrain,
  target: HumanTarget,
  distance: number,
): void {
  const player = sys.world.entities.get(target.id)!;
  const intent = packIntent(sys.world, e, player, distance);
  const lunge = lungeStartRange(sys, e, player, lungeRangeM());
  const spell = sys.world.tick - (e.mind?.since ?? 0);
  if ((intent === 'wait' || intent === 'fall back' || intent === 'call') && spell < spells[intent] && distance > Math.max(lunge, standM(intent))) {
    if (intent === 'fall back') {
      const { x, z } = e.transform;
      steerHuman(sys, e, brain, { x: x + (x - target.position.x), z: z + (z - target.position.z) }, brain.wanderSpeed);
    }
    e.transform.yaw = -dAtan2(target.position.z - e.transform.z, target.position.x - e.transform.x);
    return;
  }
  if (intent === 'circle' && spell < prowl.ticks && distance > Math.max(lunge, prowl.fromM) && distance < prowl.toM && player.riding == null) {
    const aim = prowlAim(e.transform, target.position, keyed(e));
    if (sys.infectedNav.clear(aim.x, aim.z, e.combat!.radius) && sys.infectedNav.visible(e.transform, aim, e.combat!.radius)) {
      steerHuman(sys, e, brain, aim, prowl.speedMs);
      e.transform.yaw = -dAtan2(target.position.z - e.transform.z, target.position.x - e.transform.x);
      return;
    }
  }
  // Strike with clear sight, or at arm's reach even past a thin post/lamp (no frozen stand-off).
  const strikable = sys.humanPerception!.lineOfSight(e.transform, target.position) || distance <= 1.6;
  if (strikable && distance <= lunge && closeFootwork(sys, e, sys.world.entities.get(target.id)!, distance)) return;
  if (distance <= lunge && sys.world.tick >= b.cooldown && strikable) {
    if (yieldStrike(sys.world, e)) return;
    b.combo = 0;
    windup(sys, e);
    return;
  }
  // QA2-04: hold at arm's reach between swings instead of walking into the courier's body.
  if (distance < Math.min(lunge, Math.max(1.3, infectedContactDistance(e.combat!.radius))) && strikable) {
    restartStall(b, e.transform, sys.world.tick);
    e.transform.yaw = -dAtan2(target.position.z - e.transform.z, target.position.x - e.transform.x);
    return;
  }
  steerHuman(sys, e, brain, courierAim(sys, e, brain, target, distance, intent), brain.runSpeed, true, true);
  sys.world.systems.infected!.events.emit({ type: 'human.moved', tick: sys.world.tick, actorId: e.id, target, reachM: lunge });
}

/** The point this chaser runs at: around a courier standing or moving slowly, her own ring slot (pursuit.ts `ring`),
 * else (a running courier) a flanker's point beside her while the flank rules allow it, else the courier herself. A ring
 * or flank point on blocked ground falls back to the courier so the shared steering routes around it. */
function courierAim(
  sys: HumanBrainContext,
  e: EntitySnapshot,
  brain: HumanBrain,
  target: HumanTarget,
  distance: number,
  intent: ReturnType<typeof packIntent>,
): { x: number; z: number } {
  const agent = keyed(e);
  if (sys.world.entities.get(target.id)?.riding != null) {
    brain.flanking = false;
    return target.position;
  }
  const step = sys.world.systems.player?.locomotion.displacement,
    targetMs = step ? dHypot(step.x, step.z) * 60 : 0;
  // An authored press/focus order at the courier (breach spearheads, story arrivals) keeps its directed approach.
  const focused = brain.focusId === target.id && sys.world.tick < (brain.focusUntil ?? 0);
  if (targetMs < ring.slowMs && !focused) {
    brain.flanking = false;
    if (distance <= ring.commitM || distance > ring.farM) return target.position;
    const yaw = sys.world.entities.get(target.id)!.transform.yaw;
    // One that flanks goes wide round her to her back; already behind her it takes its own place.
    const ahead = (e.transform.x - target.position.x) * dCos(yaw) - (e.transform.z - target.position.z) * dSin(yaw);
    const bearing = intent === 'flank' && ahead > 0 ? Math.PI - yaw : undefined;
    if (intent === 'rush' && (e.feelings?.anger ?? 0) > 0.8) return target.position;
    const aim = ringAim(agent, e.transform, target.position, ringMaxTan(brain.runSpeed, targetMs), bearing);
    return sys.infectedNav.clear(aim.x, aim.z, e.combat!.radius) ? aim : target.position;
  }
  if (intent !== 'flank' && !isFlanker(agent)) return target.position;
  let others = 0;
  if (!brain.flanking)
    for (const o of sys.active)
      if (o !== e && o.health.current > 0 && o.infected?.human?.flanking && o.infected.human.targetId === target.id) others++;
  if (!mayFlank(distance, brain.runSpeed, targetMs, brain.flankTicks ?? 0, others)) {
    brain.flanking = false;
    return target.position;
  }
  const aim = flankAim(agent, e.transform, target.position);
  if (brain.aimClear === undefined || !brain.flanking || onBeat(agent, sys.world.tick, 10)) {
    const radius = e.combat!.radius;
    brain.aimClear = sys.infectedNav.clear(aim.x, aim.z, radius) && sys.infectedNav.visible(e.transform, aim, radius);
  }
  brain.flanking = brain.aimClear;
  if (!brain.flanking) return target.position;
  brain.flankTicks = (brain.flankTicks ?? 0) + 1;
  return aim;
}
