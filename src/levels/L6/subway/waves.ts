/**
 * L6 waves: the hold interval, retiring idle fillers, recycling fallen-behind infected, spawn reservations and sites,
 * breaches, abandoning the hold and starting the walk. Functions of the LevelSixSubway controller.
 */
import { allyState } from '../../../sim/npc/types';
import { leaveSeat } from '../../../sim/npc/MorningRoutines';
import { l6, l6Doors } from '../data';
import type { Point } from '../../../sim/npc/types';
import type { L6State } from '../state';
import { dist, ticks } from '../../../core/maths';
import type { LevelSixSubway } from '../LevelSixSubway';

/** Retry opening arrivals whose doorway was watched when the breach began. */
export function holdWaveInterval(): number {
  return ticks(2.5);
}

/** Announced L6 cohorts outrank distant, idle ambient fillers when the authored cap is full. */
export function retireIdleFillers(controller: LevelSixSubway, capacity: number): void {
  const w = controller.w,
    ai = w.systems.infected!,
    player = w.entities.get(1)!.transform,
    group = controller.s.survivors
      .filter(r => r.status === 'shelter' || r.status === 'following')
      .map(r => w.entities.get(r.id)!)
      .filter(Boolean);
  for (const e of [...ai.active]) {
    if (ai.population.room('reserved', { cap: capacity }) > 0) return;
    const b = e.infected;
    // Keep authored and survivor identities while they can still pressure the column.
    const passed =
      dist(e.transform, { x: controller.s.leaderX, z: 15 }) > 30 && group.every(member => dist(e.transform, member.transform) > 25);
    if (controller.s.survivors.some(r => r.id === e.id) || (controller.s.spawnLog.some(q => q.id === e.id) && !passed)) continue;
    if (
      !b ||
      e.health.current <= 0 ||
      e.corpse ||
      e.infectionRise ||
      b.recoverAt >= 0 ||
      (b.state !== 'idle' && b.state !== 'wander') ||
      ['chase', 'bite'].includes(b.human?.mode ?? '') ||
      e.combat?.attacking ||
      b.specialAttack ||
      dist(e.transform, player) <= 25 ||
      !ai.director.offscreen(e.transform, e.transform.y - 0.7)
    )
      continue;
    ai.release(e);
    controller.s.distantRecycled = (controller.s.distantRecycled ?? 0) + 1;
    if (ai.population.room('reserved', { cap: capacity }) > 0) return;
  }
}

/**
 * A retreat leaves the cohorts it has already walked past behind for good: the column walks at the
 * same speed as a chaser, so a pressure cohort admitted far behind the tail can never rejoin the
 * encounter. On a no-kill run those abandoned chasers stack up - 56-63 live bodies while only 8-15
 * are ever inside the column's camera - and the acceptance probe counts them as concurrent
 * pressure although they never reach the group. This trims only that dead tail, using the same
 * 40 m "route already safely past" rule the hatch reopening already applies: a candidate must be
 * more than 45 m behind the column's own tail, outside the camera envelope, unengaged, and clear
 * of every survivor. The living slot returns to the pool (never a corpse), so the authored pressure
 * keeps flowing instead of stacking into unreachable chasers.
 */
export function recycleFallenBehind(controller: LevelSixSubway, tail: number): void {
  const w = controller.w,
    ai = w.systems.infected!,
    p = w.entities.get(1)!.transform,
    group = controller
      .living()
      .map(r => w.entities.get(r.id)!)
      .filter(Boolean);
  for (const e of [...ai.active]) {
    const b = e.infected;
    const sealed = controller.s.gates.some(g => g.closedAt && !g.brokenAt && e.transform.x < g.x && p.x > g.x);
    const resident = controller.s.survivors.find(r => r.id === e.id);
    if (
      !b ||
      e.health.current <= 0 ||
      e.corpse ||
      (!sealed && e.transform.x >= tail - 45) ||
      (resident && (!sealed || resident.status !== 'turned'))
    )
      continue;
    if (e.combat?.attacking || b.specialAttack || b.human?.mode === 'bite' || e.infectionRise) continue;
    if (dist(e.transform, p) < (sealed ? 12 : 35) || group.some(member => dist(e.transform, member.transform) < (sealed ? 10 : 25)))
      continue;
    if (!ai.director.offscreen(e.transform, e.transform.y - 0.7)) continue;
    const retained = resident ? structuredClone(e) : undefined;
    ai.release(e);
    if (retained) {
      retained.hidden = true;
      w.entities.replace(retained);
    }
    controller.s.distantRecycled = (controller.s.distantRecycled ?? 0) + 1;
  }
}

/** Population slots for one more arrival: announced cohorts keep their reservations; null (refusal counted) when none is free. */
export function spawnReservation(controller: LevelSixSubway, n: number, i: number, doors: number[], wave: number) {
  const ai = controller.w.systems.infected!;
  // Reserve the authored side arrivals even while defending the shelter.
  // Downed infected retain their pool slots while waiting to recover.
  // An announced maintenance cohort owns its own reserved slots. Count the
  // other announced cohorts here, but do not reserve this cohort against
  // itself or it can sit forever at the cap with zero members spawned.
  const currentEntry = wave === 4 || wave === 5 ? (controller.s.entries ?? []).find(entry => entry.door === doors[0]) : undefined;
  const liveEntries = (controller.s.entries ?? []).filter(
    e =>
      e.warnedAt &&
      e.remaining &&
      (!e.closedAt || e.brokenAt) &&
      ((controller.s.phase !== 'retreat' && controller.s.phase !== 'exit') ||
        (l6Doors[e.door].x >= controller.s.leaderX - 20 && l6Doors[e.door].x <= controller.s.leaderX + 40)),
  );
  const otherEntries = liveEntries.filter(entry => entry !== currentEntry);
  // Reserve only announced hatches. Unannounced doors have no imminent
  // admission deadline, and passed hatches must not starve moving tunnel pressure.
  // Preserve other live announcements.
  const pressureReserve = wave === 2 || wave === 3 || wave === 4 || wave === 5 ? 0 : l6.pressure.group;
  const reserved =
    (wave <= 3 ? liveEntries : otherEntries).reduce((total, e) => total + e.remaining, 0) +
    (wave !== 2 ? (controller.s.arrivals?.remaining ?? (controller.s.phase === 'first' ? l6.breach.secondCount : 0)) : 0) +
    pressureReserve;
  const share = { cap: ai.population.cap - reserved };
  if (ai.population.room('reserved', share) <= 0) retireIdleFillers(controller, share.cap);
  if (ai.population.room('reserved', share) <= 0) {
    const refused = n - i;
    if (ai.population.room('reserved') > 0) controller.s.spawnRefusals.reserved = (controller.s.spawnRefusals.reserved ?? 0) + refused;
    else controller.s.spawnRefusals.cap += refused;
    return null;
  }
  return { currentEntry, liveEntries };
}

/** The first off-screen snapped mouth among the candidate doors (shelter breaches enter in view after 1.5 s of refusals). */
export function spawnSite(controller: LevelSixSubway, wave: number, i: number, requested: number, candidates: number[]) {
  const w = controller.w,
    ai = w.systems.infected!;
  const mouth = (index: number, breachOffset = 20) => {
    const original = l6Doors[index];
    // Breach two enters through the watched shelter doors and approaches
    // the corridor without appearing among the shelter residents.
    const base = wave === 2 && index < 2 ? { ...original, z: -14 } : original;
    const rank = wave === 4 ? controller.s.spawnLog.filter(entry => entry.wave === 4 && entry.door === requested).length % 2 : 0;
    const inward = wave === 4 ? 1.4 + rank * 1.4 : wave === 3 ? 4.4 : 1.4;
    return {
      x: base.x + (wave === 4 ? [-3, 3][rank] : (i % 2) * 0.8),
      z: base.z + (wave === 1 || wave === 2 ? breachOffset : index > 1 && base.z < l6.tunnel.z ? inward : -inward),
    };
  };
  let door: number | undefined,
    at: Point | undefined,
    snapped = false,
    watched: { door: number; at: Point } | undefined;
  for (const index of candidates) {
    // The first breach emerges on the corridor side of its service doors.
    // The former 20 m offset placed it among the shelter crowd, turning
    // residents before the retreat objective could begin. Both shelter
    // breaches emerge on the corridor side of their service doors.
    const offsets = wave === 1 ? [14, 20] : wave === 2 ? [14, 20] : [20];
    for (const offset of offsets) {
      let candidate: Point;
      try {
        candidate = controller.snap(mouth(index, offset), wave === 4 ? w.entities.get(1)!.transform : undefined);
        snapped = true;
      } catch {
        continue;
      }
      if (ai.director.offscreen(candidate, 0.6)) {
        door = index;
        at = candidate;
        break;
      }
      if ((wave === 1 || wave === 2) && !watched) watched = { door: index, at: candidate };
    }
    if (door !== undefined) break;
  }
  // PO-style real input (v3-l6l7 D1): a courier who stands and watches the
  // shelter doors saw no breach at all, because every mouth was on screen.
  // The shelter breaches come through those doors, so after 1.5 s of
  // refusals they enter in view instead of never.
  if ((door === undefined || !at) && watched && w.tick >= (wave === 1 ? controller.s.breach1At : controller.s.breach2At) + 90) {
    door = watched.door;
    at = watched.at;
  }
  return { door, at, snapped };
}

export function breach(controller: LevelSixSubway, second: boolean): void {
  const s = controller.s,
    w = controller.w;
  if (second) {
    s.phase = 'fails';
    const lostPower = s.mainPower;
    s.mainPower = false;
    s.emergency = true;
    controller.power();
    if (lostPower) w.events.emit({ type: 'power.off', tick: w.tick, group: 'metro-main' });
    s.arrivals = { remaining: l6.breach.secondCount, door: 0, nextAt: w.tick };
  } else {
    s.phase = 'first';
    controller.spawn(l6.breach.firstCount, [0, 1], 1);
    s.nextWave = controller.w.tick + holdWaveInterval();
    controller.mission.setState('breached', true);
  }
  w.events.emit({ type: second ? 'l6.breach2' : 'l6.breach1', tick: w.tick });
}

export function abandon(controller: LevelSixSubway): void {
  if (controller.s.abandonAt) return;
  const s = controller.s;
  s.abandonAt = controller.w.tick;
  s.phase = 'retreat';
  const residents = s.survivors.map(r => controller.w.entities.get(r.id)!);
  const existing = residents.slice(1).filter(e => !!e.civilian?.ally?.gun).length;
  const hasShotgun = residents.slice(1).some(e => e.civilian?.ally?.weapon === 'shotgun' && !!e.civilian.ally.gun);
  let needed = Math.max(hasShotgun ? 0 : 1, Math.ceil(residents.length / 2) - 1 - existing),
    shotgun = !hasShotgun;
  for (const e of residents.slice(1).sort((a, b) => ((a.civilian?.survivor?.slot ?? 0) % 3) - ((b.civilian?.survivor?.slot ?? 0) % 3)))
    if (needed > 0 && e.civilian && !e.civilian.ally?.gun && e.health.current > 0) {
      const a = allyState('civilian', null, false);
      a.gun = shotgun
        ? { damage: 30, shotS: 2, rangeM: 3, nearM: 2, hitNear: 0.65, hitFar: 0.3 }
        : { damage: 10, shotS: 1.5, rangeM: 3, nearM: 2, hitNear: 0.4, hitFar: 0.2 };
      a.weapon = shotgun ? 'shotgun' : 'pistol';
      e.civilian!.ally = a;
      shotgun = false;
      needed--;
    }
  for (const r of controller.living()) startWalking(controller, r);
  controller.mission.setState('abandoned', true);
  controller.w.events.emit({ type: 'l6.abandon', tick: controller.w.tick });
  controller.say(s.survivors[0]?.id ?? 0, 'Into the tunnel! Everybody, move!');
  // A breach defender can be trapped between the two flanks on every retry.
  // Re-enter from the same side, 4 m in front of the service door and 1.5 m
  // inboard, clear of the west kiosk and east stairs. Leave the centre alone.
  const { x, z } = controller.w.entities.get(1)!.transform;
  const door = l6Doors[x < 0 ? 0 : 1];
  const aisle = { x: door.x - Math.sign(door.x) * 1.5, z: door.z + 4 };
  const retry = z < aisle.z && Math.abs(x) > Math.abs(aisle.x) ? aisle : undefined;
  controller.mission.requestCheckpoint('abandon', retry);
}

export function startWalking(controller: LevelSixSubway, r: L6State['survivors'][number]): void {
  const e = controller.w.entities.get(r.id);
  if (!e?.civilian) return;
  r.status = 'following';
  e.hidden = false;
  e.civilian.survivor!.mode = 'follow';
  leaveSeat(e);
  e.civilian.story = null;
  delete e.civilian.floorY;
  if (e.civilian.ally) {
    e.civilian.ally.post = null;
    e.civilian.ally.hold = false;
    e.civilian.ally.run = { x: 276, z: 15 };
  }
}
