/**
 * Human brain: the vision/search brain every walking human infected uses in all levels (spec epic-19 5.2-5.4).
 * Perception, herd cues, sight, chase and the per-tick state machine. Search/wander/lures are in humanSearch.ts,
 * bites in bites.ts, steering in routing.ts.
 */
import { infectedContactDistance } from '../CharacterSeparation';
import { infectedDef, l1ReactionS, l1TierSpeed, type InfectedSpeedTier } from '../../../data/infected';
import { l1v2 } from '../../../data/l1v2';
import type { HumanTarget, HumanTargetQuery } from '../../outbreak/types';
import { Perception } from '../Perception';
import { searchPlan, type L1Brain } from '../Search';
import { Rng } from '../../../core/Rng';
import { Status } from '../../combat/Status';
import { combatHeightReachable } from '../../combat/height';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { alerted } from './perception';
import { windup, lungeStartRange, lungeRangeM, resolve } from './melee';
import { place } from './bodies';
import { startSearch, attractedHuman, searchHuman, wanderHuman, look, goTo } from './humanSearch';
import { startBite, updateBite, endBite, l3IsOfficer } from './bites';
import { steerHuman, seek } from './routing';
import { l1Ticks, hearingReactionTicks } from './constants';
import type { InfectedSystem } from './InfectedSystem';

/** Enables the shared human brain for future spawns; native campaign compositions enable it automatically. */
export function configureHumanBrain(sys: InfectedSystem, humans?: HumanTargetQuery): Perception {
  if (!sys.l1) {
    sys.l1 = sys.hearing;
    sys.l1Rng = new Rng(sys.world.seed, 'infected-l1');
    for (const tier of ['frail', 'average', 'athletic'] as const) sys.tierStart[tier] = sys.l1Rng.next();
  }
  if (humans) sys.l1.humans = humans;
  return sys.l1;
}
export function initHumanBrain(sys: InfectedSystem, e: EntitySnapshot, tier: InfectedSpeedTier): void {
  // Per-tier golden-ratio sequence from a seeded start: jitter is uniform over the run, fixed per entity, and
  // infected of one tier spawned together never share a speed (no synchronized group).
  const u = (sys.tierStart[tier] + sys.tierCount[tier]++ * 0.6180339887498949) % 1,
    rng = sys.l1Rng!;
  const brain: L1Brain = e.infected!.l1 ?? {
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
  const [low, high] = l1v2.infected.wanderSpeed;
  Object.assign(brain, {
    mode: 'wander',
    hearingUntil: 0,
    leashM: 0,
    tier,
    runSpeed: l1TierSpeed(tier, u),
    reaction: Math.round(l1ReactionS(u) * 60),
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
  e.infected!.l1 = brain;
  e.infected!.speed = brain.runSpeed;
  e.infected!.state = 'wander';
}
export function updateHuman(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain): void {
  const tick = sys.world.tick;
  if (Status.stunned(e, tick)) {
    if (brain.mode === 'bite') endBite(sys, e, b, brain, false);
    if (b.state === 'attack') {
      b.state = 'chase';
      e.combat!.attacking = false;
    }
    return;
  }
  // Respawn's cleared ring lasts for the full pause. Forecourt diversion and
  // noticing another human must not replace that pause with a new approach.
  if (sys.world.scenario === 'L1' && brain.ignoreId === 1 && tick < brain.ignoreUntil && tick < brain.pauseUntil) {
    look(sys, e, brain);
    return;
  }
  if (l1DivertFromForecourt(sys, e, b, brain)) return;
  if (b.state === 'attack') {
    // Keep the approach moving during a visible warning. Planted windups
    // give a moving courier a free head start on every attack cycle.
    if (b.special === 'lunge' && !b.targetId && brain.targetId === 1 && tick < b.until) {
      const target = sys.world.entities.get(1)!;
      if (sys.l1!.lineOfSight(e.transform, target.transform)) {
        steerHuman(sys, e, brain, target.transform, brain.runSpeed, true, true);
        place(sys, e);
      }
    }
    const serviceGate = sys.world.entities.get(b.targetId)?.archetype === 'l6.service-gate';
    if (tick >= b.until && ((sys.struck = 0), resolve(sys, e))) {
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
        tick + (serviceGate ? 60 : Math.max(0, l1Ticks(l1v2.infected.attackCycleS) - Math.ceil(infectedDef(e.archetype).windup * 60))),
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
    return;
  }
  // Metro gates stop a remembered pursuit or an assigned entrance approach.
  // Use the last sighting/assigned point, never a hidden human's live position.
  const metroApproach = brain.mode === 'attracted' && brain.hasGoal;
  if (
    sys.world.missions?.state.l6 &&
    (brain.seenTick > 0 || metroApproach) &&
    (brain.mode === 'chase' || brain.mode === 'search' || brain.mode === 'attracted')
  ) {
    const obstacle = sys.world.barricades!.attackTarget(
      e,
      metroApproach ? { x: brain.search.originX, z: brain.search.originZ } : { x: brain.seenX, z: brain.seenZ },
    );
    if (obstacle?.archetype === 'l6.service-gate') {
      if (!sys.world.barricades!.withinReach(e, obstacle))
        steerHuman(sys, e, brain, sys.world.barricades!.approach(e, obstacle), brain.runSpeed, false, false);
      else if (tick >= b.cooldown) {
        windup(sys, e, obstacle);
        b.targetId = obstacle.id;
      }
      place(sys, e);
      return;
    }
  }
  if (brain.mode === 'bite') {
    updateBite(sys, e, b, brain);
    return;
  }
  if (brain.cueUntil > 0) {
    herdTurn(sys, e, b, brain);
    place(sys, e);
    return;
  }
  if ((tick + e.id) % l1Ticks(l1v2.infected.targetReevalS) === 0) perceive(sys, e, b, brain);
  if (brain.mode === 'chase') chaseHuman(sys, e, b, brain);
  else if (brain.mode === 'attracted') attractedHuman(sys, e, b, brain);
  else if (brain.mode === 'search') searchHuman(sys, e, b, brain);
  else wanderHuman(sys, e, brain);
  place(sys, e);
}
/** Re-evaluates the closest visible human (0.25 s cadence); losing every human while chasing starts a search. */
export function perceive(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain): void {
  // Metro arrivals must enter the defence before selecting seated bystanders.
  // The courier and following party can still interrupt via noticeDuringApproach.
  if (
    brain.mode === 'attracted' &&
    brain.search.completeApproach &&
    (sys.world.scenario === 'L6' ||
      ((sys.world.scenario === 'L3' || sys.world.scenario === 'L4' || (sys.world.scenario === 'L8' && brain.focusBiasM === 30)) &&
        brain.focusId === 1 &&
        sys.world.tick < (brain.focusUntil ?? 0)))
  )
    return;
  const seen = sys.l1!.closest(e, brain.mode === 'chase' ? brain.targetId : 0, sys.world.tick < brain.ignoreUntil ? brain.ignoreId : 0);
  if (seen && sight(sys, e, b, brain, seen)) return;
  if (brain.mode === 'chase') startSearch(sys, b, brain, { x: brain.seenX, z: brain.seenZ }, { x: brain.headingX, z: brain.headingZ });
  else herdCue(sys, e, brain);
}
/**
 * Herd cue (PO request 2026-10-07): an infected that SEES another infected chasing or biting (cone + LOS) snaps toward
 * the attacker's running direction (~0.3 s), then looks again; with no human in view it follows that heading for a
 * few seconds. Sight only: the cue is a visible attacker, so chains propagate naturally.
 */
export function herdCue(sys: InfectedSystem, e: EntitySnapshot, brain: L1Brain): void {
  // A visible victim may interrupt an approach; another infected's heading must not erase its authored destination.
  if (brain.mode === 'attracted' && brain.search.completeApproach) return;
  sys.query.x = e.transform.x;
  sys.query.z = e.transform.z;
  sys.query.r = sys.l1!.rangeM;
  sys.world.spatial.query(sys.query, sys.neighbors, false);
  // Sort only potential cues, retaining the original lowest-ID visible choice.
  let count = 0;
  for (const id of sys.neighbors) {
    const other = sys.world.entities.get(id),
      ob = other?.infected?.l1;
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
      ob = other?.infected?.l1;
    if (
      !other ||
      other === e ||
      !ob ||
      other.health.current <= 0 ||
      (ob.mode !== 'chase' && ob.mode !== 'bite' && other.infected!.state !== 'attack')
    )
      continue;
    if (!sys.l1!.sees(e, other.transform)) continue;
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
export function herdTurn(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain): void {
  const tick = sys.world.tick,
    delta = Math.atan2(Math.sin(brain.cueYaw - e.transform.yaw), Math.cos(brain.cueYaw - e.transform.yaw)),
    step = 10 / 60;
  e.transform.yaw += Math.abs(delta) <= step ? delta : Math.sign(delta) * step;
  if (Math.abs(delta) > step && tick < brain.cueUntil) return;
  brain.cueUntil = 0;
  const seen = sys.l1!.closest(e, 0, sys.world.tick < brain.ignoreUntil ? brain.ignoreId : 0);
  if (seen && sight(sys, e, b, brain, seen)) return;
  if (brain.distractionId !== 0) return; // a car alarm outranks a cue that showed no human (visible human > distraction > wander)
  const rng = sys.l1Rng!,
    run = 8 + rng.next() * 4,
    fx = Math.cos(brain.cueYaw),
    fz = -Math.sin(brain.cueYaw);
  goTo(sys, e.id, { x: e.transform.x + fx * run, z: e.transform.z + fz * run }, tick + l1Ticks(2 + rng.next()), 0);
}
export function sight(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain, seen: HumanTarget): boolean {
  const tick = sys.world.tick,
    heard = !sys.l1!.sees(e, seen.position);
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
export function chaseHuman(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain): void {
  const target = sys.l1!.humans.get(brain.targetId);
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
  let lunge = lungeRangeM();
  if (target.kind === 'player') {
    lunge = lungeStartRange(sys, e, sys.world.entities.get(target.id)!, lunge);
    // Strike with clear sight, or at arm's reach even past a thin post/lamp (PO-QA #13: no frozen stand-off).
    const strikable = sys.l1!.lineOfSight(e.transform, target.position) || distance <= 1.6;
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
    // L4 (l4-collapse-2: "corpse heaps around a camping courier"): around a courier standing still the chasers take a slot on a ring
    // (per id, at most ~90 degrees around from where they come) instead of queueing behind the first one; past the first eight closer
    // chasers a body waits on an outer ring (1.1 m further out per eight) rather than pressing into a mound. The strike rule is unchanged.
    if (distance > 1.7 && distance < 7 && sys.world.missions?.state.l4 && courierStill(sys)) {
      let ahead = 0;
      const d2 = distance * distance;
      for (const o of sys.active)
        if (
          o !== e &&
          o.health.current > 0 &&
          o.infected?.l1?.targetId === 1 &&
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
        return;
      }
      if (sys.infectedNav.clear(sys.ringPoint.x, sys.ringPoint.z, e.combat!.radius)) {
        steerHuman(sys, e, brain, sys.ringPoint, brain.runSpeed, true, true);
        return;
      }
    }
    steerHuman(sys, e, brain, target.position, brain.runSpeed, true, true);
    // L3 has a short retreat lunge. Resolve reaching it during this
    // move before crowd separation can push the runner outside it again.
    if (
      sys.world.scenario === 'L3' &&
      (sys.director.tier === 'high' || (sys.world.missions?.state.l3?.segment ?? -1) >= 1) &&
      sys.world.tick >= b.cooldown &&
      Math.hypot(target.position.x - e.transform.x, target.position.z - e.transform.z) <= lunge &&
      (sys.l1!.lineOfSight(e.transform, target.position) ||
        Math.hypot(target.position.x - e.transform.x, target.position.z - e.transform.z) <= 1.6)
    ) {
      b.combo = 0;
      windup(sys, e);
    }
    return;
  }
  // Civilians: runner lunge burst inside 2.5 m, then grab on contact.
  const contact = e.combat!.radius + (sys.world.entities.get(target.id)?.combat?.radius ?? 0.35) + 0.3;
  const victimEntity = sys.world.entities.get(target.id);
  if (distance <= contact && victimEntity && combatHeightReachable(e, victimEntity) && sys.l1!.lineOfSight(e.transform, target.position)) {
    // PO 2026-11-10 (option B): on a following L3 squad officer the infected also land their normal melee hit, not only bites.
    if (l3IsOfficer(sys, target.id) && ((e.id + ((sys.world.tick / 120) | 0)) & 1) === 0) {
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
  // L4 high resolves contact reached during this move. Separation runs afterward;
  // checking only before steering can leave a moving human just outside the
  // grab boundary on every tick, despite the runner reaching it each time.
  if (
    sys.world.scenario === 'L4' &&
    sys.director.tier === 'high' &&
    Math.hypot(target.position.x - e.transform.x, target.position.z - e.transform.z) <= contact &&
    victimEntity &&
    combatHeightReachable(e, victimEntity) &&
    sys.l1!.lineOfSight(e.transform, target.position)
  )
    startBite(sys, e, b, brain, target);
}
/** The courier moved less than 1 m/s this tick. */
export function courierStill(sys: InfectedSystem): boolean {
  // AI runs before physics, after previousPlayer has been reset to the current
  // pose. Compare the collision-resolved step prepared by the controller;
  // comparing those two poses here labels every moving courier stationary.
  const step = sys.world.player?.locomotion.displacement;
  return !!step && Math.hypot(step.x, step.z) * 60 < 1;
}
/** PO 10-15 #4b: while the courier is at the garage (bat pickup) only the nearest `maxPursuers` infected may pursue her.
 * Recomputed from live positions every tick (also after a checkpoint restore); the rest are handled in `divertFromForecourt`.
 * Beyond the garage radius everyone resumes normal pursuit and combat. */
export function l1PrepareForecourt(sys: InfectedSystem, player: { x: number; z: number }): void {
  sys.forecourt = null;
  sys.forecourtPursuers.clear();
  if (sys.world.scenario !== 'L1') return;
  const district = sys.world.districts?.districts[0],
    anchor = district?.layout.anchors['garage-door']?.position;
  if (!district || !anchor) return;
  const garage = { x: anchor[0] + district.origin[0], z: anchor[2] + district.origin[1] };
  if (Math.hypot(player.x - garage.x, player.z - garage.z) > l1v2.forecourt.playerRadiusM) return;
  sys.forecourt = garage;
  const cfg = l1v2.forecourt;
  const nearby = sys.active.filter(
    e =>
      e.health.current > 0 &&
      e.infected?.l1 &&
      !e.emerging &&
      !e.infectionRise &&
      Math.hypot(e.transform.x - garage.x, e.transform.z - garage.z) < cfg.divertRadiusM,
  );
  nearby.sort(
    (a, b) =>
      Math.hypot(a.transform.x - player.x, a.transform.z - player.z) - Math.hypot(b.transform.x - player.x, b.transform.z - player.z) ||
      a.id - b.id,
  );
  for (const e of nearby.slice(0, cfg.maxPursuers)) sys.forecourtPursuers.add(e.id);
}
/** The excess lose the courier while she is at the bat, like after a respawn. Those already on their way to her wait `holdM` behind the
 * garage, on the side away from her route to the fire station (a hold ring around her pinned her in; a diversion to the street groups
 * or leaving them where they stood put the pack on her route: complete bot 16 deaths, 464 s). Street wanderers keep their block.
 * Everyone notices her normally again once she is beyond `playerRadiusM`. Population and speeds are untouched. */
export function l1DivertFromForecourt(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain): boolean {
  const garage = sys.forecourt,
    cfg = l1v2.forecourt;
  if (!garage || sys.forecourtPursuers.has(e.id)) return false;
  const houseIds = sys.world.missions?.state.l1?.house?.ids,
    residentIndex = houseIds?.indexOf(e.id) ?? -1;
  const resident = residentIndex >= 0;
  const away = Math.hypot(e.transform.x - garage.x, e.transform.z - garage.z);
  if (!resident && away >= cfg.divertRadiusM) return false;
  // Keep systemic street fights. Only courier pursuit and approaches into the apron are rerouted.
  if (!resident && brain.targetId > 1 && (brain.mode === 'chase' || brain.mode === 'bite') && away > cfg.playerRadiusM) return false;
  const tick = sys.world.tick;
  brain.ignoreId = 1;
  brain.ignoreUntil = tick + 90;
  if (!resident && brain.mode === 'wander') return false;
  if (resident && brain.mode === 'bite') endBite(sys, e, b, brain, false);
  brain.targetId = 0;
  brain.cueUntil = 0;
  brain.biteTargetId = 0;
  brain.looking = false;
  brain.pauseUntil = 0;
  b.targetId = 0;
  b.grabUntil = 0;
  e.combat!.attacking = false;
  const station = sys.world.missions?.def.anchors['fire-bay-trigger'];
  const bx = station ? garage.x - station.x : 1,
    bz = station ? garage.z - station.z : 0,
    bl = Math.hypot(bx, bz) || 1;
  // Each resident needs its own waiting place: modulo slots stacked up to
  // three bodies on one goal and separation pushed them inside the hold line.
  const side = (resident ? residentIndex - (l1v2.house.count - 1) / 2 : (e.id % 7) - 3) * 2.5;
  let cell = sys.nav.nearestCell(
    garage.x + (bx / bl) * cfg.holdM - (bz / bl) * side,
    garage.z + (bz / bl) * cfg.holdM + (bx / bl) * side,
    e.combat!.radius,
  );
  if (resident) {
    // Leave room for the arrival tolerance and nav-cell snap so the actual
    // waiting body stays at least holdM back, including two-body separation.
    const margin = 0.5 + sys.nav.cellSize + e.combat!.radius * 2;
    for (let hold = cfg.holdM + margin; hold < cfg.divertRadiusM; hold += 0.5) {
      cell = sys.nav.nearestCell(
        garage.x + (bx / bl) * hold - (bz / bl) * side,
        garage.z + (bz / bl) * hold + (bx / bl) * side,
        e.combat!.radius,
      );
      if (cell >= 0 && Math.hypot(sys.nav.x(cell) - garage.x, sys.nav.z(cell) - garage.z) >= cfg.holdM + margin) break;
      cell = -1;
    }
  }
  if (cell < 0) {
    brain.mode = 'wander';
    brain.hasGoal = false;
    b.state = 'wander';
    return false;
  }
  brain.mode = 'attracted';
  brain.goalX = sys.nav.x(cell);
  brain.goalZ = sys.nav.z(cell);
  brain.hasGoal = true;
  brain.search.until = tick + 90;
  b.state = 'attracted';
  if (resident) {
    // The authored waiting residents keep this assignment through civilian
    // sightings; ordinary perception resumes when the courier leaves.
    if (Math.hypot(brain.goalX - e.transform.x, brain.goalZ - e.transform.z) > 0.5)
      steerHuman(sys, e, brain, { x: brain.goalX, z: brain.goalZ }, brain.runSpeed * 0.85);
    else look(sys, e, brain);
    place(sys, e);
    return true;
  }
  return false;
}
