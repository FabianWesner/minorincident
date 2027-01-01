import { arenaBoss, bossDetails, editBossDetails } from '../actorState';
/**
 * L8 boss tactics: gorilla cover, the courier's motion and its prediction, the attack cycle, lobs at a group,
 * hunting, roof traversal, unwedging and scavenging. Functions of the L8BossArenas controller.
 */
import { phaseOf } from '../../../core/agent';
import { keyed } from '../../../sim/world/AgentKeys';
import { l8Route, inRect } from '../data/bosses';
import type { EntitySnapshot } from '../../../sim/world/types';
import { actorRadius } from '../../../sim/world/SolidRegistry';
import { dist } from '../../../core/maths';
import { l8Of } from '../access';
import { dHypot, dAtan2, dCos, dSin } from '../../../core/deterministicMath';
import type { L8BossArenas, L8ArenaState } from '../L8BossArenas';
import { start, walk, elephantWindup } from './moves';
import { stampede } from './herd';

/** r42-arenas (r41-vqa: 'the gorilla is dead in ~7 s to the MG ... and never hits her'). Its HP is untouched; a gorilla that loses >= 90 HP in 1.5 s
 * while she is still more than 6 m away breaks line of sight behind the nearest standing pillar for ~2 s, then comes out at a run with a pound, so a
 * stand-and-spray courier gets the fight on the animal's terms (a cover dance, then claws) instead of deleting it from the doorway. */
export function gorillaCover(arenas: L8BossArenas, e: EntitySnapshot, arena: L8ArenaState, p: EntitySnapshot): boolean {
  const w = arenas.w,
    b = e.infected!;
  const mark = bossDetails(e).hpMark;
  if (!mark || w.tick - mark.at > 90) editBossDetails(e).hpMark = { hp: e.health.current, at: w.tick };
  const gap = dist(e.transform, p.transform);
  const c = bossDetails(e).cover;
  if (c) {
    if (w.tick >= c.until || gap < 3) {
      delete editBossDetails(e).cover;
      editBossDetails(e).coverAt = w.tick + 240;
      editBossDetails(e).approach = 'gorilla.pound';
      editBossDetails(e).hpMark = { hp: e.health.current, at: w.tick };
      return false;
    }
    if (dist(e.transform, c) > 1) {
      walk(arenas, e, c, 8.5);
      c.hold = w.tick;
      return true;
    }
    // At its pillar it waits 0.75 s (was 1.5 s), and not at all while her rounds still reach it there (PO 2026-12-16:
    // "I can just shoot the gorilla and it's doing nothing").
    c.until = Math.min(c.until, (c.hold ?? w.tick) + 45);
    if (e.health.current < (mark?.hp ?? e.health.current) - 30) c.until = w.tick;
    return true;
  }
  if (
    arena.phase < 1 ||
    w.tick < (bossDetails(e).coverAt ?? 0) ||
    gap <= 6 ||
    !mark ||
    mark.hp - e.health.current < 90 ||
    w.tick - mark.at > 90
  )
    return false;
  // Hide spot: a point beside a standing pillar that the courier's rifle line does not reach (the pillars are thin in x and long in z, so the spot depends on where she stands).
  const spots = (w.systems.destruction?.objects.filter(o => o.id.includes('l8-gorilla-pillar') && !o.state.collapsed) ?? [])
    .flatMap(o =>
      [
        [-2.4, -2.4],
        [-2.4, 0],
        [-2.4, 2.4],
        [2.4, -2.4],
        [2.4, 0],
        [2.4, 2.4],
        [0, -3.2],
        [0, 3.2],
      ].map(([ox, oz]) => ({ x: o.home.p[0] + ox, z: o.home.p[2] + oz })),
    )
    .filter(c => !w.systems.combat!.query.shotVisible(p.transform, { ...c, y: 0.7 }) && dist(c, p.transform) > 5)
    .sort((a, c) => dist(p.transform, a) + 0.3 * dist(e.transform, a) - dist(p.transform, c) - 0.3 * dist(e.transform, c));
  if (!spots.length) {
    editBossDetails(e).coverAt = w.tick + 240;
    return false;
  }
  b.path.length = 0;
  b.goal = -1;
  editBossDetails(e).cover = { ...spots[0], until: w.tick + 240 };
  return true;
}

/** Lead uses resolved past movement, including a sustained turn. Changing direction after the cue beats it. */
export function observeMotion(arenas: L8BossArenas, arena: L8ArenaState, p: EntitySnapshot): void {
  const w = arenas.w;
  const observed = arena.ids.some(id => {
    const e = w.entities.get(id);
    return (
      e?.infected &&
      e.health.current > 0 &&
      dist(e.transform, p.transform) <= 32 &&
      (w.systems.combat!.query.visible(e.transform, p.transform) || w.systems.infected!.hearing.hears(e, p.transform, 1))
    );
  });
  if (!observed) return;
  const last = arena.track,
    dt = last ? (w.tick - last.at) / 60 : 0;
  const dx = last ? p.transform.x - last.x : 0,
    dz = last ? p.transform.z - last.z : 0;
  const valid = dt > 0 && dt < 0.1 && dHypot(dx, dz) < 1;
  const vx = valid ? dx / dt : 0,
    vz = valid ? dz / dt : 0;
  const turn =
    last && dHypot(vx, vz) > 1 && dHypot(last.vx, last.vz) > 1
      ? Math.max(-1.2, Math.min(1.2, dAtan2(last.vx * vz - last.vz * vx, last.vx * vx + last.vz * vz) / dt))
      : 0;
  arena.track = { x: p.transform.x, z: p.transform.z, vx, vz, turn: (last?.turn ?? 0) * 0.8 + turn * 0.2, at: w.tick };
}

export function predict(arenas: L8BossArenas, e: EntitySnapshot, seconds: number, arena: L8ArenaState): { x: number; z: number } {
  const p = arenas.w.entities.get(1)!.transform,
    t = arena.track;
  if (!t)
    return arenas.w.systems.combat!.query.visible(e.transform, p) && dist(e.transform, p) <= 32
      ? { x: p.x, z: p.z }
      : { x: e.transform.x + dCos(e.transform.yaw) * 6, z: e.transform.z - dSin(e.transform.yaw) * 6 };
  if (arenas.w.tick - t.at > 2) return { x: t.x, z: t.z };
  if (Math.abs(t.turn) < 0.05) return { x: p.x + t.vx * seconds, z: p.z + t.vz * seconds };
  const angle = t.turn * seconds,
    s = dSin(angle),
    c = dCos(angle);
  return { x: p.x + (t.vx * s + t.vz * (c - 1)) / t.turn, z: p.z + (t.vx * (1 - c) + t.vz * s) / t.turn };
}

/** The dive's 1.1 m strike radius: a lane is open when the bird can get this close to its target. */
const diveReach = 1.1;

/** Where a flamingo dive starting now is aimed (start()'s prediction for its 36-tick windup at 17 m/s). */
export function diveTarget(arenas: L8BossArenas, bird: EntitySnapshot, arena: L8ArenaState): { x: number; z: number } {
  const p = arenas.w.entities.get(1)!;
  return predict(arenas, bird, Math.min(2.5, 0.6 + dist(bird.transform, p.transform) / 17), arena);
}

/** Whether a flamingo diving at `target` can reach it (within its strike radius): no scenery on the lane (a dive stops at
 * a solid). Used by the volley only: the per-bird dive (control.ts) and a nav.clear walk of the lane were measured with a
 * mortal dodging courier and made the flock deadlier (2/9 deaths to 5-6/9; g-l8-playtest README), so they are not applied.
 * g-l8-playtest (pre-deploy P2-4): the last bird dived from its pad into the south-east reed clump (9.5, -23.5) every
 * volley, stopped behind it, flew home and repeated; her shots hit the reeds ('Kill flamingos 7/8 · 1 left' for minutes). */
export function diveLaneOpen(arenas: L8BossArenas, bird: EntitySnapshot, target: { x: number; z: number }): boolean {
  const w = arenas.w,
    dx = target.x - bird.transform.x,
    dz = target.z - bird.transform.z,
    length = dHypot(dx, dz);
  const need = length - diveReach;
  if (need <= 0) return true;
  const ux = dx / length,
    uz = dz / length,
    radius = bird.combat!.radius;
  return w.solids.sweep(bird, { x: ux, z: uz }, need, radius, false, false) >= need;
}

export function beginCycle(arenas: L8BossArenas, e: EntitySnapshot, arena: L8ArenaState): void {
  const live = arena.ids.map(id => arenas.w.entities.get(id)).filter((v): v is EntitySnapshot => !!v?.infected && v.health.current > 0);
  if (arena.id === 'flamingo') {
    // Launch birds with a clear lane first, so a flock does not waste its
    // dives immediately colliding with its own members or the enclosure.
    const lanes = live
      .filter(bird => !bird.infected!.specialAttack && !arenaBoss(bird)!.traversal)
      .map(bird => {
        const target = diveTarget(arenas, bird, arena),
          dx = target.x - bird.transform.x,
          dz = target.z - bird.transform.z,
          length = dHypot(dx, dz) || 1;
        const clear = arenas.w.solids.sweep(bird, { x: dx / length, z: dz / length }, length, bird.combat!.radius, false, true);
        return { bird, length, clear, open: diveLaneOpen(arenas, bird, target) };
      })
      .sort((a, b) => b.clear / b.length - a.clear / a.length || a.length - b.length);
    // A bird dives only on a lane whose first half is free of bodies and that lets it reach her (diveLaneOpen); otherwise
    // it sits the volley out and walks round to her (control.ts).
    for (const { bird } of lanes.filter(l => l.clear >= l.length * 0.5 && l.open).slice(0, 3))
      start(arenas, bird, 'flamingo.dive', 36, 15, 1.1);
  } else if (arena.id === 'zebra') {
    const side = arena.cycle % 2 ? 1 : -1,
      predicted = predict(arenas, e, 2.2, arena),
      zone = l8Route.find(r => r.id === 'zebra')!.zone;
    // PO UAT 7: outside the paddock there is no fence line to stage on; the free zebras stampede straight at her.
    if (!inRect(arenas.w.entities.get(1)!.transform, zone)) {
      stampede(
        arenas,
        live.filter(member => !member.infected!.specialAttack),
      );
      return;
    }
    arena.lane = { x: Math.max(zone.x0 + 2, Math.min(zone.x1 - 2, predicted.x)), side, staging: true, startedAt: arenas.w.tick };
  } else if (arena.id === 'lion') {
    if (live.length > 1 && arena.cycle % 2 === 0) {
      start(arenas, e, 'lion.roar', 36, 0, 8);
      const lioness = live.find(v => arenaBoss(v)!.slot === 1);
      if (lioness && !lioness.infected!.specialAttack) hunt(arenas, lioness, true);
    } else hunt(arenas, e, false, live.length === 1);
  } else if (arena.id === 'elephant') {
    // PO 2026-11-30 ('far too weak and boring. Doesn't make any special moves'): the climax cycles charge, trumpet and stomp.
    // Trumpet (0.8 s, trunk up): calls the infected of the yard to her and two runners through the nearest broken gate.
    // Stomp (1 s rear-up, 6 m ring): radial shockwave, 30 HP and a short knockdown; from afar it is a charge instead.
    const d = dist(e.transform, arenas.w.entities.get(1)!.transform),
      turn = arena.cycle % 3;
    if (turn === 1) start(arenas, e, 'elephant.trumpet', 48, 0, 0);
    else if (turn === 2 && d <= 9) start(arenas, e, 'elephant.stomp', elephantWindup.stomp, 0, 6);
    else start(arenas, e, 'elephant.charge', arena.phase === 2 ? 42 : 54, 44, 1.75);
  } else if (arena.id === 'gorilla') {
    const pillar =
      arena.phase === 2 && arena.cycle % 2 === 0
        ? arenas.w.systems.destruction?.objects
            .filter(o => o.id.includes('l8-gorilla-pillar') && !o.state.collapsed)
            .sort(
              (a, b) => dist(e.transform, { x: a.home.p[0], z: a.home.p[2] }) - dist(e.transform, { x: b.home.p[0], z: b.home.p[2] }),
            )[0]
        : undefined;
    if (arena.cycle % 4 === 1) editBossDetails(e).approach = 'gorilla.roar';
    // A ledge visit is at most two telegraphed throws (it was three, and a static courier on the floor could barely hit back),
    // and the climb waits for its 10 s floor time after the last visit.
    // PO 2026-12-16 ("the gorilla jumps back to his house ... it's literally flying through the half of the zoo"): the climb
    // is a 1.5 s arc, so it starts only from the floor below the shelf, never from out in the zoo where it chased her.
    else if (arena.cycle % 4 === 2 && arenas.w.tick >= (arena.ledgeAt ?? 0) && dist(e.transform, { x: 69, z: -25 }) <= 6) {
      editBossDetails(e).ledgeThrow = true;
      arenaBoss(e)!.barrage = 2;
    } else if (dist(e.transform, arenas.w.entities.get(1)!.transform) < 3.8) start(arenas, e, 'gorilla.grab-slam', 42, 0, 2.8);
    else if (dist(e.transform, arenas.w.entities.get(1)!.transform) < 5 && arenas.w.systems.infected!.props.nearestObject(e, 25, true)) {
      arenaBoss(e)!.barrage = 3;
      scavenge(arenas, e);
    } else if (pillar) editBossDetails(e).smashId = pillar.id;
    else editBossDetails(e).approach = 'gorilla.pound';
  } else {
    // PO 2026-11-30 ('They should do more, eg attacking my survivors while I fight'): every other cycle one monkey grabs debris
    // and lobs it over the fence at the waiting group (telegraphed landing ring; it stays inside its pen).
    const thrower =
      arena.cycle % 2 === 0
        ? lobAtGroup(
            arenas,
            arena,
            live.filter(
              m => !arenaBoss(m)!.roof && !arenaBoss(m)!.traversal && ![2, 5, 6].includes(arenaBoss(m)!.slot) && !m.infected!.specialAttack,
            ),
          )
        : undefined;
    for (const member of live) {
      if (
        member === thrower ||
        arenaBoss(member)!.roof ||
        arenaBoss(member)!.traversal ||
        (arenaBoss(member)!.slot === 6 && arena.phase < 2)
      )
        continue;
      // g-l8-uat: with the courier outside the pen, one monkey too far for its dash throws debris at her over the fence (one
      // at a time: several monkeys sent to the same prop jammed round it); the others leap at her.
      const outside = !inRect(arenas.w.entities.get(1)!.transform, l8Route.find(r => r.id === 'monkey')!.zone),
        far = dist(member.transform, arenas.w.entities.get(1)!.transform) > 10,
        throwing = live.some(m => m !== member && (!!bossDetails(m).scavengeId || m.infected!.specialAttack?.move === 'monkey.debris'));
      // Every other monkey of the pack vaults the fence and lands beside her (a 1.5 s leap arc, 4 m to her side): she cannot hold
      // the doorway against the pack.
      const pt = arenas.w.entities.get(1)!.transform,
        gap = dist(member.transform, pt);
      if (
        outside &&
        arenaBoss(member)!.slot % 2 === 0 &&
        gap <= 16 &&
        inRect(member.transform, l8Route.find(r => r.id === 'monkey')!.zone)
      ) {
        const side = (arenaBoss(member)!.slot / 2 + arena.cycle) % 2 ? 1 : -1,
          ux = (pt.x - member.transform.x) / (gap || 1),
          uz = (pt.z - member.transform.z) / (gap || 1);
        traverse(arenas, member, { x: pt.x - uz * side * 4, y: 0.7, z: pt.z + ux * side * 4 }, false);
        continue;
      }
      if (outside ? far && !throwing : (arena.cycle + phaseOf(keyed(member), 3)) % 3 === 0) scavenge(arenas, member);
      // A rolling pack attack: the dashes leave one after another (0.2 s apart) from round her, not all on one breath.
      // The leap covers the gap to her (6-14 m) instead of a fixed 10 m that fell short from across the pen.
      else start(arenas, member, 'monkey.grab', 40 + arenaBoss(member)!.slot * 12, Math.max(6, Math.min(14, gap + 1)), 0.8);
    }
  }
}

/** PO 2026-11-30: one monkey at a time picks up debris inside the pen and lobs it at the nearest waiting survivor (8 HP and a short
 * knockdown on a survivor; the lob arcs over the fence and the gate barrier). The animal never leaves the pen. */
export function lobAtGroup(arenas: L8BossArenas, arena: L8ArenaState, candidates: EntitySnapshot[]): EntitySnapshot | undefined {
  const w = arenas.w,
    stage = l8Route.find(r => r.id === arena.id)!,
    gate = stage.entry;
  if (
    !gate ||
    arena.phase < 1 ||
    arena.phase > 2 ||
    arena.ids.some(id => !!(w.entities.get(id) && bossDetails(w.entities.get(id)!).throwAt))
  )
    return undefined;
  const group = l8Of(arenas.mission)!
    .followers()
    .filter(
      f =>
        f.health.current > 0 &&
        !f.infected &&
        !f.infection &&
        f.passengerOf === undefined &&
        !inRect(f.transform, stage.zone) &&
        dist(f.transform, gate) <= 14,
    )
    .sort((a, b) => dist(a.transform, gate) - dist(b.transform, gate) || a.id - b.id);
  const thrower = candidates
    .filter(c => !bossDetails(c).scavengeId && w.systems.infected!.props.nearestObject(c, 25))
    .sort((a, b) => dist(a.transform, gate) - dist(b.transform, gate) || a.id - b.id)[0];
  if (!group.length || !thrower) return undefined;
  editBossDetails(thrower).throwAt = { id: group[0].id, x: group[0].transform.x, z: group[0].transform.z };
  scavenge(arenas, thrower);
  if (!bossDetails(thrower).scavengeId && !thrower.infected!.specialAttack) {
    delete editBossDetails(thrower).throwAt;
    return undefined;
  }
  w.events.emit({ type: 'mission.signal', tick: w.tick, name: `l8.arena.${arena.id}.lob`, actorId: thrower.id });
  arenas.announce('A monkey is lobbing debris at your group!');
  return thrower;
}

export function hunt(arenas: L8BossArenas, e: EntitySnapshot, flank: boolean, direct = false): void {
  const p = arenas.w.entities.get(1)!.transform;
  // The flanker aims behind the courier's facing, rather than merely choosing
  // a point to the side of its own current position.
  let at = { x: p.x - dCos(p.yaw) * 7, z: p.z + dSin(p.yaw) * 7 };
  if (direct) {
    // g-l8-lions: the last lion (its mate dead) stalks straight in to 6 m on its own side of her and leaps; the walk to a
    // rock or to her back read as the lion leaving the fight (PO screenshot: the male a few metres away, not engaging).
    const dx = e.transform.x - p.x,
      dz = e.transform.z - p.z,
      d = dHypot(dx, dz) || 1;
    at = { x: p.x + (dx / d) * Math.min(6, d), z: p.z + (dz / d) * Math.min(6, d) };
  } else if (!flank) {
    const covers = [
      [-64, -30],
      [-55, -36],
      [-66, -40],
    ].map(([x, z]) => {
      const cx = x - p.x,
        cz = z - p.z,
        cd = dHypot(cx, cz) || 1;
      return { x: x + (cx / cd) * 2, z: z + (cz / cd) * 2 };
    });
    at = covers.sort((a, b) => dist(e.transform, a) - dist(e.transform, b))[0];
  }
  delete editBossDetails(e).approachProgress;
  arenaBoss(e)!.hunt = { ...at, until: arenas.w.tick + (direct ? 60 : flank ? 150 : 120), flank };
  if (!flank && !direct) arenas.announce('A low growl behind the rocks. Watch for the pounce.');
}

/** Existing roof is real cover; the fixed climb/drop arc is body-clear and serialized, with no position jump. A `flight`
 * sets its own length and height and eases its ground track (slow take-off and touchdown), so it clears a fence beside
 * its take-off spot instead of being held against it. */
export function traverse(
  arenas: L8BossArenas,
  e: EntitySnapshot,
  to: { x: number; y: number; z: number },
  roof: boolean,
  flight?: { ticks: number; height: number },
): void {
  const boss = arenaBoss(e)!;
  boss.traversal = { start: arenas.w.tick, from: { x: e.transform.x, y: e.transform.y, z: e.transform.z }, to, roof };
  if (flight) boss.traversal.flight = flight;
  e.infected!.perched = true;
  e.combat!.attacking = false;
}

export function traverseStep(arenas: L8BossArenas, e: EntitySnapshot): void {
  const boss = arenaBoss(e)!,
    t = boss.traversal!;
  if (t.flight) {
    flightStep(arenas, e);
    return;
  }
  const f = Math.min(1, (arenas.w.tick - t.start) / 90);
  arenas.w.solids.wrote(e, 'l8.monkey-roof');
  Object.assign(e.transform, {
    x: t.from.x + (t.to.x - t.from.x) * f,
    y: t.from.y + (t.to.y - t.from.y) * f + dSin(Math.PI * f) * 2,
    z: t.from.z + (t.to.z - t.from.z) * f,
  });
  arenas.w.spatial.set(e.id, e.transform.x, e.transform.z);
  if (f === 1) {
    boss.roof = t.roof;
    e.infected!.perched = t.roof;
    delete boss.traversal;
    // The descent lands without collision; the gorilla's landing mark (65, -28) is inside a pillar's footprint, where it stood wedged
    // for minutes. Settle on the nearest clear floor instead (at the arc's ground height: 0.7 for every climb and vault).
    if (!t.roof) {
      const arc = { x: e.transform.x, y: e.transform.y, z: e.transform.z };
      arenas.w.solids.relocate(e, { x: t.to.x, y: t.to.y, z: t.to.z }, 'l8.gorilla-landing', 6);
      settleLanding(arenas, e, 'l8.arena-landing');
      // PO 2026-12-16 (no beaming): a landing that had to move off its mark gets there in a short visible hop from where the
      // arc ended, not in one tick.
      const hop = arenaBoss(e)!.traversal,
        landed = hop ? { ...hop.to } : { x: e.transform.x, y: e.transform.y, z: e.transform.z };
      if (dHypot(landed.x - arc.x, landed.z - arc.z) > 0.5) {
        arenas.w.solids.wrote(e, 'l8.arena-landing');
        Object.assign(e.transform, arc);
        arenas.w.spatial.set(e.id, e.transform.x, e.transform.z);
        traverse(arenas, e, landed, false, { ticks: 20 + Math.round(dHypot(landed.x - arc.x, landed.z - arc.z) * 6), height: 0.8 });
      }
    }
  }
}

/** Ground distance a flight covers at most in one tick (18 m/s, below the flamingo's 21 m/s phase-2 dive). */
const flightStepM = 0.3;
/** A flight held back longer than this past its planned length lands where it is. */
const flightGraceTicks = 120;

/** One tick of a flight: the ground track follows the eased arc but moves at most `flightStepM` from where the body
 * actually is, so a tick the solids held it back (a fence post, a body below 1.2 m of height) is caught up over the next
 * ticks instead of in one jump. Lands on its clear mark; a flight held back past its grace lands where it is. */
function flightStep(arenas: L8BossArenas, e: EntitySnapshot): void {
  const boss = arenaBoss(e)!,
    t = boss.traversal!,
    flight = t.flight!,
    f = Math.min(1, (arenas.w.tick - t.start) / flight.ticks),
    g = f * f * (3 - 2 * f),
    dx = t.from.x + (t.to.x - t.from.x) * g - e.transform.x,
    dz = t.from.z + (t.to.z - t.from.z) * g - e.transform.z,
    d = dHypot(dx, dz),
    k = d > flightStepM ? flightStepM / d : 1;
  arenas.w.solids.wrote(e, 'l8.flight');
  Object.assign(e.transform, {
    x: e.transform.x + dx * k,
    y: t.from.y + (t.to.y - t.from.y) * g + dSin(Math.PI * f) * flight.height,
    z: e.transform.z + dz * k,
  });
  arenas.w.spatial.set(e.id, e.transform.x, e.transform.z);
  const arrived = f === 1 && d <= flightStepM;
  if (!arrived && arenas.w.tick - t.start < flight.ticks + flightGraceTicks) return;
  boss.roof = false;
  e.infected!.perched = false;
  delete boss.traversal;
  arenas.w.solids.relocate(e, { x: e.transform.x, y: t.to.y, z: e.transform.z }, 'l8.flight-landing', arrived ? 0.5 : 6);
}

/** Within this distance of the courier, a landing must also be in her line of reach (body-clear nav sight). */
const landingNearM = 6;
/** How far a bad landing may be moved to the nearest spot on her side. */
const landingSearchM = 4;

/** Orchestrator decision 2026-12-14 (g-l8-globals round 5, L8-06 seed 3: a lion's flank leap ended beside a shoved prop,
 * 2 m from her on a spot with no path to her): every arena leap, lunge or vault that relocates an animal gets the
 * flamingo's clear-landing check. It keeps a landing on clear navigation that, near her, she can reach in a straight
 * body-clear line; otherwise it lands on the nearest such spot (within 4 m), or stays where it is if there is none. */
export function settleLanding(arenas: L8BossArenas, e: EntitySnapshot, writer: string): void {
  const w = arenas.w,
    nav = w.systems.infected?.nav,
    courier = w.entities.get(1);
  if (!nav || !courier || e.health.current <= 0) return;
  const r = actorRadius(e),
    near = dist(e.transform, courier.transform) <= landingNearM;
  if (nav.clear(e.transform.x, e.transform.z, r) && (!near || nav.visible(courier.transform, e.transform, r))) return;
  const to = w.solids.find({ x: e.transform.x, y: e.transform.y, z: e.transform.z }, r, e.id, landingSearchM, true, 0, true);
  if (!to) return;
  // PO 2026-12-16 (no beaming): a correction longer than half a metre is a short visible hop, not a one-tick move.
  const d = dHypot(to.x - e.transform.x, to.z - e.transform.z);
  if (d > 0.5 && arenaBoss(e)) traverse(arenas, e, { x: to.x, y: to.y, z: to.z }, false, { ticks: 20 + Math.round(d * 6), height: 0.8 });
  else w.solids.relocate(e, to, writer, 0);
}

/** A body pinned against cover (a pillar next to its landing mark, a displaced prop) cannot be freed by walk paths: hop it to the nearest clear spot
 * with a free line toward the courier, at most 4.5 m away, so the fight always advances. */
export function unwedge(
  arenas: L8BossArenas,
  e: EntitySnapshot,
  goal: { x: number; z: number },
  writer = 'l8.gorilla-unwedge',
): boolean {
  const w = arenas.w,
    r = actorRadius(e),
    i = e.infected!;
  i.path.length = 0;
  i.goal = -1;
  const gx = goal.x - e.transform.x,
    gz = goal.z - e.transform.z,
    gd = dHypot(gx, gz) || 1;
  let best: { x: number; z: number } | null = null,
    bestScore = -Infinity;
  for (const ring of [1.5, 2.5, 3.5, 4.5])
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8,
        c = { x: e.transform.x + dCos(a) * ring, z: e.transform.z + dSin(a) * ring };
      if (!w.solids.clear({ x: c.x, y: 0.7, z: c.z }, r + 0.15, e.id, false)) continue;
      const dx = goal.x - c.x,
        dz = goal.z - c.z,
        d = dHypot(dx, dz) || 1,
        probe = { ...e, transform: { ...e.transform, x: c.x, z: c.z } } as EntitySnapshot;
      const free = w.solids.sweep(probe, { x: dx / d, z: dz / d }, Math.min(3, d), r, false, false);
      const score = Math.min(free, 3) * 2 + (gd - d) - ring * 0.3;
      if (free >= 1.5 && score > bestScore) {
        best = c;
        bestScore = score;
      }
    }
  if (!best) return false;
  // PO 2026-12-16 ("the gorilla was beaming from one position to the other"): the hop is a short visible arc (at most
  // 0.3 m of ground per tick, flightStep), not a relocation in one tick; it lands on the clear spot chosen here.
  w.solids.wrote(e, writer);
  traverse(arenas, e, { x: best.x, y: 0.7, z: best.z }, false, { ticks: 20 + Math.round(dist(e.transform, best) * 6), height: 0.8 });
  return true;
}

export function scavenge(arenas: L8BossArenas, e: EntitySnapshot): void {
  const object = arenas.w.systems.infected!.props.nearestObject(e, 25, (arenaBoss(e)!.barrage ?? 0) > 0);
  if (object) {
    editBossDetails(e).scavengeId = object.id;
    delete editBossDetails(e).scavengeProgress;
  } else {
    arenaBoss(e)!.barrage = 0;
    delete editBossDetails(e).throwAt;
    if (e.archetype === 'infected.monkey') start(arenas, e, 'monkey.grab', 60, 10, 0.8);
    else editBossDetails(e).approach = 'gorilla.pound';
  }
}

/** PO UAT 2026-12-12 ("monkeys are far too simple"): a monkey she hits springs sideways out of her line of fire (3.5 m
 * across it, 0.5 s, at most every 1.5 s) instead of standing in the stream; it is not hopping while it attacks, grabs or
 * climbs. The side alternates with its slot, so the pack scatters both ways. */
export function monkeyHop(arenas: L8BossArenas, e: EntitySnapshot): void {
  const w = arenas.w,
    boss = arenaBoss(e),
    b = e.infected;
  if (!boss || !b || e.health.current <= 0 || b.specialAttack || b.grabUntil > w.tick || boss.roof || boss.traversal) return;
  const arena = arenas.state.find(a => a.id === 'monkey');
  if (!arena || arena.phase < 1 || arena.phase > 2 || w.tick < (bossDetails(e).hopAt ?? 0)) return;
  const p = w.entities.get(1)!.transform,
    dx = e.transform.x - p.x,
    dz = e.transform.z - p.z,
    d = dHypot(dx, dz) || 1,
    side = (boss.slot + arena.counters) % 2 ? 1 : -1;
  editBossDetails(e).hop = { x: e.transform.x + (-dz / d) * side * 3.5, z: e.transform.z + (dx / d) * side * 3.5, until: w.tick + 30 };
  editBossDetails(e).hopAt = w.tick + 90;
}
