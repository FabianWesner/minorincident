/**
 * Human brain: the vision/search brain every walking human infected uses in all levels (spec epic-19 5.2-5.4).
 * Perception, herd cues, sight, chase and the per-tick state machine. Search/wander/lures are in humanSearch.ts,
 * bites in bites.ts, steering in routing.ts.
 */
import { infectedContactDistance } from '../CharacterSeparation';
import { infectedDef, l1ReactionS, l1TierSpeed, type InfectedSpeedTier } from '../../../data/infected';
import { campaignTuning } from '../../../data/campaignTuning';
import type { HumanTarget, HumanTargetQuery } from '../../outbreak/types';
import { Perception } from '../Perception';
import { searchPlan, type HumanBrain } from '../Search';
import { Rng } from '../../../core/Rng';
import { Status } from '../../combat/Status';
import { combatHeightReachable } from '../../combat/height';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { alerted } from './perception';
import { windup, lungeStartRange, lungeRangeM, resolve } from './melee';
import { place } from './bodies';
import { startSearch, attractedHuman, searchHuman, wanderHuman, look, goTo } from './humanSearch';
import { startBite, updateBite, endBite } from './bites';
import { missionRules } from '../../missions/levelRules';
import { steerHuman, seek } from './routing';
import { hearingReactionTicks } from './constants';
import { ticks } from '../../../core/maths';
import type { InfectedSystem } from './InfectedSystem';

/** Enables the shared human brain for future spawns; native campaign compositions enable it automatically. */
export function configureHumanBrain(sys: InfectedSystem, humans?: HumanTargetQuery): Perception {
  if (!sys.humanPerception) {
    sys.humanPerception = sys.hearing;
    sys.humanRng = new Rng(sys.world.seed, 'infected-l1');
    for (const tier of ['frail', 'average', 'athletic'] as const) sys.tierStart[tier] = sys.humanRng.next();
  }
  if (humans) sys.humanPerception.humans = humans;
  return sys.humanPerception;
}
export function initHumanBrain(sys: InfectedSystem, e: EntitySnapshot, tier: InfectedSpeedTier): void {
  // Per-tier golden-ratio sequence from a seeded start: jitter is uniform over the run, fixed per entity, and
  // infected of one tier spawned together never share a speed (no synchronized group).
  const u = (sys.tierStart[tier] + sys.tierCount[tier]++ * 0.6180339887498949) % 1,
    rng = sys.humanRng!;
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
    direct: false,
    directTick: -1,
    directX: 0,
    directZ: 0,
    homeX: 0,
    homeZ: 0,
    cueUntil: 0,
    cueYaw: 0,
    cueSource: 0,
    stuckX: 0,
    stuckZ: 0,
    stuckTick: 0,
    stuckCount: 0,
    ignoreId: 0,
    ignoreUntil: 0,
  };
  const [low, high] = campaignTuning.infected.wanderSpeed;
  Object.assign(brain, {
    mode: 'wander',
    hearingUntil: 0,
    leashM: 0,
    tier,
    runSpeed: l1TierSpeed(tier, u),
    reaction: ticks(l1ReactionS(u)),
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
    directTick: -1,
    homeX: e.transform.x,
    homeZ: e.transform.z,
    cueUntil: 0,
    stuckTick: sys.world.tick,
    stuckCount: 0,
    ignoreId: 0,
    ignoreUntil: 0,
    routeAt: 0,
    escapeUntil: 0,
  });
  brain.search.until = 0;
  e.infected!.human = brain;
  e.infected!.speed = brain.runSpeed;
  e.infected!.state = 'wander';
}
export function updateHuman(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const tick = sys.world.tick;
  if (Status.stunned(e, tick)) {
    if (brain.mode === 'bite') endBite(sys, e, b, brain, false);
    if (b.state === 'attack') {
      b.state = 'chase';
      e.combat!.attacking = false;
    }
    return;
  }
  if (sys.hooks.drivesActor?.(sys.world, e, 'human-brain')) return;
  if (b.state === 'attack') return updateHumanAttack(sys, e, b, brain);
  if (attackMetroGate(sys, e, b, brain)) return;
  if (brain.mode === 'bite') {
    updateBite(sys, e, b, brain);
    return;
  }
  if (brain.cueUntil > 0) {
    herdTurn(sys, e, b, brain);
    place(sys, e);
    return;
  }
  if ((tick + e.id) % ticks(campaignTuning.infected.targetReevalS) === 0) perceive(sys, e, b, brain);
  if (brain.mode === 'chase') chaseHuman(sys, e, b, brain);
  else if (brain.mode === 'attracted') attractedHuman(sys, e, b, brain);
  else if (brain.mode === 'search') searchHuman(sys, e, b, brain);
  else wanderHuman(sys, e, brain);
  place(sys, e);
}

/** Attack state: a lunge keeps closing during its visible warning; a resolved strike cools down (a missed lunge also pauses). */
function updateHumanAttack(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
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
  const serviceGate = sys.world.entities.get(b.targetId)?.archetype === 'l6.service-gate';
  if (!(tick >= b.until && ((sys.struck = 0), resolve(sys, e)))) return;
  // A lunge that missed (she side-stepped or outran it) costs a recovery beat: it stops and turns back onto her.
  // This is the dodge window of a run-away game now that the lunge homes and the chaser no longer loses her.
  if (!serviceGate && b.special === 'lunge' && sys.struck !== e.id && brain.targetId === 1) {
    const p = sys.world.entities.get(1)!.transform;
    brain.pauseUntil = tick + 30;
    brain.looking = true;
    brain.lookYaw = -Math.atan2(p.z - e.transform.z, p.x - e.transform.x);
  }
  b.state = 'chase';
  b.cooldown = Math.max(
    b.cooldown,
    tick + (serviceGate ? 60 : Math.max(0, ticks(campaignTuning.infected.attackCycleS) - Math.ceil(infectedDef(e.archetype).windup * 60))),
  );
  e.combat!.attacking = false;
  // The lunge ends planted: bleed its 7 m/s impulse so the next step can turn back onto the courier at once.
  const m = e.locomotion,
    v = m ? Math.hypot(m.vx, m.vz) : 0;
  if (m && v > 2.5) {
    m.vx *= 2.5 / v;
    m.vz *= 2.5 / v;
    m.ax = m.az = 0;
  }
}

/**
 * Metro gates stop a remembered pursuit or an assigned entrance approach. Use the last sighting/assigned point, never
 * a hidden human's live position. True when the gate owns this tick.
 */
function attackMetroGate(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): boolean {
  const metroApproach = brain.mode === 'attracted' && brain.hasGoal,
    gate = missionRules(sys.world).infected.gateBreaker;
  if (!(gate && (brain.seenTick > 0 || metroApproach) && (brain.mode === 'chase' || brain.mode === 'search' || brain.mode === 'attracted')))
    return false;
  const obstacle = sys.world.barricades!.attackTarget(
    e,
    metroApproach ? { x: brain.search.originX, z: brain.search.originZ } : { x: brain.seenX, z: brain.seenZ },
  );
  if (obstacle?.archetype !== gate) return false;
  if (!sys.world.barricades!.withinReach(e, obstacle))
    steerHuman(sys, e, brain, sys.world.barricades!.approach(e, obstacle), brain.runSpeed, false, false);
  else if (sys.world.tick >= b.cooldown) {
    windup(sys, e, obstacle);
    b.targetId = obstacle.id;
  }
  place(sys, e);
  return true;
}
/** Re-evaluates the closest visible human (0.25 s cadence); losing every human while chasing starts a search. */
export function perceive(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  // Metro arrivals must enter the defence before selecting seated bystanders.
  // The courier and following party can still interrupt via noticeDuringApproach.
  const hold = sys.rules.arrivalHold;
  if (
    brain.mode === 'attracted' &&
    brain.search.completeApproach &&
    (hold === 'always' ||
      ((hold === 'courier-focus' || (hold === 'gate-press' && brain.focusBiasM === 30)) &&
        brain.focusId === 1 &&
        sys.world.tick < (brain.focusUntil ?? 0)))
  )
    return;
  const seen = sys.humanPerception!.closest(
    e,
    brain.mode === 'chase' ? brain.targetId : 0,
    sys.world.tick < brain.ignoreUntil ? brain.ignoreId : 0,
  );
  if (seen && sight(sys, e, b, brain, seen)) return;
  if (brain.mode === 'chase') startSearch(sys, b, brain, { x: brain.seenX, z: brain.seenZ }, { x: brain.headingX, z: brain.headingZ });
  else herdCue(sys, e, brain);
}
/**
 * Herd cue: an infected that SEES another infected chasing or biting (cone + LOS) snaps toward
 * the attacker's running direction (~0.3 s), then looks again; with no human in view it follows that heading for a
 * few seconds. Sight only: the cue is a visible attacker, so chains propagate naturally.
 */
export function herdCue(sys: InfectedSystem, e: EntitySnapshot, brain: HumanBrain): void {
  // A visible victim may interrupt an approach; another infected's heading must not erase its authored destination.
  if (brain.mode === 'attracted' && brain.search.completeApproach) return;
  sys.query.x = e.transform.x;
  sys.query.z = e.transform.z;
  sys.query.r = sys.humanPerception!.rangeM;
  sys.world.spatial.query(sys.query, sys.neighbors, false);
  // Sort only potential cues, retaining the original lowest-ID visible choice.
  let count = 0;
  for (const id of sys.neighbors) {
    const other = sys.world.entities.get(id),
      ob = other?.infected?.human;
    if (
      other &&
      other !== e &&
      ob &&
      other.health.current > 0 &&
      (ob.mode === 'chase' || ob.mode === 'bite' || other.infected!.state === 'attack')
    )
      sys.neighbors[count++] = id;
  }
  sys.neighbors.length = count;
  sys.neighbors.sort((a, b) => a - b);
  for (const id of sys.neighbors) {
    const other = sys.world.entities.get(id),
      ob = other?.infected?.human;
    if (
      !other ||
      other === e ||
      !ob ||
      other.health.current <= 0 ||
      (ob.mode !== 'chase' && ob.mode !== 'bite' && other.infected!.state !== 'attack')
    )
      continue;
    if (!sys.humanPerception!.sees(e, other.transform)) continue;
    const v = other.locomotion,
      speed = v ? Math.hypot(v.vx, v.vz) : 0;
    brain.cueYaw = speed > 0.3 ? -Math.atan2(v!.vz, v!.vx) : other.transform.yaw;
    brain.cueUntil = sys.world.tick + 24;
    brain.cueSource = other.id;
    brain.looking = true;
    brain.lookYaw = brain.cueYaw;
    return;
  }
}
export function herdTurn(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const tick = sys.world.tick,
    delta = Math.atan2(Math.sin(brain.cueYaw - e.transform.yaw), Math.cos(brain.cueYaw - e.transform.yaw)),
    step = 10 / 60;
  e.transform.yaw += Math.abs(delta) <= step ? delta : Math.sign(delta) * step;
  if (Math.abs(delta) > step && tick < brain.cueUntil) return;
  brain.cueUntil = 0;
  const seen = sys.humanPerception!.closest(e, 0, sys.world.tick < brain.ignoreUntil ? brain.ignoreId : 0);
  if (seen && sight(sys, e, b, brain, seen)) return;
  if (brain.distractionId !== 0) return; // a car alarm outranks a cue that showed no human (visible human > distraction > wander)
  const rng = sys.humanRng!,
    run = 8 + rng.next() * 4,
    fx = Math.cos(brain.cueYaw),
    fz = -Math.sin(brain.cueYaw);
  goTo(sys, e.id, { x: e.transform.x + fx * run, z: e.transform.z + fz * run }, tick + ticks(2 + rng.next()), 0);
}
export function sight(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: HumanBrain, seen: HumanTarget): boolean {
  const tick = sys.world.tick,
    heard = !sys.humanPerception!.sees(e, seen.position);
  if (brain.mode === 'chase' && brain.targetId === seen.id) {
    const dx = seen.position.x - brain.seenX,
      dz = seen.position.z - brain.seenZ,
      d = Math.hypot(dx, dz);
    if (d > 0.05) {
      brain.headingX = dx / d;
      brain.headingZ = dz / d;
    }
  } else {
    // A fresh sighting from calm: a brief readable "notice" beat (stop, snap toward the human), then the run.
    // Searching infected are already hunting and re-acquire without it.
    const reacting = brain.mode === 'wander' || (brain.mode === 'search' && brain.distractionId !== 0) || brain.mode === 'attracted';
    if (reacting) {
      brain.pauseUntil = tick + (heard ? hearingReactionTicks : 12 + (brain.reaction ?? 0));
      brain.looking = true;
      brain.lookYaw = -Math.atan2(seen.position.z - e.transform.z, seen.position.x - e.transform.x);
    }
    brain.hearingUntil = heard && reacting ? tick + hearingReactionTicks : 0;
    brain.headingX = brain.headingZ = 0;
    brain.distractionId = 0;
    brain.cueUntil = 0;
    alerted(sys, e, seen.id, heard ? 'hearing' : 'sight');
  }
  brain.mode = 'chase';
  b.state = 'chase';
  brain.targetId = seen.id;
  brain.seenX = seen.position.x;
  brain.seenZ = seen.position.z;
  brain.seenTick = tick;
  return true;
}
export function chaseHuman(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const target = sys.humanPerception!.humans.get(brain.targetId);
  if (!target) {
    startSearch(sys, b, brain, { x: brain.seenX, z: brain.seenZ }, { x: brain.headingX, z: brain.headingZ });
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
  const distance = Math.hypot(target.position.x - e.transform.x, target.position.z - e.transform.z);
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
    // On a following squad member the infected also land their normal melee hit, not only bites.
    if (sys.hooks.squadMember?.(sys.world, target.id) && ((e.id + ((sys.world.tick / 120) | 0)) & 1) === 0) {
      e.transform.yaw = -Math.atan2(target.position.z - e.transform.z, target.position.x - e.transform.x);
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
  // The level may also resolve contact reached during this move on the high tier (separation runs afterwards).
  if (
    sys.rules.contactBiteOnMove &&
    sys.director.tier === 'high' &&
    Math.hypot(target.position.x - e.transform.x, target.position.z - e.transform.z) <= contact &&
    victimEntity &&
    combatHeightReachable(e, victimEntity) &&
    sys.humanPerception!.lineOfSight(e.transform, target.position)
  )
    startBite(sys, e, b, brain, target);
}

/** Chasing the courier: strike in lunge range with sight, hold at arm's reach, take a ring slot, else close in. */
function chaseCourier(
  sys: InfectedSystem,
  e: EntitySnapshot,
  b: InfectedState,
  brain: HumanBrain,
  target: HumanTarget,
  distance: number,
): void {
  const lunge = lungeStartRange(sys, e, sys.world.entities.get(target.id)!, lungeRangeM());
  // Strike with clear sight, or at arm's reach even past a thin post/lamp (no frozen stand-off).
  const strikable = sys.humanPerception!.lineOfSight(e.transform, target.position) || distance <= 1.6;
  if (distance <= lunge && sys.world.tick >= b.cooldown && strikable) {
    b.combo = 0;
    windup(sys, e);
    return;
  }
  // QA2-04: hold at arm's reach between swings instead of walking into the courier's body.
  if (distance < Math.min(lunge, Math.max(1.3, infectedContactDistance(e.combat!.radius))) && strikable) {
    brain.stuckTick = sys.world.tick;
    brain.stuckX = e.transform.x;
    brain.stuckZ = e.transform.z;
    e.transform.yaw = -Math.atan2(target.position.z - e.transform.z, target.position.x - e.transform.x);
    return;
  }
  if (
    distance > 1.7 &&
    distance < 7 &&
    missionRules(sys.world).infected.courierRingSlots &&
    courierStill(sys) &&
    takeRingSlot(sys, e, brain, target, distance)
  )
    return;
  steerHuman(sys, e, brain, target.position, brain.runSpeed, true, true);
  // A level may have a short retreat lunge. Resolve reaching it during this
  // move before crowd separation can push the runner outside it again.
  if (
    sys.hooks.retreatLunge?.(sys.world, sys.director.tier) &&
    sys.world.tick >= b.cooldown &&
    Math.hypot(target.position.x - e.transform.x, target.position.z - e.transform.z) <= lunge &&
    (sys.humanPerception!.lineOfSight(e.transform, target.position) ||
      Math.hypot(target.position.x - e.transform.x, target.position.z - e.transform.z) <= 1.6)
  ) {
    b.combo = 0;
    windup(sys, e);
  }
}

/** L4: around a still courier, chasers take ring slots (outer rings past eight) instead of piling into a mound. True when handled. */
function takeRingSlot(sys: InfectedSystem, e: EntitySnapshot, brain: HumanBrain, target: HumanTarget, distance: number): boolean {
  let ahead = 0;
  const d2 = distance * distance;
  for (const o of sys.active)
    if (
      o !== e &&
      o.health.current > 0 &&
      o.infected?.human?.targetId === 1 &&
      (o.transform.x - target.position.x) ** 2 + (o.transform.z - target.position.z) ** 2 < d2
    )
      ahead++;
  const ring = Math.min(4.7, 1.4 + 1.1 * Math.floor(ahead / 8));
  const slot = (e.id * 2.399963) % (Math.PI * 2),
    bearing = Math.atan2(e.transform.z - target.position.z, e.transform.x - target.position.x);
  const a = bearing + Math.max(-1.6, Math.min(1.6, Math.atan2(Math.sin(slot - bearing), Math.cos(slot - bearing))));
  sys.ringPoint.x = target.position.x + Math.cos(a) * ring;
  sys.ringPoint.z = target.position.z + Math.sin(a) * ring;
  if (ring > 1.4 && Math.abs(distance - ring) < 0.5) {
    e.transform.yaw = -Math.atan2(target.position.z - e.transform.z, target.position.x - e.transform.x);
    return true;
  }
  if (sys.infectedNav.clear(sys.ringPoint.x, sys.ringPoint.z, e.combat!.radius)) {
    steerHuman(sys, e, brain, sys.ringPoint, brain.runSpeed, true, true);
    return true;
  }
  return false;
}
/** The courier moved less than 1 m/s this tick. */
export function courierStill(sys: InfectedSystem): boolean {
  // AI runs before physics: use the controller's prepared step, not the previous pose.
  const step = sys.world.player?.locomotion.displacement;
  return !!step && Math.hypot(step.x, step.z) * 60 < 1;
}
