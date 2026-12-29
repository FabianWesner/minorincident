import { arenaBoss, bossDetails, editBossDetails } from '../actorState';
/**
 * L8 boss moves: starting, advancing, activating and striking a move, contact hits, travel, the elephant's barrier,
 * hits and recovery, orbit and walk. Functions of the L8BossArenas controller.
 */
import { l8FlamingoLanding, l8BossArenas, l8MoveSpeed, l8ElephantImpactShare } from '../data/bosses';
import type { InfectedSpecialMove } from '../../../data/infected';
import { propFootprint } from '../../../sim/interact/PropSystem';
import { boxContact, type SolidBox } from '../../../sim/world/SolidGeometry';
import { resetResponse } from '../../../core/MotionResponse';
import { animalSpine, infectedContactDistance } from '../../../sim/ai/CharacterSeparation';
import type { EntitySnapshot } from '../../../sim/world/types';
import { dist } from '../../../core/maths';
import { l8Of } from '../access';
import { dHypot, dAtan2, dCos, dSin } from '../../../core/deterministicMath';
import { walkNpc } from '../../../sim/locomotion/walk';
import { actorRadius } from '../../../sim/world/SolidRegistry';
import type { L8BossArenas, L8ArenaState } from '../L8BossArenas';
import { predict, traverse, traverseStep, settleLanding, unwedge } from './tactics';
import { elephantFrontReach, elephantProbePoints, sweepElephant } from './elephantBody';
import { courierProtected } from '../../../sim/combat/courierGuard';

/** A flamingo that cannot walk back to its pad flies home at this mean ground speed (m/s; eased, its peak is 1.5x that:
 * still below its 17-21 m/s dive; its walk is 6). */
const flamingoFlightSpeed = 10;
/** Peak height of the fly-home arc (m): over the pond fences and the other birds (bodies 1.2 m apart in height pass). */
const flamingoFlightHeight = 3;
/** Shortest fly-home arc (0.75 s), so the climb never rises faster than a dive. */
const flamingoFlightMinTicks = 45;
/** A bird whose walk home has gained under `minM` metres in `ticks` is wedged (by the courier's own group at the pond
 * gate, by other birds, by props) and flies the rest of the way at once instead of waiting out the 5 s cap. */
const flamingoWedged = { ticks: 30, minM: 0.25 };

/** Elephant telegraphs (ticks). QA 12-18: the 0.7 s swipe and 1 s stomp ring (6 m) left a standing courier no time to read and leave it. */
export const elephantWindup = { swipe: 54, stomp: 78 } as const;
/** Health a courier keeps (at most) when an elephant blow would kill her for the first time in an attempt (a near miss, not a death). */
const elephantMercyLeft = 15;

export function start(
  arenas: L8BossArenas,
  e: EntitySnapshot,
  move: InfectedSpecialMove,
  windup: number,
  range: number,
  radius: number,
  axis?: { x: number; z: number },
): void {
  const w = arenas.w,
    p = w.entities.get(1)!,
    arena = arenas.state.find(a => a.id === arenaBoss(e)!.arena)!;
  const speed =
    arena.id === 'flamingo'
      ? 17
      : arena.id === 'zebra'
        ? 15
        : (move === 'gorilla.grab-throw' || move === 'monkey.debris') && arena.phase === 2
          ? 18
          : 12;
  const throwAt = move === 'monkey.debris' ? bossDetails(e).throwAt : undefined;
  if (throwAt) {
    const victim = w.entities.get(throwAt.id);
    if (victim && victim.health.current > 0) {
      throwAt.x = victim.transform.x;
      throwAt.z = victim.transform.z;
    }
    delete editBossDetails(e).throwAt;
  }
  const predicted = throwAt ?? predict(arenas, e, Math.min(2.5, windup / 60 + dist(e.transform, p.transform) / speed), arena);
  const target = { id: throwAt?.id ?? 1, x: predicted.x, z: predicted.z };
  const dx = target.x - e.transform.x,
    dz = target.z - e.transform.z,
    d = dHypot(dx, dz) || 1;
  const attackId = w.systems.infected!.arenaAttackId();
  const a = (e.infected!.specialAttack = {
    move,
    attackId,
    stage: 'telegraph',
    startTick: w.tick,
    activeTick: w.tick + windup,
    cooldownExpiry: w.tick + 420,
    recoveryUntil: 0,
    target,
    area: { x: e.transform.x, z: e.transform.z, radius, dx: axis?.x ?? dx / d, dz: axis?.z ?? dz / d },
    hitIds: [],
    ...(arena.id === 'elephant' ? { bait: { x: p.transform.x, z: p.transform.z } } : {}),
    destination: { x: e.transform.x + (axis?.x ?? dx / d) * range, z: e.transform.z + (axis?.z ?? dz / d) * range },
  });
  if (move === 'gorilla.roar') {
    arenaBoss(e)!.exposedUntil = a.activeTick;
    editBossDetails(e).displayHp = e.health.current;
  }
  if (move === 'gorilla.grab-throw' || move === 'monkey.debris')
    w.systems.infected!.props.launchSpecial(e, a, 3, 25, arena.phase === 2 ? 18 : 12, true);
  e.infected!.attackId = attackId;
  e.infected!.state = 'attack';
  e.infected!.until = a.activeTick;
  e.infected!.grabHits = 0;
  editBossDetails(e).shakeHits = 0;
  e.combat!.attacking = true;
  e.transform.yaw = -dAtan2(a.area.dz, a.area.dx) + (move === 'zebra.kick' ? Math.PI : 0);
  if (e.locomotion) resetResponse(e.locomotion);
  w.events.emit({
    type: 'telegraph',
    tick: w.tick,
    sourceId: e.id,
    attackId,
    move,
    special: move,
    duration: windup / 60,
    startTick: w.tick,
    activeTick: a.activeTick,
    cooldownExpiry: a.cooldownExpiry,
    target,
    area: a.area,
  });
}

export function advanceMove(arenas: L8BossArenas, e: EntitySnapshot, arena: L8ArenaState): void {
  const w = arenas.w,
    b = e.infected!,
    a = b.specialAttack!;
  if (a.stage === 'telegraph' && activateMove(arenas, e, arena)) return;
  const p = w.entities.get(1)!;
  if (moveInPlace(arenas, e, arena, p)) return;
  const range = dist(a.area, a.destination!),
    travelled = dist(e.transform, a.area);
  const speed =
    arena.id === 'elephant'
      ? arena.phase === 2
        ? 18
        : 14
      : arena.id === 'zebra'
        ? 15
        : arena.id === 'flamingo'
          ? arena.phase === 2
            ? 21
            : 17
          : 12;
  const step = Math.min(speed / 60, Math.max(0, range - travelled));
  if (
    arena.id === 'elephant' &&
    !arena.breachAt &&
    e.transform.x > 84 &&
    e.transform.x < 92 &&
    e.transform.z < 46 &&
    // The trunk reaches the wall first (elephantBody): the breach resolves at its tip, not 1.2 m deeper at the belly circle.
    e.transform.z + Math.max(e.combat!.radius, elephantFrontReach * a.area.dz) + step >= 45.35
  ) {
    const wall = w.systems.destruction?.objects.find(o => o.id === 'D-ZOO/l8-yard-north-wall');
    if (wall) {
      // This military wall is protected from incidental player fire until the
      // elephant's telegraphed contact resolves through the destruction owner.
      wall.protected = false;
      w.systems.destruction!.impact(wall.id, 'boss.elephant.charge', 1000);
      arena.breachAt = w.tick;
      arenas.updateGates();
      w.events.emit({ type: 'mission.signal', tick: w.tick, name: 'l8.elephant-wall-breach', actorId: e.id });
    }
  }

  // g-l8-uat (item 2, a moving courier took no monkey damage): a monkey's leap bends toward her in flight (up to 2.4 rad/s),
  // so a late sidestep is not enough; an early one still is.
  if (arena.id === 'monkey' && a.move === 'monkey.grab') steerToward(a.area, p.transform, e.transform, 0.04);
  // g-l8-uat (item 4: a moving courier took no elephant damage at all): the charge bends after her (1.2 rad/s, a heavy bull),
  // except the opening wall breach, which is a story beat aimed at the yard.
  if (arena.id === 'elephant' && a.move === 'elephant.charge' && a.attackId !== arena.openingAttack)
    steerToward(a.area, p.transform, e.transform, 0.02);
  let staticClear = w.solids.sweep(e, { x: a.area.dx, z: a.area.dz }, step, e.combat!.radius, false, false);
  // P3-7: the elephant's charge stops with its trunk at the hull/wall, not with the belly circle there and the head inside.
  if (arena.id === 'elephant') staticClear = sweepElephant(w, e, { x: a.area.dx, z: a.area.dz }, staticClear);
  let clear = Math.min(
    staticClear,
    w.solids.sweep(
      e,
      { x: a.area.dx, z: a.area.dz },
      step,
      e.combat!.radius,
      arena.id === 'zebra' || arena.id === 'elephant' ? 'side' : false,
      // Flamingo dives are aerial lane strikes: hit bystanders in the tell but do not stop short of the courier.
      arena.id !== 'flamingo',
    ),
  );
  if (
    arena.id === 'flamingo' &&
    !w.systems.infected!.nav.clear(e.transform.x + a.area.dx * clear, e.transform.z + a.area.dz * clear, e.combat!.radius)
  )
    clear = 0;
  const leap = arena.id === 'lion' && (a.move === 'lion.pounce' || a.move === 'lion.flank');
  if (leap) {
    // The pounce lands with the muzzle at the courier (same contact rule as the shared pounce), not through her.
    const px = p.transform.x - e.transform.x,
      pz = p.transform.z - e.transform.z,
      along = px * a.area.dx + pz * a.area.dz,
      lateral = Math.abs(px * a.area.dz - pz * a.area.dx);
    const contact = infectedContactDistance(e.combat!.radius) + (animalSpine[e.archetype ?? ''] ?? 0);
    if (along >= 0 && lateral <= contact) clear = Math.min(clear, Math.max(0, along - Math.sqrt(contact ** 2 - lateral ** 2)));
  }
  w.solids.wrote(e, 'l8.arena-special');
  e.transform.x += a.area.dx * clear;
  e.transform.z += a.area.dz * clear;
  // A real leap arc (0.8 m at mid-flight) for the lion's pounce; the renderer poses the body over it.
  if (leap)
    e.transform.y =
      (w.systems.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) +
      0.7 +
      dSin(Math.PI * Math.min(1, (travelled + clear) / Math.max(0.5, range))) * 0.8;
  w.spatial.set(e.id, e.transform.x, e.transform.z);
  contactHit(arenas, e, arena, p, leap);
  finishTravel(arenas, e, arena, p, leap, { clear, staticClear, step, travelled, range, speed });
}

/** Moves that resolve in place (recovery, grab-slam, dive return, roars, trumpet, strikes, throws); true when the tick is done. */
export function moveInPlace(arenas: L8BossArenas, e: EntitySnapshot, arena: L8ArenaState, p: EntitySnapshot): boolean {
  const w = arenas.w,
    b = e.infected!,
    a = b.specialAttack!,
    boss = arenaBoss(e)!;
  if (a.stage === 'recovery') {
    if (w.tick >= a.recoveryUntil) {
      w.events.emit({ type: 'infected.special', tick: w.tick, sourceId: e.id, attackId: a.attackId, move: a.move, stage: 'expiry' });
      delete b.specialAttack;
      b.state = 'chase';
    }
    return true;
  }
  if (a.move === 'gorilla.grab-slam') {
    // PO 2026-12-16 ("I was out of the red circle and it still hit me"): the blow lands where its tell was drawn.
    hitArea(arenas, e, bossDetails(e).enraged ? 72 : 54, 150, at => {
      const t = fromTell(a.area, at);
      return t.d <= a.area.radius && t.dot > 0.45;
    });
    delete editBossDetails(e).combo;
    recover(arenas, e, 150);
    return true;
  }
  if (a.move === 'flamingo.dive' && a.impactTick !== undefined) {
    // A dive has one damaging outbound lane. Its return is a visible flight
    // to this bird's lit pad, never another pass through the courier.
    const landing = l8FlamingoLanding(boss.slot);
    if (boss.traversal) {
      traverseStep(arenas, e);
      if (!boss.traversal) recover(arenas, e, 120);
    } else if (dist(e.transform, landing) <= 0.6 || w.tick - a.impactTick >= 300 || wedgedHome(e, w.tick, a.impactTick)) {
      delete editBossDetails(e).motionProgress;
      // g-l8-uat (probe softlock: one bird at (9.2, -27.2), out of her sight, could neither walk home nor dive out and
      // "dived" on the spot for minutes: "Phase 2 · 1 left" forever): a bird that has not reached its pad in 5 s flies
      // the rest of the way (the pad is lit and open) on a visible arc, never faster than its dive.
      // g-l8-globals round 4 (L8-06 seed 3: a bird that dived at the courier in the pond gate stood wedged in her waiting
      // group for 4.5 s, 3 m from her with no path): a bird whose walk home is stuck flies at once (flamingoWedged).
      // It lands on the clear spot nearest its pad (a prop shoved onto the pad must not pop it sideways on touchdown).
      const pad =
        dist(e.transform, landing) > 2 ? w.solids.find({ x: landing.x, y: e.transform.y, z: landing.z }, actorRadius(e), e.id, 3) : null;
      if (pad)
        traverse(arenas, e, { x: pad.x, y: e.transform.y, z: pad.z }, false, {
          ticks: Math.max(flamingoFlightMinTicks, Math.ceil((dist(e.transform, pad) / flamingoFlightSpeed) * 60)),
          height: flamingoFlightHeight,
        });
      else recover(arenas, e, 120);
    } else walk(arenas, e, landing, 6);
    return true;
  }
  if (a.move === 'lion.roar') {
    recover(arenas, e, 120);
    return true;
  }
  if (a.move === 'elephant.trumpet') {
    for (const o of w.systems.infected!.active)
      if (o.health.current > 0 && !arenaBoss(o) && !o.hidden && dist(o.transform, e.transform) <= 30)
        w.systems.infected!.pursueTarget(o.id, 1);
    // Announced, so at least three (G-22).
    l8Of(arenas.mission)!.arenaCarriers(1, 3);
    arenas.announce('The elephant trumpets, the infected are coming!');
    recover(arenas, e, 90);
    return true;
  }
  if (['gorilla.roar', 'gorilla.pound', 'elephant.swipe', 'elephant.stomp', 'zebra.kick', 'lion.swipe'].includes(a.move)) {
    strikeMove(arenas, e, arena, p);
    return true;
  }
  if (a.move === 'gorilla.grab-throw' || a.move === 'monkey.debris') {
    if (!a.projectile && !w.systems.infected!.props.launchSpecial(e, a, 3, 25, arena.phase === 2 ? 18 : 12)) {
      recover(arenas, e, 120);
      return true;
    }
    if (w.systems.infected!.props.updateSpecial(e, a)) {
      if (boss.barrage) boss.barrage--;
      recover(arenas, e, boss.barrage ? 48 : 120);
    }
    return true;
  }
  return false;
}

/** Turn a move's travel direction toward `to` by at most `maxRad` this tick (deterministic trig). */
export function steerToward(
  area: { dx: number; dz: number },
  to: { x: number; z: number },
  from: { x: number; z: number },
  maxRad: number,
): void {
  const want = dAtan2(to.z - from.z, to.x - from.x),
    have = dAtan2(area.dz, area.dx);
  let delta = want - have;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  const turn = have + Math.max(-maxRad, Math.min(maxRad, delta));
  area.dx = dCos(turn);
  area.dz = dSin(turn);
}

/** Distance and facing (cosine against the tell's axis) of `to` from a strike tell's drawn centre. */
export function fromTell(area: { x: number; z: number; dx: number; dz: number }, to: { x: number; z: number }): { d: number; dot: number } {
  const dx = to.x - area.x,
    dz = to.z - area.z,
    d = dHypot(dx, dz);
  return { d, dot: (dx * area.dx + dz * area.dz) / (d || 1) };
}

/** The telegraph ends: the move becomes active (thrown props announced); true while it must still wait for its active tick. */
export function activateMove(arenas: L8BossArenas, e: EntitySnapshot, arena: L8ArenaState): boolean {
  const w = arenas.w,
    b = e.infected!,
    a = b.specialAttack!,
    boss = arenaBoss(e)!;
  if (a.projectile) w.systems.infected!.props.positionProjectile(a, false);
  if (a.move === 'gorilla.roar') {
    if (bossDetails(e).displayHp !== undefined && e.health.current < bossDetails(e).displayHp!) {
      arena.counters++;
      editBossDetails(e).enraged = false;
      recover(arenas, e, 150);
      arenas.announce('Chest beat interrupted: punish the stagger!');
      return true;
    }
    boss.exposedUntil = a.activeTick;
  }
  if (w.tick < a.activeTick) return true;
  if (a.move === 'gorilla.roar') {
    editBossDetails(e).enraged = true;
    arenas.announce('The gorilla is enraged!');
  }
  a.stage = 'active';
  if (a.projectile)
    w.events.emit({ type: 'infected.prop-thrown', tick: w.tick, sourceId: e.id, propId: a.projectile.objectId, attackId: a.attackId });
  w.events.emit({ type: 'infected.special', tick: w.tick, sourceId: e.id, attackId: a.attackId, move: a.move, stage: 'active' });
  return false;
}

/** In-place strikes (roars, pounds, swipes, stomps, kicks) resolve at their impact tick. */
export function strikeMove(arenas: L8BossArenas, e: EntitySnapshot, arena: L8ArenaState, p: EntitySnapshot): void {
  const w = arenas.w,
    b = e.infected!,
    a = b.specialAttack!;
  if (a.move === 'gorilla.pound' && bossDetails(e).smashId) {
    const object = w.systems.destruction?.objects.find(o => o.id === bossDetails(e).smashId);
    if (
      object &&
      dist(e.transform, { x: object.home.p[0], z: object.home.p[2] }) <= 1.8 &&
      w.systems.destruction!.impact(object.id, 'boss.gorilla.smash', 300)
    ) {
      arena.counters++;
      editBossDetails(e).followUpThrow = true;
    }
    delete editBossDetails(e).smashId;
  }
  // PO 2026-12-16 ("The gorilla shows a red circle before it hits the ground. And I was out of the red circle and it still
  // hit me ... I need to rely on this information."): every in-place strike hits exactly the drawn tell, the circle (and its
  // front arc) placed at the windup, measured from the courier's position. The impact-time lunge toward her (g-l8-uat) moved
  // the blow up to 2 m past the drawn edge and is gone.
  if (a.move === 'lion.swipe' && a.impactTick !== undefined && w.tick < a.impactTick + 12) return;
  if (a.move === 'lion.swipe' && a.impactTick !== undefined) {
    a.hitIds.length = 0;
    a.attackId = w.systems.infected!.arenaAttackId();
  }
  const inTell = (at: { x: number; z: number }) => {
    const t = fromTell(a.area, at);
    return t.d <= a.area.radius && (a.move !== 'elephant.swipe' || t.dot >= 0) && (a.move !== 'zebra.kick' || t.dot >= Math.SQRT1_2);
  };
  hitArea(
    arenas,
    e,
    a.move === 'gorilla.roar'
      ? bossDetails(e).enraged
        ? 16
        : 8
      : a.move === 'zebra.kick'
        ? 25
        : a.move === 'elephant.swipe'
          ? 40
          : a.move === 'elephant.stomp'
            ? 25
            : a.move === 'lion.swipe'
              ? 24
              : bossDetails(e).enraged
                ? 48
                : 30,
    a.move === 'gorilla.roar' ? 60 : a.move === 'gorilla.pound' || a.move === 'elephant.stomp' ? 90 : 30,
    inTell,
  );
  if (a.move === 'lion.swipe' && a.impactTick === undefined) {
    a.impactTick = w.tick;
    return;
  }
  // Combo: a pound that caught her, with her still within 4.5 m, chains straight into a grab-slam (0.4 s tell) instead of a
  // recovery pause. A courier who dodged the pound gets the usual opening.
  if (a.move === 'gorilla.pound' && a.hitIds.includes(1) && !bossDetails(e).combo && dist(e.transform, p.transform) <= 4.5) {
    editBossDetails(e).combo = true;
    w.events.emit({ type: 'infected.special', tick: w.tick, sourceId: e.id, attackId: a.attackId, move: a.move, stage: 'expiry' });
    delete b.specialAttack;
    start(arenas, e, 'gorilla.grab-slam', 24, 0, 2.8);
    return;
  }
  if (a.move === 'gorilla.pound') delete editBossDetails(e).combo;
  recover(arenas, e, a.move === 'lion.swipe' ? 90 : 120);
}

/** A travelling move that reaches the courier hits her once (a leap lands on her contact ring). */
export function contactHit(arenas: L8BossArenas, e: EntitySnapshot, arena: L8ArenaState, p: EntitySnapshot, leap: boolean): void {
  const w = arenas.w,
    b = e.infected!,
    a = b.specialAttack!;
  const reach = leap
    ? Math.max(a.area.radius + 0.35, infectedContactDistance(e.combat!.radius) + (animalSpine[e.archetype ?? ''] ?? 0) + 0.1)
    : a.area.radius + 0.35;
  const amount =
    arena.id === 'elephant'
      ? 60
      : arena.id === 'monkey'
        ? 35
        : arena.id === 'flamingo'
          ? 30
          : arena.id === 'lion'
            ? leap && bossDetails(e).mateLunge
              ? 40
              : 70
            : 35;
  const stun = arena.id === 'elephant' ? 70 : leap && bossDetails(e).mateLunge ? 45 : leap ? 120 : arena.id === 'zebra' ? 90 : 0;
  // Anyone else the charge or leap runs into is hit the same way (PO 2026-12-17, bystanders).
  for (const t of bystanders(arenas, e, at => dist(e.transform, at) <= reach)) hit(arenas, e, amount, stun, t.id);
  if (dist(e.transform, p.transform) <= reach) {
    const firstContact = !a.hitIds.includes(1);
    const mateLunge = leap && !!bossDetails(e).mateLunge;
    hit(arenas, e, amount, stun);
    if (firstContact && !mateLunge && a.hitIds.includes(1) && (arena.id === 'lion' || arena.id === 'monkey')) {
      b.grabUntil = w.tick + 120;
      b.grabNextTick = w.tick + 30;
      b.grabHits = 0;
      b.heardTargetId = 1;
      arena.grabs++;
      if (arena.id === 'lion' && p.survivor?.knockdown) p.survivor.knockdown.pinned = true;
    }
  }
}

/** A travelling move ends on landing, a blocked sweep, its full range or its time limit: recovery and the miss/dodge outcome. */
export function finishTravel(
  arenas: L8BossArenas,
  e: EntitySnapshot,
  arena: L8ArenaState,
  p: EntitySnapshot,
  leap: boolean,
  m: { clear: number; staticClear: number; step: number; travelled: number; range: number; speed: number },
): void {
  const { clear, staticClear, step, travelled, range, speed } = m;
  const w = arenas.w,
    b = e.infected!,
    a = b.specialAttack!;
  const landed =
    leap && dist(e.transform, p.transform) <= infectedContactDistance(e.combat!.radius) + (animalSpine[e.archetype ?? ''] ?? 0) + 0.05;
  if (landed || clear + 0.001 < step || travelled + step >= range || w.tick - a.activeTick > (range / speed + 1) * 60) {
    if (leap) e.transform.y = (w.systems.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) + 0.7;
    // Leaps (lion pounce and flank, monkey grab) land where she can reach them (settleLanding).
    if (leap || a.move === 'monkey.grab') settleLanding(arenas, e, 'l8.arena-landing');
    const side = Math.abs((p.transform.x - a.area.x) * a.area.dz - (p.transform.z - a.area.z) * a.area.dx);
    const barrier = arena.id === 'elephant' && staticClear + 0.001 < step ? elephantBarrier(arenas, e) : undefined;
    // A near wall/truck still counts after a real lured run and sidestep; the elephant need not pass the old bait pose.
    if (arena.id === 'elephant' && barrier && dist(e.transform, a.area) >= 1 && side > a.area.radius + 0.35) {
      (arena.wallContacts ??= []).push(barrier);
      arena.wallHits++;
      arena.counters++;
      arenas.announce('Elephant staggered: fire now!');
      // PO UAT 9 ('Elephant died after 4-5 shots. Far too easy and zero challenge'): the third impact used to kill him
      // outright (10x his health), so a fight near a wall ended after three charges whatever she fired. Each impact now
      // takes a fixed share of his health and opens the usual recovery window (1.8x damage); the gun finishes him.
      w.systems.combat!.damage.apply({
        sourceId: 1,
        targetId: e.id,
        attackId: a.attackId,
        actionId: 'arena.elephant.wall',
        arenaScenery: true,
        origin: p.transform,
        direction: { x: a.area.dx, z: a.area.dz },
        base: e.health.max * l8ElephantImpactShare,
        multiplier: 1,
        type: 'status',
        knockback: 0,
        stagger: 0,
        permanent: true,
      });
    }
    if (a.move === 'flamingo.dive') a.impactTick = w.tick;
    else recover(arenas, e, leap && b.grabUntil <= w.tick ? 90 : 120);
  }
}

/** A decorative bush can stop a charge, but only authored walls/fences or the yard truck count toward the tactic. */
export function elephantBarrier(arenas: L8BossArenas, e: EntitySnapshot): string | undefined {
  const out = { depth: 0, nx: 0, nz: 0, inside: false };
  // The belly circle or any probe of the drawn body (elephantBody: the charge now stops with the trunk at the truck).
  const probes = [{ ...e.transform, radius: e.combat!.radius }, ...elephantProbePoints(e)];
  const touches = (b: SolidBox) =>
    b.y + b.halfY > e.transform.y - 0.6 &&
    b.y - b.halfY < e.transform.y + 0.65 &&
    probes.some(p => boxContact(b, p.x, p.z, p.radius + 0.03, out).depth >= 0);
  const elephantArena = arenas.state.find(arena => arena.id === 'elephant');
  if (
    elephantArena &&
    elephantArena.phase > 0 &&
    elephantArena.phase < 3 &&
    touches({ x: 116, z: 80, y: 1, halfX: 0.25, halfZ: 8, halfY: 1 })
  )
    return 'l8.arena-gate.elephant';
  for (const d of arenas.w.systems.districts?.districts ?? [])
    for (const c of d.decay.colliders) {
      if (!/wall|fence/.test(c.id)) continue;
      const { min, max } = c.aabb;
      if (
        touches({
          x: (min[0] + max[0]) / 2 + d.origin[0],
          z: (min[2] + max[2]) / 2 + d.origin[1],
          y: (min[1] + max[1]) / 2,
          halfX: (max[0] - min[0]) / 2,
          halfZ: (max[2] - min[2]) / 2,
          halfY: (max[1] - min[1]) / 2,
        })
      )
        return c.id;
    }
  for (const p of arenas.w.systems.props?.items ?? []) {
    if ((!/wall|fence/.test(p.assetId) && !p.id.endsWith('/l8-elephant-truck')) || !p.body.isEnabled()) continue;
    const b = propFootprint(p);
    if (touches(b.navFootprint ? { ...b, ...b.navFootprint } : b)) return p.id;
  }
  return undefined;
}

/**
 * PO 2026-12-17 ("they also have infinite health ... when the gorilla is stunned on the ground, which hurts me a lot, they are
 * not hurt at all"; "They need to be vulnerable like any other figure"; "If ... the lions attack a pedestrian or soldier, they
 * will be hurt and also die (and transform into Zombies)"): every arena blow lands on every person in its area, not only on
 * the courier. Living humans (soldiers, survivors, pedestrians, escorts) other than the courier and the corgi; turned or
 * caged animals are not people.
 */
export function bystanders(arenas: L8BossArenas, e: EntitySnapshot, inside: (at: { x: number; z: number }) => boolean): EntitySnapshot[] {
  const out: EntitySnapshot[] = [];
  const a = e.infected!.specialAttack!;
  for (const t of arenas.w.entities.iterate()) {
    if (t.id === 1 || t.id === e.id || t.health.current <= 0 || t.hidden || t.passengerOf !== undefined || t.companion) continue;
    if (t.infected || t.infection || a.hitIds.includes(t.id)) continue;
    const c = t.civilian;
    if (
      !(c
        ? c.adult && !c.pet && !c.enclosureAnimal && c.state !== 'finished'
        : t.escort && t.escort.state !== 'downed' && t.escort.state !== 'dead')
    )
      continue;
    if (Math.abs(t.transform.y - e.transform.y) > 2.5 || !inside(t.transform)) continue;
    out.push(t);
  }
  return out;
}

/** `hit` for the courier and every bystander in the same area (`inside`, measured from each person's position). */
export function hitArea(
  arenas: L8BossArenas,
  e: EntitySnapshot,
  amount: number,
  stun: number,
  inside: (at: { x: number; z: number }) => boolean,
): void {
  const victims = bystanders(arenas, e, inside);
  if (inside(arenas.w.entities.get(1)!.transform)) hit(arenas, e, amount, stun);
  for (const t of victims) hit(arenas, e, amount, stun, t.id);
}

export function hit(arenas: L8BossArenas, e: EntitySnapshot, amount: number, stun: number, targetId = 1): void {
  const w = arenas.w,
    a = e.infected!.specialAttack!,
    p = w.entities.get(targetId)!;
  if ((targetId === 1 && courierProtected(p, w.tick)) || a.hitIds.includes(targetId) || (a.move !== 'elephant.stomp' && !w.systems.combat!.query.visible(e.transform, p.transform))) return;
  if (arenas.state.find(s => s.id === 'elephant')?.openingAttack === a.attackId) return;
  a.hitIds.push(targetId);
  if (targetId !== 1) {
    const amountDealt = w.systems.combat!.damage.apply({
      sourceId: e.id,
      targetId,
      attackId: a.attackId,
      actionId: `infected.${a.move}`,
      origin: e.transform,
      direction: { x: a.area.dx, z: a.area.dz },
      base: amount,
      multiplier: 1,
      type: 'melee',
      knockback: 0,
      stagger: 0,
      knockdownTicks: stun,
    });
    w.events.emit({
      type: 'infected.attack',
      tick: w.tick,
      sourceId: e.id,
      targetId,
      attackId: a.attackId,
      special: a.move,
      amount: amountDealt,
    });
    return;
  }
  // L8-11 (PO: 'the player must have a fair chance'): the herd runs one stampede abreast at 0.95 m spacing, so two or three
  // zebras reached her on the same tick (70 to 105 HP at once, high probe death 2). One stampede tramples her once.
  // A trampled courier is down 1.5 s; no rear kick lands in the 4 s after (the probe's deaths were stampede, then two kicks in 6 s).
  // L8-11 (low browser run: charge 70 then swipe 55 three seconds later, six deaths in a row from full HP): a charged courier
  // gets 5 s to rise and step clear before the trunk swipe.
  // Native probe (high, stand 4 m): a cycle charge 5.4 s after the first one, 70 + 70 HP from full. Any elephant hit now holds
  // every next elephant move (charge or swipe) for 6 s, so she can rise, step clear and fire back.
  // PO 2026-12-16 ("The elephant is not really attacking ... I can just shoot it for two minutes"; trace: after every hit the
  // bull stood 2.8 m from her for 6-8 s): the hold is now only her time to get up, 3 s after a knockdown (charge, stomp),
  // 1.5 s after a trunk swipe.
  if (a.move === 'elephant.charge' || a.move === 'elephant.swipe' || a.move === 'elephant.stomp') {
    const yard = arenas.state.find(s => s.id === 'elephant')!;
    yard.graceAt = Math.max(yard.graceAt ?? 0, w.tick + (a.move === 'elephant.swipe' ? 90 : 180));
  }
  if (a.move === 'zebra.stampede') {
    const herd = arenas.state.find(s => s.id === 'zebra')!;
    herd.graceAt = Math.max(herd.graceAt ?? 0, w.tick + 240);
  }
  if (a.move === 'zebra.stampede')
    for (const id of arenas.state.find(s => s.id === 'zebra')!.ids) {
      const other = w.entities.get(id)?.infected?.specialAttack;
      if (other?.move === 'zebra.stampede' && !other.hitIds.includes(1)) other.hitIds.push(1);
    }
  // QA 12-18 (elephant killed her in ~10 s, nine bot deaths): the first blow of an attempt that would kill her leaves her
  // staggering at 15 HP, a field kit lands at her feet and the bull waits 5 s (once per attempt; the runtime resets on every restore).
  if (a.move.startsWith('elephant.') && !arenas.runtime.elephantMercy) {
    const courier = w.entities.get(1)!;
    if (amount >= courier.health.current) {
      arenas.runtime.elephantMercy = true;
      // Nothing is added: a courier already below 15 HP keeps what she has and the blow only knocks her down.
      amount = courier.health.current - Math.min(courier.health.current, elephantMercyLeft);
      const yard = arenas.state.find(s => s.id === 'elephant')!;
      yard.graceAt = Math.max(yard.graceAt ?? 0, w.tick + 300);
      w.systems.pickups!.spawn('medkit', { x: courier.transform.x, z: courier.transform.z });
      arenas.announce('A field kit! Grab it before the bull turns.');
    }
  }
  const damage = w.systems.combat!.damage.apply({
    sourceId: e.id,
    targetId: 1,
    attackId: a.attackId,
    actionId: `infected.${a.move}`,
    origin: e.transform,
    direction: { x: a.area.dx, z: a.area.dz },
    base: amount,
    multiplier: 1,
    type: 'melee',
    knockback: ['zebra.kick', 'zebra.stampede', 'gorilla.grab-slam', 'elephant.swipe', 'elephant.stomp', 'lion.swipe'].includes(a.move)
      ? a.move === 'zebra.stampede'
        ? 2
        : a.move === 'gorilla.grab-slam'
          ? 3.5
          : 3
      : 0,
    stagger: 0,
    knockdownTicks: stun,
  });
  w.events.emit({
    type: 'infected.attack',
    tick: w.tick,
    sourceId: e.id,
    targetId: 1,
    attackId: a.attackId,
    special: a.move,
    amount: damage,
  });
}

export function recover(arenas: L8BossArenas, e: EntitySnapshot, ticks: number): void {
  const w = arenas.w,
    b = e.infected!,
    a = b.specialAttack;
  if (arenaBoss(e)?.arena === 'gorilla' && a?.move !== 'gorilla.roar' && a?.move !== 'gorilla.grab-slam') ticks = Math.min(ticks, 60);
  arenaBoss(e)!.exposedUntil = w.tick + ticks;
  arenaBoss(e)!.readyAt = Math.max(arenaBoss(e)!.readyAt, w.tick + ticks);
  if (a) {
    a.stage = 'recovery';
    a.recoveryUntil = w.tick + ticks;
    w.events.emit({ type: 'infected.special', tick: w.tick, sourceId: e.id, attackId: a.attackId, move: a.move, stage: 'recovery' });
  }
  b.state = 'chase';
  e.combat!.attacking = false;
  if (e.locomotion) resetResponse(e.locomotion);
}

/** Ring (m) round the courier on which a lion stalks between its moves (inside the 8 m pounce). */
export const lionStalkM = 6;

export function orbit(arenas: L8BossArenas, e: EntitySnapshot, arena: L8ArenaState, at: { x: number; z: number }, speed: number): void {
  const def = l8BossArenas.find(a => a.id === arena.id)!;
  const slot = arenaBoss(e)!.slot;
  const angle = arenas.w.tick / 130 + (slot * Math.PI * 2) / def.count;
  // v3-D1 (review: 'the gorilla stands in chase state beside the ring while the courier dies 3 to 5 times'): between its moves
  // the gorilla circled 2 m round the courier, so every cycle that began with her inside 3.8 m was a grab-slam (54 HP and 2.5 s
  // down). It now prowls at 6 m round her (2 m round its own centre as before); closing in is the telegraphed charge-and-pound,
  // and the slam punishes a courier who walks into it.
  // g-l8-lions (PO: 'Lions aren ot really attackoing me'): between moves the lions stalk her at 6 m, inside their 8 m pounce,
  // instead of a 12 m ring from which a prowling lion read as idle and never came into swipe reach (their pre-fight pacing
  // round the habitat centre keeps its 12 m ring).
  const r =
    arena.id === 'gorilla'
      ? at === def.centre
        ? 2
        : 6
      : arena.id === 'elephant'
        ? 2
        : arena.id === 'lion'
          ? at === def.centre
            ? 12
            : lionStalkM
          : 7;
  const target = arena.id === 'flamingo' ? l8FlamingoLanding(slot) : { x: at.x + dCos(angle) * r, z: at.z + dSin(angle) * r };
  walk(arenas, e, leashed(arenas, e, arena, target), speed);
}

/** An animal straying beyond its arena radius walks home, unless the fight is with a courier outside the pen (PO UAT 7:
 * the pack that noticed her comes out for her instead of circling its own centre). Otherwise `target`. */
export function leashed(
  arenas: L8BossArenas,
  e: EntitySnapshot,
  arena: L8ArenaState,
  target: { x: number; z: number },
): { x: number; z: number } {
  const def = l8BossArenas.find(a => a.id === arena.id)!;
  const courierAway = arena.phase > 0 && arena.phase < 3 && dist(arenas.w.entities.get(1)!.transform, def.centre) > def.radius + 2;
  return dist(e.transform, def.centre) > def.radius && !courierAway ? def.centre : target;
}

/** PO 2026-12-16 ("Zebras made this doing attacking, so they run into the wall. Something is wrong with ... when you calculate
 * the attack target"): a stampede is a straight run, so it only starts on a body-clear line toward her (the first 6 m, or
 * up to her); otherwise the zebra hops clear to a spot with a free line (`unwedge`, a visible arc) or walks her route. */
export function zebraStampede(arenas: L8BossArenas, e: EntitySnapshot): boolean {
  const w = arenas.w,
    p = w.entities.get(1)!,
    dx = p.transform.x - e.transform.x,
    dz = p.transform.z - e.transform.z,
    d = dHypot(dx, dz) || 1,
    need = Math.min(d - 0.5, 6);
  if (need <= 0 || w.solids.sweep(e, { x: dx / d, z: dz / d }, need, e.combat!.radius, false, false) + 0.3 >= need) {
    start(arenas, e, 'zebra.stampede', 60, 36, 0.9);
    return true;
  }
  if (unwedge(arenas, e, p.transform, 'l8.zebra-unwedge')) return true;
  walk(arenas, e, p.transform, 7);
  return false;
}

export function walk(arenas: L8BossArenas, e: EntitySnapshot, at: { x: number; z: number }, speed: number): void {
  const boss = arenaBoss(e)!;
  const budget = ['elephant', 'gorilla'].includes(boss.arena) && boss.engaged ? 48000 : 1600;
  const def = l8BossArenas.find(a => a.id === boss.arena);
  walkNpc(arenas.w, e, at, speed * (def ? l8MoveSpeed(def) : 1), e.infected!, 0.2, budget, bodyNav(arenas, e), { routed: true });
}

/** PO 2026-12-16 ("I can just shoot the gorilla and it's doing nothing"; trace: the gorilla stood in a pocket between its gate
 * post and the path railing, which the infected grid's 0.65 m clearance passes and its own 0.7 m body does not): an animal
 * wider than the infected grid's clearance routes on a grid baked at its own body radius (same walls and live blockers),
 * rebuilt from the infected grid at most once a second after it changed (as the followers' body grid, followers/navs.ts:
 * every rebuild is a full-map bake, and the shared grid changes with every gate and loose prop). Narrower animals keep
 * the default follower grid. */
function bodyNav(arenas: L8BossArenas, e: EntitySnapshot) {
  const base = arenas.w.systems.infected!.nav,
    radius = actorRadius(e),
    tick = arenas.w.tick;
  if (radius <= base.clearance + 1e-6) return undefined;
  const cached = arenas.runtime.bodyNavs.get(radius);
  if (cached && cached.source === base && (cached.revision === base.revision || (tick - cached.tick < 60 && tick >= cached.tick)))
    return cached.grid;
  const grid = base.withClearance(radius);
  arenas.runtime.bodyNavs.set(radius, { source: base, revision: base.revision, tick, grid });
  return grid;
}

/** True when a diving bird's walk home since its impact has stalled (flamingoWedged); tracks progress in `motionProgress`
 * (only the zebra and the bull use it otherwise). */
function wedgedHome(e: EntitySnapshot, tick: number, impactTick: number): boolean {
  const progress = bossDetails(e).motionProgress;
  if (!progress || progress.at < impactTick || dist(e.transform, progress) > flamingoWedged.minM) {
    editBossDetails(e).motionProgress = { x: e.transform.x, z: e.transform.z, at: tick };
    return false;
  }
  return tick - progress.at >= flamingoWedged.ticks;
}
