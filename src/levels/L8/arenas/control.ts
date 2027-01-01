/**
 * L8 boss control steps: one boss tick through fight, lane and roof, staging, engaged, recovery, approach, scavenge and
 * lead (the steps of L8BossArenas.control).
 */
import { l8Route, inRect, zebraLaneZ, l8YardWalls, monkeyRoofDrop, monkeyLeaderRoof, monkeyLeaderWall } from '../data/bosses';
import { arenaBoss, bossDetails, bossScattered, editBossDetails } from '../actorState';
import { Status } from '../../../sim/status/Status';
import { animalSpine, infectedContactDistance } from '../../../sim/ai/CharacterSeparation';
import type { EntitySnapshot } from '../../../sim/world/types';
import { dist } from '../../../core/maths';
import { dHypot } from '../../../core/deterministicMath';
import type { L8BossArenas, BossTick } from '../L8BossArenas';
import { gorillaCover, predict, beginCycle, traverse, traverseStep, unwedge, scavenge } from './tactics';
import { start, advanceMove, recover, orbit, walk, leashed, elephantWindup } from './moves';
import { herdPlace, stampede } from './herd';
import { recentlyHit } from './awareness';

/** From the engaged flag on: the fight steps in order; the first one that decides ends the tick. */
export function controlFight(arenas: L8BossArenas, e: EntitySnapshot, c: BossTick): boolean {
  const { boss, arena, p } = c;
  boss.engaged = arena.phase !== 3 && !(arena.id === 'monkey' && boss.slot === 6 && arena.phase < 2);
  if (p.health.current <= 0 || arena.phase === 3) return true;
  // A flamingo's fly-home arc (moves.ts) lands even when its dive was cancelled mid-flight.
  if (arena.id === 'flamingo' && boss.traversal && !e.infected!.specialAttack) {
    traverseStep(arenas, e);
    return true;
  }
  // A stray walking back in (fight.ts) keeps walking until it is inside its enclosure again; moves in progress finish first.
  // She coming back within 12 m ends the walk home: it turns on her again (still attackable on the way).
  const homeward = bossDetails(e).homeward;
  if (homeward && !e.infected!.specialAttack && !boss.traversal) {
    const zone = l8Route.find(r => r.id === arena.id)!.zone;
    if (
      inRect(e.transform, { x0: zone.x0 + 1, z0: zone.z0 + 1, x1: zone.x1 - 1, z1: zone.z1 - 1 }) ||
      dist(e.transform, homeward) < 1 ||
      dist(e.transform, p.transform) <= 12
    )
      delete editBossDetails(e).homeward;
    else {
      walk(arenas, e, homeward, 7);
      return true;
    }
  }
  return (
    controlEngaged(arenas, e, c) ??
    controlRecovery(arenas, e, c) ??
    controlApproach(arenas, e, c) ??
    controlScavenge(arenas, e, c) ??
    controlLead(arenas, e, c)
  );
}

/** The zebra lane outside the stage and the monkey roof harassers. */
export function controlLaneAndRoof(arenas: L8BossArenas, e: EntitySnapshot, c: BossTick): boolean | undefined {
  const { boss, w, arena, def, p, b, roofHarasser } = c;
  if (arena.id === 'zebra' && arena.phase > 0 && arena.phase < 3) {
    const stage = l8Route.find(r => r.id === 'zebra')!;
    if (!inRect(p.transform, stage.zone)) {
      // A courier outside the paddock cannot be the target of a staging line along its fences. PO UAT 7/6 ('they should
      // attack as soon as they get aware of me'; 'not dangerous bc not attacking me'): drop that lane and let the herd come
      // for her through the open gate (the ordinary fight steps: close in, rear kick, a stampede aimed at her).
      if (arena.lane) arena.lane = undefined;
    }
  }
  // A monkey vaulting the fence (g-l8-uat) finishes its leap before anything else.
  if (arena.id === 'monkey' && !roofHarasser && boss.traversal) {
    traverseStep(arenas, e);
    // Landed beside her: a quick lunge-and-grab follows (0.3 s tell) before she can turn the gun on it.
    // (Not on the roof: a leader climbing in at phase two lands 4 m above her, g-l8-campaign review.)
    if (!boss.traversal && !boss.roof && dist(e.transform, p.transform) <= 6) start(arenas, e, 'monkey.grab', 18, 6, 0.8);
    return true;
  }
  if (roofHarasser) {
    const inArena = dist(p.transform, def.centre) <= def.radius;
    if (arena.phase > 0 && arena.phase < 3 && inArena && !boss.roof && !boss.traversal && !bossScattered(e) && w.tick >= boss.readyAt)
      traverse(arenas, e, { x: -12, y: 4.8, z: boss.slot === 2 ? 12.5 : 15.5 }, true);
    if ((!inArena || bossScattered(e)) && (boss.roof || boss.traversal?.roof) && (!boss.traversal || boss.traversal.roof)) {
      w.systems.infected!.cancelSpecial(e.id);
      traverse(arenas, e, { ...monkeyRoofDrop }, false);
    }
    if (boss.traversal) {
      traverseStep(arenas, e);
      return true;
    }
    if (boss.roof) {
      if (b.specialAttack) advanceMove(arenas, e, arena);
      else if (arena.phase > 0 && arena.phase < 3 && w.tick >= boss.readyAt) {
        if (w.systems.infected!.props.nearestObject(e, 3)) {
          start(arenas, e, 'monkey.debris', 48, 0, 1.2);
          boss.readyAt = w.tick + 120;
        } else {
          traverse(arenas, e, { ...monkeyRoofDrop }, false);
          boss.readyAt = w.tick + 360;
        }
      }
      return true;
    }
  }
  return undefined;
}

/** Gorilla traversal and ledge throws, scattered retreat and the pre-fight phase (orbit, victims, the elephant hold). */
export function controlStaging(arenas: L8BossArenas, e: EntitySnapshot, c: BossTick): boolean | undefined {
  const { boss, w, arena, def, b } = c;
  // Gorilla climbs and vaults; gorilla, lion and zebra unwedge hops (tactics.unwedge, a visible arc) land before anything else.
  if ((arena.id === 'gorilla' || arena.id === 'lion' || arena.id === 'zebra') && boss.traversal) {
    traverseStep(arenas, e);
    return true;
  }
  if (arena.id === 'gorilla' && bossDetails(e).ledgeThrow) {
    // The rock shelf top is at y=3; place the body's centre above it,
    // matching the .7 m centre height used on the arena floor.
    if (!boss.roof) {
      traverse(arenas, e, { x: 69, y: 3.7, z: -25 }, true);
      return true;
    }
    if (b.specialAttack) {
      advanceMove(arenas, e, arena);
      return true;
    }
    if (boss.barrage && !bossDetails(e).scavengeId) scavenge(arenas, e);
    if (!boss.barrage && !bossDetails(e).scavengeId && !b.specialAttack) {
      editBossDetails(e).ledgeThrow = false;
      // L8-11 (ledge is a short telegraphed phase, not a siege): after its throws the gorilla comes down and stays on the floor,
      // where she can hit it, for at least 10 s (plus the 1.5 s descent) before it may climb again.
      arena.ledgeAt = w.tick + 90 + 600;
      traverse(arenas, e, { x: 65, y: 0.7, z: -28 }, false);
      return true;
    }
    // Continue into the shared scavenge and throw handling below.
  }
  if (bossScattered(e)) {
    walk(arenas, e, { x: def.centre.x + 10, z: def.centre.z - 8 }, 6);
    return true;
  }
  if (!arena.phase) {
    // PO UAT 2 ('I was able to shoot three of them without any reaction'): a cage whose fight cannot start yet (an earlier
    // enclosure is still open) answers her hit: its animals come to the fence nearest her. The bull is still in its pocket.
    if (arena.id !== 'elephant' && recentlyHit(w.tick, arena.awareAt)) {
      const stage = l8Route.find(r => r.id === arena.id)!,
        z = stage.zone;
      walk(
        arenas,
        e,
        { x: Math.max(z.x0 + 1.5, Math.min(z.x1 - 1.5, c.p.transform.x)), z: Math.max(z.z0 + 1.5, Math.min(z.z1 - 1.5, c.p.transform.z)) },
        4.5,
      );
      return true;
    }
    const victim = arena.ids.map(id => w.entities.get(id)).find(v => v?.civilian && !v.infection && v.health.current > 0);
    if (arena.id === 'zebra') {
      // Keep converted zebras grazing in a spaced home line even while a
      // tunnel carrier is turning the rest of the herd.
      const slot = boss.slot - (def.count - 1) / 2;
      walk(arenas, e, { x: def.centre.x + slot * 4, z: def.centre.z }, 2);
    } else if (victim) {
      walk(arenas, e, victim.transform, 3);
      if (dist(e.transform, victim.transform) < 1.8 && victim.civilian!.state !== 'grabbed')
        w.systems.npcs!.civilians.outbreak!.grab(victim, e);
    } else if (arena.id === 'elephant') {
      // r32 (PO "This guy is not doing anything"): a bull that turned before his finale paces his fence line
      // and rams it every few seconds instead of standing idle; his bar stays hidden until the fight engages.
      const home = (editBossDetails(e).pace ??= { x: e.transform.x, z: e.transform.z }),
        leg = Math.floor(w.tick / 210) % 3;
      if (leg === 2 && !b.specialAttack) {
        if (w.tick % 210 === 0) start(arenas, e, 'elephant.swipe', elephantWindup.swipe, 0, 0);
        else walk(arenas, e, home, 2);
      } else if (b.specialAttack) advanceMove(arenas, e, arena);
      else walk(arenas, e, { x: home.x + (leg ? 3.5 : -3.5), z: home.z }, 2.6);
    } else orbit(arenas, e, arena, def.centre, 2);
    return true;
  }
  return undefined;
}

// The leader can leave through the gate. Pack members vaulting after the courier
// can also land in the blind strip between the west fence and the primate house.
// An idle pack member with no sightline climbs out using the leader's roof route.
function climbIntoPen(arenas: L8BossArenas, e: EntitySnapshot, { boss, arena, w, p, b }: BossTick): boolean {
  const entering = boss.slot === 6 && arena.phase === 2 && !bossDetails(e).leaderEntered;
  const zone = l8Route.find(r => r.id === 'monkey')!.zone;
  if (boss.roof && e.transform.y < monkeyLeaderRoof.y - 0.5) {
    traverse(arenas, e, { ...monkeyLeaderRoof }, true);
    return true;
  }
  if (boss.roof) {
    w.systems.infected!.cancelSpecial(e.id);
    traverse(arenas, e, { ...monkeyRoofDrop }, false);
    if (entering) editBossDetails(e).leaderEntered = true;
    return true;
  }
  if (entering && !inRect(e.transform, zone)) {
    traverse(arenas, e, { ...monkeyLeaderWall }, true);
    return true;
  }
  if (
    !b.specialAttack &&
    dist(e.transform, monkeyLeaderWall) < 6 &&
    inRect(p.transform, zone) &&
    stalkStalled(w.tick, e, 120) &&
    !w.systems.combat!.query.visible(e.transform, p.transform)
  ) {
    // Rise on this side of the fence first, clear of the house wall.
    delete editBossDetails(e).approachProgress;
    traverse(arenas, e, { x: e.transform.x, z: e.transform.z, y: monkeyLeaderWall.y }, true);
    return true;
  }
  if (entering) {
    walk(arenas, e, monkeyRoofDrop, 6);
    if (dist(e.transform, monkeyRoofDrop) < 1) editBossDetails(e).leaderEntered = true;
    else return true;
  }
  return false;
}

/** Stall recovery, the monkey leader entry, grabs, lion exposure, the chest-beat interrupt and moves in progress. */
export function controlEngaged(arenas: L8BossArenas, e: EntitySnapshot, c: BossTick): boolean | undefined {
  const { boss, w, arena, def, p, b } = c;
  if ((arena.id === 'zebra' || arena.id === 'elephant') && stallCharge(arenas, e, c)) return true;

  if (arena.id === 'monkey' && boss.slot === def.count - 1 && arena.phase < 2) {
    walk(arenas, e, { x: -22, z: 14 }, 3.5);
    return true;
  }
  if (arena.id === 'monkey' && !c.roofHarasser && climbIntoPen(arenas, e, c)) return true;
  if (b.grabUntil > w.tick) {
    if (((bossDetails(e).shakeHits ?? 0) > 0 && arena.id === 'monkey') || (arena.id === 'lion' && b.grabHits >= 2)) {
      b.grabUntil = 0;
      arena.counters++;
      recover(arenas, e, 120);
    } else {
      if (
        (arena.id === 'monkey' || arena.id === 'lion') &&
        w.tick >= b.grabNextTick &&
        dist(e.transform, p.transform) < 1.8 &&
        w.systems.combat!.query.visible(e.transform, p.transform)
      ) {
        b.grabNextTick = w.tick + 30;
        const attackId = w.systems.infected!.arenaAttackId();
        const lion = arena.id === 'lion';
        const amount = w.systems.combat!.damage.apply({
          sourceId: e.id,
          targetId: 1,
          attackId,
          actionId: lion ? 'infected.lion.bite' : 'infected.monkey.grab',
          origin: e.transform,
          direction: { x: b.dx, z: b.dz },
          base: lion ? 28 : 20,
          multiplier: 1,
          type: 'melee',
          knockback: 0,
          stagger: 0,
        });
        w.events.emit({
          type: 'infected.attack',
          tick: w.tick,
          sourceId: e.id,
          targetId: 1,
          attackId,
          special: lion ? 'lion.bite' : 'monkey.grab',
          amount,
        });
      }
      walk(arenas, e, p.transform, 2);
      return true;
    }
  }
  if (arena.id === 'lion' && w.tick < boss.exposedUntil && !b.specialAttack) return true;
  if (
    b.specialAttack?.move === 'gorilla.roar' &&
    b.specialAttack.stage === 'telegraph' &&
    bossDetails(e).displayHp !== undefined &&
    e.health.current < bossDetails(e).displayHp!
  ) {
    arena.counters++;
    editBossDetails(e).enraged = false;
    recover(arenas, e, 150);
    arenas.announce('Chest beat interrupted: punish the stagger!');
    return true;
  }
  if (b.specialAttack) {
    advanceMove(arenas, e, arena);
    return true;
  }
  const hop = bossDetails(e).hop;
  if (hop) {
    if (w.tick < hop.until && dist(e.transform, hop) > 0.4) {
      walk(arenas, e, hop, 9);
      return true;
    }
    delete editBossDetails(e).hop;
  }
  return undefined;
}

/** Gorilla cover and grace, the lion bite, Hale's key beat, stuns, readiness and follow-up throws. */
export function controlRecovery(arenas: L8BossArenas, e: EntitySnapshot, c: BossTick): boolean | undefined {
  const { boss, w, arena, p } = c;
  if (arena.id === 'gorilla' && gorillaCover(arenas, e, arena, p)) return true;
  // After a gorilla hit lands she gets 2.5 s before its next move starts (probe: throw then pound 1.5 s later, two pounds
  // 1.7 s apart, three ledge throws at 1.7 s; 3 low deaths). It prowls (or holds its shelf) meanwhile.
  if (arena.id === 'gorilla' && w.tick < (arena.graceAt ?? 0)) {
    if (!boss.roof) orbit(arenas, e, arena, p.transform, 3);
    return true;
  }
  if (arena.id === 'lion' && dist(e.transform, p.transform) <= 2.8 && w.tick >= boss.readyAt && w.tick >= (arena.graceAt ?? 0)) {
    start(arenas, e, 'lion.swipe', 24, 0, 2.8);
    boss.readyAt = w.tick + 210;
    return true;
  }
  // Hale's key beat can only fire in the first 30 ticks (LevelEightZoo); after that this opening loop re-charged her every
  // ~4 s with no cooldown whenever Hale was absent or far, so it is limited to that window.
  if (arena.id === 'elephant' && !arenas.mission.state.states['hale-keys'] && w.tick - arena.startedAt < 30) {
    const d = dist(e.transform, p.transform);
    // Hale remains with the survivor group outside the yard; the elephant
    // commits its opening breach charge toward the courier inside.
    if (d > 10) walk(arenas, e, p.transform, 6);
    else
      start(arenas, e, 'elephant.charge', 54, d + 1, 1.75, {
        x: (p.transform.x - e.transform.x) / (d || 1),
        z: (p.transform.z - e.transform.z) / (d || 1),
      });
    return true;
  }
  if (Status.stunned(e, w.tick)) return true;
  if (w.tick < boss.readyAt) {
    if (arena.id === 'elephant') walk(arenas, e, predict(arenas, e, 0.8, arena), 5);
    else orbit(arenas, e, arena, p.transform, 3);
    return true;
  }
  if (bossDetails(e).followUpThrow) {
    delete editBossDetails(e).followUpThrow;
    scavenge(arenas, e);
  }
  return undefined;
}

/** An approach run and the hunt toward the courier. */
export function controlApproach(arenas: L8BossArenas, e: EntitySnapshot, c: BossTick): boolean | undefined {
  const { boss, w, arena, p, b } = c;
  const move = bossDetails(e).approach;
  if (move) {
    const radius = move === 'gorilla.roar' ? 8 : 5;
    const gap = dist(e.transform, p.transform);
    if (gap > radius - 0.8) {
      // r39-markers (r38-vqa P2-4: 'the gorilla stayed 4.3 m away in chase for 3 min, the courier in the NE corner with her group between
      // them'): the walk to striking range is blocked by the group, so it never arrived and never struck. When it has not moved for 1.5 s
      // it strikes from where it stands if the area reaches her (the pound/roar radius, plus its 2 m body reach), and otherwise throws
      // a prop over the group (the barrage cycle); with nothing to throw it pounds regardless, so the fight always advances.
      const stuck = bossDetails(e).approachProgress;
      if (!stuck || dist(e.transform, stuck) > 0.25)
        editBossDetails(e).approachProgress = { x: e.transform.x, z: e.transform.z, at: w.tick };
      // A held-up gorilla acts after 0.9 s (PO 2026-12-16: "it's just shaking and doing nothing" while she shoots it).
      else if (w.tick - stuck.at >= (arena.id === 'gorilla' ? 54 : 90)) {
        delete editBossDetails(e).approachProgress;
        b.path.length = 0;
        b.goal = -1;
        if (
          arena.id === 'gorilla' &&
          w.solids.sweep(
            e,
            { x: (p.transform.x - e.transform.x) / (gap || 1), z: (p.transform.z - e.transform.z) / (gap || 1) },
            2,
            e.combat!.radius,
            false,
            false,
          ) < 0.3 &&
          unwedge(arenas, e, p.transform)
        )
          return true;
        if (arena.id === 'gorilla' && leapWedged(arenas, e, p, gap, radius)) return true;
        if (gap <= radius + 2) {
          delete editBossDetails(e).approach;
          start(arenas, e, move, 40, 0, radius + 2);
          return true;
        }
        delete editBossDetails(e).approach;
        if (w.systems.infected!.props.nearestObject(e, 25, true)) {
          boss.barrage = 3;
          scavenge(arenas, e);
        } else start(arenas, e, move, 40, 0, radius);
        return true;
      }
      // PO 2026-12-16 ("I can just shoot the gorilla and it's doing nothing"): beside her but with only a long way round to
      // her (a railing between them), it strikes from where it stands with its widened ring (drawn as it hits) instead of
      // walking off on the detour while she shoots it.
      if (gap <= radius + 2 && b.path.length && routeLength(c, e) > gap * 2.5 + 4 && w.systems.combat!.query.visible(e.transform, p.transform)) {
        delete editBossDetails(e).approachProgress;
        delete editBossDetails(e).approach;
        start(arenas, e, move, 40, 0, radius + 2);
        return true;
      }
      walk(arenas, e, predict(arenas, e, 0.8, arena), arena.id === 'gorilla' ? 8.5 : arena.phase === 2 ? 6.5 : 5.5);
      return true;
    }
    delete editBossDetails(e).approachProgress;
    delete editBossDetails(e).approach;
    start(arenas, e, move, arena.id === 'gorilla' && move === 'gorilla.pound' ? 42 : 60, 0, radius);
    return true;
  }
  if (boss.hunt) {
    const hunt = boss.hunt;
    const sprint = arena.phase === 2 ? 8 : 6.72;
    // g-l8-lions: a stalk walk held up for 0.5 s (its mate, a rock in the way) ends there: it goes for her from where it stands
    // (it used to stand blocked until the stalk timed out).
    if (dist(e.transform, hunt) > 1.2 && w.tick < hunt.until && !stalkStalled(w.tick, e)) {
      walk(arenas, e, hunt, hunt.flank || arena.phase === 2 ? sprint : 3.2);
      return true;
    }
    hunt.until = Math.min(hunt.until, w.tick);
    if (dist(e.transform, p.transform) > 9) {
      hunt.until = w.tick;
      walk(arenas, e, p.transform, sprint);
      return true;
    }
    const dx = p.transform.x - e.transform.x,
      dz = p.transform.z - e.transform.z,
      gap = dHypot(dx, dz) || 1;
    const run = Math.max(0, gap - infectedContactDistance(e.combat!.radius) - (animalSpine[e.archetype ?? ''] ?? 0));
    // Cover is useful while stalking, but a leap cannot pass through a jersey
    // barrier. Navigate around it before committing the visible windup.
    if (w.solids.sweep(e, { x: dx / gap, z: dz / gap }, run, e.combat!.radius, false, false) + 0.05 < run) {
      // g-l8-lions (bot seed 3: the lioness stood 5.2 m from her behind a habitat rock for 35 s, its walk round making no
      // progress): a lion held up there for 0.5 s hops clear to a spot with a free line to her (the gorilla's unwedge).
      // At most one hop per stalk.
      if (!hunt.hopped && stalkStalled(w.tick, e) && unwedge(arenas, e, p.transform, 'l8.lion-unwedge')) {
        hunt.hopped = true;
        delete editBossDetails(e).approachProgress;
        return true;
      }
      walk(arenas, e, p.transform, sprint);
      return true;
    }
    // g-l8-lions: while the post-hit grace runs it keeps circling her on the stalk ring (it used to stand on its flank mark).
    if (w.tick < (arena.graceAt ?? 0)) {
      orbit(arenas, e, arena, p.transform, 3.2);
      return true;
    }
    // g-l8-lions: both lions now hunt on their own clocks; a leap waits (circling) until the mate's move has struck.
    if (arena.id === 'lion' && mateLeaping(w, arena, e)) {
      orbit(arenas, e, arena, p.transform, 3.2);
      return true;
    }
    // A mate's retaliation leap is a lighter, telegraphed rake (40 HP, short knockdown, no pin): pressure, not an execution.
    editBossDetails(e).mateLunge = !!hunt.mate;
    delete boss.hunt;
    start(arenas, e, hunt.flank ? 'lion.flank' : 'lion.pounce', 36, 8, 1);
    return true;
  }
  return undefined;
}

/** Gorilla scavenging for throwables and smash targets. */
export function controlScavenge(arenas: L8BossArenas, e: EntitySnapshot, c: BossTick): boolean | undefined {
  const { boss, w, arena, p, b } = c;
  if (arena.id === 'gorilla' && boss.barrage && !bossDetails(e).scavengeId) scavenge(arenas, e);
  const scavengeId = bossDetails(e).scavengeId;
  if (scavengeId) {
    if (arena.id === 'gorilla' || arena.id === 'monkey') {
      const progress = bossDetails(e).scavengeProgress;
      if (!progress || dist(e.transform, progress) > 0.25)
        editBossDetails(e).scavengeProgress = { x: e.transform.x, z: e.transform.z, at: w.tick };
      else if (w.tick - progress.at >= 120) {
        // A displaced prop can leave a locally blocked route. Resume the fight
        // rather than spending the whole phase trying to walk through cover.
        delete editBossDetails(e).scavengeId;
        delete editBossDetails(e).scavengeProgress;
        boss.barrage = 0;
        b.path.length = 0;
        b.goal = -1;
        if (arena.id === 'gorilla') {
          unwedge(arenas, e, p.transform);
          editBossDetails(e).approach = 'gorilla.pound';
        } else start(arenas, e, 'monkey.grab', 48, 10, 0.8);
        return true;
      }
    }
    const object = w.entities.get(scavengeId),
      prop = w.systems.props?.items.find(p => p.entityId === scavengeId);
    const pose = prop?.body.translation() ?? object?.transform;
    if (!pose) {
      delete editBossDetails(e).scavengeId;
      delete editBossDetails(e).scavengeProgress;
    } else if (dist(e.transform, pose) > 2.4) {
      walk(arenas, e, pose, arena.phase === 2 ? 5.5 : 4);
      return true;
    } else {
      delete editBossDetails(e).scavengeId;
      delete editBossDetails(e).scavengeProgress;
      start(arenas, e, arena.id === 'monkey' ? 'monkey.debris' : 'gorilla.grab-throw', arena.phase === 2 ? 36 : 48, 0, 1);
      return true;
    }
  }
  if (bossDetails(e).smashId) {
    const object = w.systems.destruction?.objects.find(o => o.id === bossDetails(e).smashId);
    if (!object || object.state.collapsed) delete editBossDetails(e).smashId;
    else {
      const pose = w.systems.destruction!.pose(object).p,
        at = { x: pose[0], z: pose[2] };
      if (dist(e.transform, at) > 1.6) {
        walk(arenas, e, at, 5);
        return true;
      }
      start(arenas, e, 'gorilla.pound', 60, 0, 5);
      return true;
    }
  }
  return undefined;
}

/** Zebra kicks and lane staging, then the herd lead's next move toward the courier. */
export function controlLead(arenas: L8BossArenas, e: EntitySnapshot, c: BossTick): boolean {
  const { boss, w, arena, def, p } = c;
  // PO 2026-11-25: "they're not attacking me. I can just stay there and do nothing." Between stampedes a zebra closes in and
  // kicks (the move turns its rear to her; 36-tick windup to dodge) instead of needing her to stand exactly behind it.
  // L8-11 (PO: 'the player must have a fair chance'): each zebra kept its own 4 s kick timer, so the herd chained four kicks
  // in 4 s (100 HP, stand-and-shoot probe death at 9 m). The herd now kicks one at a time, at least 4 s apart (as one zebra did).
  if (arena.id === 'zebra' && dist(e.transform, p.transform) < 2.4 && w.tick >= boss.readyAt && w.tick >= (arena.graceAt ?? 0)) {
    start(arenas, e, 'zebra.kick', 36, 0, 2);
    boss.readyAt = w.tick + 240;
    arena.graceAt = w.tick + 240;
    return true;
  }
  if (arena.id === 'zebra' && arena.lane?.staging) {
    const lane = arena.lane,
      stage = l8Route.find(r => r.id === 'zebra')!;
    const lineZ = zebraLaneZ(lane.side);
    const aim = predict(arenas, e, 1 + Math.abs(p.transform.z - lineZ) / 15, arena);
    lane.x = Math.max(stage.zone.x0 + 2, Math.min(stage.zone.x1 - 2, aim.x));
    const goal = { x: lane.x + (boss.slot - 1.5) * 0.95, z: lineZ };
    walk(arenas, e, goal, 7);
    const members = arena.ids.map(id => w.entities.get(id)).filter((v): v is EntitySnapshot => !!v?.infected && v.health.current > 0);
    const ready = members.every(v => !v.infected!.specialAttack && w.tick >= arenaBoss(v)!.readyAt);
    const aligned = members.every(v => dist(v.transform, { x: lane.x + (arenaBoss(v)!.slot - 1.5) * 0.95, z: goal.z }) < 1.6);
    // A straggler at a fence must not leave the rest of the herd waiting.
    if ((ready && aligned) || w.tick - (lane.startedAt ?? w.tick) >= 90) {
      lane.staging = false;
      arena.nextAt = w.tick + (arena.phase === 2 ? 360 : 480);
      // PO UAT 6 ('All Zebras are attacking to the left, although I am standing right of them'): the herd charged along the
      // lane axis from wherever it stood, so a zebra that had not reached the line ran past her. Each now charges at her.
      stampede(arenas, members);
    }
    return true;
  }
  const lead =
    arena.ids.find(id => {
      const member = w.entities.get(id);
      return member && member.health.current > 0 && !arenaBoss(member)?.roof && !arenaBoss(member)?.traversal;
    }) === e.id;
  if (lead && w.tick >= arena.nextAt && (arena.id !== 'elephant' || w.tick >= (arena.graceAt ?? 0))) {
    arena.cycle++;
    arena.nextAt =
      w.tick +
      (arena.id === 'elephant'
        ? arena.phase === 2
          ? 240
          : 330
        : arena.id === 'monkey'
          ? arena.phase === 2
            ? 180
            : 240
          : arena.id === 'gorilla'
            ? // g-l8-uat (PO: 'Still easy to win without taking any damage'): the gorilla's next move comes sooner.
              arena.phase === 2
              ? 180
              : 240
            : arena.phase === 2
              ? 300
              : 420);
    beginCycle(arenas, e, arena);
  } else if (
    arena.id === 'lion' &&
    w.tick >= boss.readyAt &&
    w.tick >= (arena.graceAt ?? 0) &&
    !mateLeaping(w, arena, e)
  ) {
    // g-l8-lions (PO: 'Lions aren ot really attackoing me'; screenshot: the lioness down, the male a few metres away): between
    // the cycle's leaps a ready lion closes in at a run and swipes when it reaches her (the telegraphed 0.4 s swipe in
    // controlRecovery) instead of circling until the next cycle. Leaps stay on the cycle: one landed pounce and its pin are
    // most of her health, so the extra pressure comes from swipes.
    walk(arenas, e, leashed(arenas, e, arena, p.transform), 6.72);
  } else if (arena.id === 'elephant' && dist(e.transform, p.transform) < 4 && w.tick >= (arena.graceAt ?? 0) && w.tick >= boss.readyAt) {
    // PO 11-30: up close he alternates the trunk swipe with the reared stomp (leave the ring).
    if (arena.cycle % 2) start(arenas, e, 'elephant.swipe', elephantWindup.swipe, 0, 5.5);
    else start(arenas, e, 'elephant.stomp', elephantWindup.stomp, 0, 6);
    // Between its big moves it keeps swinging at her up close (PO 2026-12-16), one close move every 2.5 s.
    boss.readyAt = w.tick + 150;
  } else if (arena.id === 'elephant') walk(arenas, e, predict(arenas, e, 0.8, arena), 5);
  else if (arena.id === 'flamingo') {
    // PO 2026-11-30 ('Flamingos ... are not really attacking, so I can shoot them one by one'): between the flock's volleys
    // every bird that has landed takes its own telegraphed dive at her (red lane, 0.6 s windup), staggered at least
    // 0.9 s (phase 2: 0.65 s) apart and never inside the 1.25 s after a dive hit her.
    if (
      w.tick >= boss.readyAt &&
      w.tick >= (arena.graceAt ?? 0) &&
      w.tick >= (arena.diveAt ?? 0) &&
      dist(e.transform, p.transform) <= 18 &&
      w.systems.combat!.query.visible(e.transform, p.transform)
    ) {
      start(arenas, e, 'flamingo.dive', 36, 15, 1.1);
      arena.diveAt = w.tick + (arena.phase === 2 ? 40 : 55);
      boss.readyAt = w.tick + 150;
    } else if (
      inRect(p.transform, l8Route.find(r => r.id === 'flamingo')!.zone) &&
      // g-l8-uat (set run: one bird sat on its pad behind cover, out of her sight, and dived into the obstacle for minutes,
      // "Phase 2 · 1 left"): a bird that cannot see her leaves its pad and comes round to her.
      w.systems.combat!.query.visible(e.transform, p.transform)
    )
      orbit(arenas, e, arena, def.centre, 6);
    // PO UAT 7: a flock that noticed her outside the pond comes for her (it used to circle the pond while she shot it).
    else walk(arenas, e, p.transform, 6);
  } else if (arena.id === 'zebra') walk(arenas, e, herdPlace(arenas, e, arena), 7);
  // Monkeys circle her at a run (g-l8-uat: agile pack; the old 4 m/s walk let her pick them off one by one).
  else orbit(arenas, e, arena, p.transform, arena.id === 'monkey' ? 7 : 4);
  return true;
}

/** Length of the animal's current route (its path cells from where it stands). */
function routeLength(c: BossTick, e: EntitySnapshot): number {
  const nav = c.w.systems.infected!.nav;
  let length = 0,
    from = { x: e.transform.x, z: e.transform.z };
  for (const cell of c.b.path) {
    const to = { x: nav.x(cell), z: nav.z(cell) };
    length += dist(from, to);
    from = to;
  }
  return length;
}

/** Less than 0.3 m progress over the observation window (0.5 s for stalking lions). */
function stalkStalled(tick: number, e: EntitySnapshot, ticks = 30): boolean {
  const progress = bossDetails(e).approachProgress;
  if (!progress || dist(e.transform, progress) > 0.3) {
    editBossDetails(e).approachProgress = { x: e.transform.x, z: e.transform.z, at: tick };
    return false;
  }
  return tick - progress.at >= ticks;
}

/** A lion's mate has a move in its tell or strike (not its recovery): the other lion's leap waits, so two never land together. */
function mateLeaping(w: BossTick['w'], arena: BossTick['arena'], e: EntitySnapshot): boolean {
  return arena.ids.some(id => {
    const mate = id === e.id ? undefined : w.entities.get(id),
      move = mate && mate.health.current > 0 ? mate.infected?.specialAttack : undefined;
    return !!move && move.stage !== 'recovery';
  });
}

/** A zebra or the bull that has not moved for 1.5 s charges (through the yard breach when the north wall is between them). */
function stallCharge(arenas: L8BossArenas, e: EntitySnapshot, c: BossTick): boolean {
  const { w, arena, p, b } = c;
  const progress = bossDetails(e).motionProgress;
  if (!progress || b.specialAttack || dist(e.transform, progress) > 0.02)
    editBossDetails(e).motionProgress = { ...e.transform, at: w.tick };
  else if (w.tick - progress.at >= 90 && w.tick >= (arena.id === 'elephant' ? (arena.graceAt ?? 0) : 0)) {
    // A blocked fence approach becomes a new, visible charge at the courier.
    // Never leave a large animal waiting indefinitely for its navigation goal.
    // g-l8-uat: with the yard's north wall between them (she in the entry strip, he in the yard or the other way round;
    // his 1.2 m body cannot path the breach), the bull charges through the breach toward her side instead of into the wall.
    if (
      arena.id === 'elephant' &&
      arena.breachAt &&
      Math.sign(e.transform.z - l8YardWalls[2].z) !== Math.sign(p.transform.z - l8YardWalls[2].z)
    ) {
      const through = { x: l8YardWalls[2].x, z: l8YardWalls[2].z + Math.sign(p.transform.z - l8YardWalls[2].z) * 3 },
        d = dist(e.transform, through) || 1;
      start(arenas, e, 'elephant.charge', 48, d, 1.75, { x: (through.x - e.transform.x) / d, z: (through.z - e.transform.z) / d });
      editBossDetails(e).motionProgress = { ...e.transform, at: w.tick };
      return true;
    }
    // g-l8-uat (set run: a courier in the pocket behind the yard block took no damage in 83 s; the 1.2 m bull cannot fit
    // round it): an unreachable courier within 10 m gets a rearing stomp whose shock ring reaches her across the block.
    const gap = dist(e.transform, p.transform);
    if (
      arena.id === 'elephant' &&
      gap <= 10 &&
      w.solids.sweep(
        e,
        { x: (p.transform.x - e.transform.x) / (gap || 1), z: (p.transform.z - e.transform.z) / (gap || 1) },
        gap,
        e.combat!.radius,
        false,
        false,
      ) +
        2 <
        gap
    ) {
      start(arenas, e, 'elephant.stomp', elephantWindup.stomp, 0, gap + 1);
      editBossDetails(e).motionProgress = { ...e.transform, at: w.tick };
      return true;
    }
    if (arena.id === 'elephant') start(arenas, e, 'elephant.charge', 60, 44, 1.75);
    else stampede(arenas, [e]);
    editBossDetails(e).motionProgress = { ...e.transform, at: w.tick };
    return true;
  }
  return false;
}

/** g-l8-uat: a gorilla wedged against cover out of reach (r 5) used to pound the air from 6.3 m four times in a row (probe
 * after the ledge descent); it now leaps the obstacle to land beside her and keeps its approach move. */
function leapWedged(arenas: L8BossArenas, e: EntitySnapshot, p: EntitySnapshot, gap: number, radius: number): boolean {
  const ux = (p.transform.x - e.transform.x) / (gap || 1),
    uz = (p.transform.z - e.transform.z) / (gap || 1);
  if (gap <= radius || arenas.w.solids.sweep(e, { x: ux, z: uz }, gap, e.combat!.radius, false, false) + 0.5 >= gap - radius) return false;
  // The leap clears the obstacle beside it (at most 6 m, PO 2026-12-16: no flying across the zoo); the walk does the rest.
  const k = Math.max(0, Math.min(6, gap - 2.5));
  traverse(arenas, e, { x: e.transform.x + ux * k, y: 0.7, z: e.transform.z + uz * k }, false);
  return true;
}
