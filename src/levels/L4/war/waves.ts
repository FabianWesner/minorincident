/**
 * L4 waves: street reserve and slot reservations, spearhead retirement, the alarm street, emergence rooms, Alphas,
 * the authored waves, group and edge flushes and the perimeter pressure. Functions of the LevelFourWar controller.
 */
import { phaseOf } from '../../../core/agent';
import { keyedId } from '../../../sim/world/AgentKeys';
import { Rng } from '../../../core/Rng';
import { l4, l4InfectedArchetypes, l4CollapseGroups, l4Edges, l4Emergence, l4OffscreenMouths, l4BreachApproaches } from '../data';
import { l4AlphaEmergence } from '../layout';
import { infectedDef } from '../../../data/infected';
import type { Point } from '../../../sim/npc/types';
import { dist, ticks } from '../../../core/maths';
import { dAtan2 } from '../../../core/deterministicMath';
import type { LevelFourWar } from '../LevelFourWar';
import { insideRing, inGap, outsidePerimeter } from './line';

/** The longer collapse shares the existing cap with the camp. Its street
 * slots survive real bites and remain reserved until each authored group arrives. */
export function streetReserve(war: LevelFourWar): number {
  if (war.s.phase === 'collapse') {
    let slots = 0;
    for (const q of war.s.pendingDoor) if (q.reserved && q.id === 0) slots++;
    return slots;
  }
  if (war.s.phase === 'cellar' || war.s.phase === 'done') return 0;
  return l4CollapseGroups.reduce((sum, group) => sum + (group[3] ?? 0), 0);
}

export function reserveSlots(war: LevelFourWar): void {
  const ai = war.infected,
    s = war.s;
  const pockets = s.phase === 'collapse' ? s.pockets.reduce((sum, i) => sum + 6 - (s.pocketSpawned?.[i] ?? 0), 0) : 0;
  // A living-only cap (PO 2026-11-30) needs living pressure now. Keep the later
  // street quotas pending, reserving their capacity once the collapse actually starts.
  const streets = ai.population.downedExcluded && s.phase !== 'collapse' ? 0 : streetReserve(war);
  // Hold the next two collapse cohorts during the last defensive line too;
  // otherwise ordinary arrivals fill every character slot before Fall back.
  const collapse =
    s.phase === 'collapse' || (s.phase === 'war' && war.director.current() === 2) ? 2 * l4.war.collapseWaveSize * l4.war.edgesPerWave : 0;
  const wanted = l4.alphas.count - s.alphaIds.length + streets + pockets + spearheadNeed(war) + collapse;
  // A bitten human already owns a future slot; scripted emergence must count
  // it just as the ordinary spawn director does (otherwise streets deadlock).
  const turning = ai.population.syncTurning();
  // Pending authored cohorts keep their quotas; only free living capacity can
  // be reserved. A recovering body never creates extra capacity.
  ai.population.reserve(
    'L4.cohorts',
    ai.population.downedExcluded ? Math.min(wanted, Math.max(0, ai.population.cap - ai.population.living - turning)) : wanted,
  );
}

/** Slots owed to the first three bodies of each open breach.
 * Like L6's announced cohorts, this spearhead outranks other emergence for the next free slots (the cap is unchanged). */
export function spearheadNeed(war: LevelFourWar): number {
  const s = war.s;
  if (!s.perimeterPending || !(s.phase === 'war' || s.phase === 'collapse')) return 0;
  let need = 0;
  for (const side of ['west', 'north', 'south'] as const) {
    const b = s.breaches?.[side];
    if (b?.openAt) need += Math.max(0, 3 - (b?.arrivals ?? 0));
  }
  return need;
}

/** A breach still without its spearhead two seconds after opening at a full cap retires distant,
 * off-screen, non-engaged ordinary infected (never Alphas or authored collapse set pieces) for it, as L6 does. */
export function retireIdleForSpearhead(war: LevelFourWar, fresh: readonly ('west' | 'north' | 'south')[]): void {
  const { world } = war.mission,
    s = war.s,
    ai = war.infected,
    player = world.entities.get(1)!.transform;
  if (!fresh.some(side => world.tick - s.breaches![side]!.openAt >= ticks(2))) return;
  const capacity = ai.population.cap - spearheadNeed(war);
  if (ai.population.living + ai.population.pendingTurns <= capacity) return;
  // `emergedIds` is the ordinary dynamic horde as well as breach arrivals;
  // protecting the whole list left no reclaimable population at the cap.
  // Only authored set pieces and collapse encounters are exempt.
  const authored = new Set<number>([...s.alphaIds, ...s.collapseIds, ...s.emergedIds]);
  for (const e of [...ai.active]) {
    if (ai.population.living + ai.population.pendingTurns <= capacity) break;
    const b = e.infected;
    if (
      !b ||
      authored.has(e.id) ||
      e.health.current <= 0 ||
      e.corpse ||
      e.hidden ||
      e.emerging ||
      e.infectionRise ||
      b.recoverAt >= 0 ||
      b.scripted ||
      b.breachApproach ||
      (b.state !== 'idle' && b.state !== 'wander') ||
      ['chase', 'bite'].includes(b.human?.mode ?? '') ||
      e.combat?.attacking ||
      b.specialAttack ||
      e.archetype === 'infected.alpha' ||
      dist(e.transform, player) <= 25 ||
      !ai.director.offscreen(e.transform, e.transform.y - 0.7)
    )
      continue;
    ai.release(e);
  }
  reserveSlots(war);
}

/** Collapse waves share the hard tier cap with distant war fillers. Yield only
 * offscreen, unengaged ordinary infected for the newly announced cohort. */
export function retireIdleForCollapse(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    ai = war.infected,
    player = world.entities.get(1)!.transform;
  if (s.collapseRetireWave === s.collapseWaves || !s.collapsePend?.some(n => n > 0)) return;
  s.collapseRetireWave = s.collapseWaves;
  const needed = Math.min(
    3,
    s.collapsePend.reduce((sum, n) => sum + n, 0),
  );
  const capacity = ai.population.cap - ai.population.pendingTurns - needed;
  if (ai.population.living <= capacity) return;
  const protectedIds = new Set(s.alphaIds);
  for (const e of [...ai.active]) {
    if (ai.population.living <= capacity) break;
    const b = e.infected;
    if (
      !b ||
      protectedIds.has(e.id) ||
      e.health.current <= 0 ||
      e.corpse ||
      e.hidden ||
      e.emerging ||
      e.infectionRise ||
      b.recoverAt >= 0 ||
      b.scripted ||
      b.breachApproach ||
      (b.state !== 'idle' && b.state !== 'wander') ||
      ['chase', 'bite'].includes(b.human?.mode ?? '') ||
      e.combat?.attacking ||
      b.specialAttack ||
      e.archetype === 'infected.alpha' ||
      dist(e.transform, player) <= 32 ||
      !ai.director.offscreen(e.transform, e.transform.y - 0.7)
    )
      continue;
    ai.release(e);
  }
  reserveSlots(war);
}

/** Room under the characters cap; `keep` slots stay free (the Alphas still to come, l4-po-round). */
export function spawnRoom(war: LevelFourWar, keep = 0, slots = 1): boolean {
  const limit = l4.war.caps.characters - keep - slots + 1;
  if (!(limit > 0)) return false;
  let count = 0;
  for (const e of war.world.entities.iterate()) {
    const character = !e.hidden && (e.infected || e.civilian);
    if (e.health.current > 0 && !e.corpse && character && ++count >= limit) return false;
  }
  return true;
}

/** One infected out of view at `at`; `push` (the collapse director's pressure) may use the whole cap, waves only the stage's share. */
export function spawnHeadroom(): number {
  return l4.war.headroom;
}

export function spawnAlarmStreet(war: LevelFourWar): number[] {
  const { world } = war.mission,
    s = war.s,
    ids: number[] = [];
  const ai = war.infected,
    player = world.entities.get(1)!.transform;
  const mouths = [
    ...l4Emergence.map((entry, index) => ({ index, at: war.snap({ x: entry.at[0], z: entry.at[1] }, 0.45) })),
    ...l4BreachApproaches.map(({ at }, index) => ({ index: l4Emergence.length + index, at: war.snap({ x: at[0], z: at[1] }, 0.45) })),
  ]
    .filter(
      ({ at }) =>
        outsidePerimeter(at) &&
        (ai.director.offscreen(at) || ai.director.occluded(at)) &&
        dist(at, player) >= l4.war.perimeterPressure.minM &&
        !inGap(war, at),
    )
    .sort((a, b) => dist(a.at, player) - dist(b.at, player));
  while (s.alarmPending > 0 && mouths.length) {
    // The alarm uses the same small exterior groups as the later streets.
    // The authored alarm bodies leave in threes, never one bulk spawn.
    const mouth = mouths[Math.floor(s.alarmCursor / 3) % mouths.length];
    const lane = s.alarmCursor % 3,
      row = Math.floor(s.alarmCursor / (mouths.length * 3));
    const at = war.snap({ x: mouth.at.x + (lane - 1) * 0.9, z: mouth.at.z + row * 0.8 }, 0.45);
    // On the announced war-0 cohort, the first three bodies are
    // runners so a courier who keeps moving still gets an early attacker.
    // The cohort count, spawn mouths and cap remain unchanged.
    const spearhead = s.alarmCursor < 3;
    const id = war.emerge(at, true, 0, false, spearhead ? l4.war.spearhead.archetypes : l4InfectedArchetypes);
    if (!id) {
      s.alarmCursor++;
      if (s.alarmCursor >= mouths.length * 6) break;
      continue;
    }
    ids.push(id);
    s.emergedIds.push(id);
    s.origin[id] = mouth.index;
    ai.press(id, 1, world.tick + ticks(30), 40);
    // PO 2026-11-30 (smaller living cap): the three alarm runners get the breach spearhead's grace (allies engage them only at contact
    // until their first windup), so the thinner opening still reaches a courier who stands in the camp (L4-07 <= 10 s, G-22).
    if (spearhead) {
      const b = world.entities.get(id)!.infected!;
      b.spearheadUntil = world.tick + ticks(l4.war.spearhead.untilS);
      if (b.human) b.human.search.completeApproach = true;
    }
    s.alarmPending--;
    s.alarmCursor++;
  }
  return ids;
}

export function emergenceRoom(
  war: LevelFourWar,
  push = false,
  headroom: number = spawnHeadroom(),
  reservedSlot = false,
  authored = false,
): number {
  const ai = war.infected;
  // An authored street encounter draws on the live cap itself: the quotas other cohorts reserve wait behind it.
  if (authored) return Math.max(0, ai.population.room('reserved'));
  const reserved = Math.max(0, ai.population.reserved - (reservedSlot ? 1 : 0));
  const keep = reservedSlot ? 0 : Math.max(0, headroom - streetReserve(war));
  const retreatReserve = push ? 0 : (war.s.director.cutOffPending ?? 0);
  return Math.max(
    0,
    Math.floor(ai.population.cap * (push ? 1 : war.director.aliveShare())) -
      reserved -
      keep -
      ai.population.pendingTurns -
      retreatReserve -
      ai.population.living,
  );
}

/**
 * The Alphas, staggered from their street mouths and doors (`l4AlphaEmergence`, the low tier skips the `high` ones), out of view;
 * cap space stays reserved for the ones still to come. Each takes `allyResist` damage from the army (the courier's is unchanged).
 */
export function alphas(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    ai = war.infected,
    count = l4.alphas.count;
  for (const entry of l4AlphaEmergence) {
    if (s.alphaAnchors.includes(entry.anchor)) continue;
    if (s.alphaIds.length >= count) return;
    if (world.tick < s.turnAt + ticks(entry.afterTurnS)) return;
    // Its slot stays reserved; recoverable bodies retain their own slots until they rise.
    if (ai.population.living >= ai.population.cap || !ai.pool.length || !spawnRoom(war)) return;
    const anchor = war.anchor(entry.anchor),
      radius = infectedDef('infected.alpha').radius;
    // Its own street mouth, or (that one in view) the nearest street emergence point out of view and 24 m from the courier.
    const courier = world.entities.get(1)!.transform,
      ok = (p: Point) => ai.director.offscreen(p) && dist(p, courier) >= 24;
    const spot = ok(anchor)
      ? anchor
      : l4Emergence
          .filter(q => !q.door)
          .map(q => ({ x: q.at[0], z: q.at[1] }))
          .filter(ok)
          .sort((a, b) => dist(a, anchor) - dist(b, anchor))[0];
    if (!spot) continue;
    const at = war.snap(spot, radius);
    if (!ai.nav.clear(at.x, at.z, radius)) continue;
    const id = ai.spawn('infected.alpha', at, {
      state: 'idle',
      alphaType: entry.job === 'armor' ? 'armoured' : entry.job === 'line' ? 'thrower' : 'brute',
      yaw: -dAtan2(l4.map.centre.z - at.z, l4.map.centre.x - at.x),
    });
    const e = world.entities.get(id)!;
    if (!outsidePerimeter(e.transform) || !ok(e.transform)) {
      ai.release(e);
      continue;
    }
    if (e.combat) e.combat.allyResist = l4.alphas.allyResist;
    s.alphaIds.push(id);
    s.alphaAnchors.push(entry.anchor);
    reserveSlots(war);
  }
}

/** Waves from the street edges: pending counts per edge, released out of view (never in the camera, never close to the courier). */
export function waves(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    tick = world.tick;
  const collapse = s.phase === 'collapse',
    every = collapse ? l4.war.collapseWaveEveryS : l4.war.waveEveryS;
  if (tick >= (collapse ? s.collapseWaveAt : s.waveAt)) {
    const w = collapse ? s.collapseWaves : s.wave,
      scale = collapse ? 1 : l4.war.waveScale,
      base = collapse ? l4.war.collapseWaveSize : l4.war.waveSize[Math.min(w, l4.war.waveSize.length - 1)];
    const n = Math.max(1, Math.ceil(base * scale)),
      ring = collapse ? l4Edges.length : l4Edges.length - 1,
      edges: number[] = [];
    if (collapse)
      for (let k = 0; k < l4.war.edgesPerWave; k++) {
        const i = (w + k) % ring;
        edges.push(i);
        s.pend[i] = (s.pend[i] ?? 0) + n;
        s.collapsePend ??= s.pend.map(() => 0);
        s.collapsePend[i] += n;
      }
    // PO 10-13 ("from all directios, not in bulk"): a war wave adds to every street edge (the same total), released in small groups.
    else {
      const each = Math.ceil((n * l4.war.edgesPerWave) / ring);
      for (let i = 0; i < ring; i++) {
        edges.push(i);
        s.pend[i] = (s.pend[i] ?? 0) + each;
      }
    }
    world.events.emit({
      type: 'l4.wave',
      tick,
      wave: w,
      count: collapse ? n * edges.length : Math.ceil((n * l4.war.edgesPerWave) / ring) * ring,
      edges,
    });
    if (collapse) {
      s.collapseWaves++;
      s.collapseWaveAt = tick + ticks(every);
    } else {
      s.wave++;
      s.waveAt = tick + ticks(every);
    }
  }
  // The opening alarm remainder and every later arrival come from street or
  // breach sources; tent interiors are never an infected source.
  if (tick % 10 === 0) {
    if (s.phase === 'war') {
      spawnAlarmStreet(war);
      emergePerimeterPressure(war);
      flushGroups(war);
    } else {
      // The broken line keeps flooding through its open breaches while the
      // army retreats. A phase change must not switch that supply off.
      if (s.phase === 'collapse' && war.liveSoldiers().length) emergePerimeterPressure(war);
      flushEdges(war);
    }
  }
}

/**
 * The war (PO 10-13): each street edge releases one small group (2-5, seeded) at a time from one of its emergence points in turn (street
 * mouths, side streets, doors; out of view, away from the courier), then waits 1.2-2.6 s (seeded): spread and staggered, never a stream
 * from one mouth. The groups head into the plaza and pick their own fights there.
 */
export function flushGroups(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    ai = war.infected,
    p = world.entities.get(1)!.transform,
    centre = l4.map.centre,
    tick = world.tick,
    w = l4.war;
  const groupReserve = s.perimeterPending && Object.values(s.breaches ?? {}).some(b => b?.openAt) ? Math.min(s.perimeterPending, 10) : 0;
  for (let i = 0; i < l4Edges.length - 1; i++) {
    if (s.pend[i] <= 0 || tick < s.edgeNext[i]) continue;
    const points = l4Emergence.map((e, k) => ({ e, k })).filter(x => x.e.edge === i);
    const intended = points[s.edgeCursor[i] % points.length].e.at;
    const eligible = points
      .map(({ e, k }) => ({ e, k, at: war.snap({ x: e.at[0], z: e.at[1] }, 0.45) }))
      .filter(
        x =>
          outsidePerimeter(x.at) &&
          (ai.director.offscreen(x.at) || (x.e.door && ai.director.occluded(x.at))) &&
          // Keep the authored off-screen mouths and group cadence, while
          // selecting their nearest legal approach so opening cohorts reach
          // the courier inside the 20-second contact window.
          dist(x.at, p) >= Math.max(w.perimeterPressure.minM, 12) &&
          !inGap(war, x.at),
      )
      .sort((a, b) =>
        s.wave === 0
          ? dist(a.at, p) - dist(b.at, p) ||
            dist(a.at, { x: intended[0], z: intended[1] }) - dist(b.at, { x: intended[0], z: intended[1] }) ||
            a.k - b.k
          : dist(a.at, { x: intended[0], z: intended[1] }) - dist(b.at, { x: intended[0], z: intended[1] }) || a.k - b.k,
      );
    for (const { k, at } of eligible) {
      const rng = new Rng(world.seed, `l4-group:${i}:${s.edgeCursor[i]}:${s.wave}`);
      const headroom = Math.max(spawnHeadroom(), streetReserve(war) + groupReserve);
      let size = Math.min(
        s.pend[i],
        w.group[0] + Math.floor(rng.next() * (w.group[1] - w.group[0] + 1)),
        emergenceRoom(war, false, headroom),
        ai.pool.length,
      );
      const minimum = Math.min(s.pend[i], w.group[0]);
      while (size >= minimum && !spawnRoom(war, ai.population.reserved, size)) size--;
      // A cap vacancy cannot split a fresh cohort, but the final member of an
      // authored wave must finish its approach rather than wait forever for another wave.
      if (size < minimum) continue;
      const defenders = war.liveSoldiers(),
        soldiers = defenders.filter(x => insideRing(x.transform));
      const soldier = soldiers.slice().sort((a, b) => dist(a.transform, at) - dist(b.transform, at))[0];
      const courierGroup = (s.edgeCursor[i] + s.wave + i) % 2 === 0;
      const target = s.wave === 0 || courierGroup ? world.entities.get(1)! : (soldier ?? world.entities.get(1)!);
      const to = target
        ? { x: target.transform.x, z: target.transform.z }
        : { x: centre.x + (at.x - centre.x) * 0.25, z: centre.z + (at.z - centre.z) * 0.25 };
      let admitted = 0;
      for (let g = 0; g < size; g++) {
        const id = war.emerge({ x: at.x + ((g % 3) - 1) * 0.9, z: at.z + Math.floor(g / 3) * 0.9 }, false, headroom);
        if (!id) break;
        admitted++;
        s.pend[i]--;
        s.emergedIds.push(id);
        s.origin[id] = k;
        // A wide group must enter the hold area before spreading onto its defenders. Offsetting an edge post
        // outside the wire left a few members circling the parked convoy instead of joining the assault.
        const perimeter = l4.perimeter;
        const goal = {
          x: Math.max(perimeter.x0 + 2, Math.min(perimeter.x1 - 2, to.x + (g - size / 2) * 1.5)),
          z: Math.max(perimeter.z0 + 2, Math.min(perimeter.z1 - 2, to.z + (phaseOf(keyedId(world.entities, id), 5) - 2) * 1.5)),
        };
        const until = tick + ticks(Math.max(w.emergeLeashM, dist(at, goal) / 1.6 + 20));
        if (target) ai.press(id, target.id, until, target.id === 1 ? 100 : 15);
        else ai.rush(id, goal, until, true);
        const body = world.entities.get(id)!,
          state = body.infected!;
        if (s.wave === 0 && target?.id === 1) {
          state.breachApproach = 'inside';
          state.scripted = war.snap(target.transform, 0.45);
        }
        // An authored wave must finish its street approach; the ordinary
        // ten-second investigation cutoff stranded the new distant sources.
        const brain = world.entities.get(id)?.infected?.human;
        if (brain) brain.search.completeApproach = true;
        // PO 2026-11-30 (smaller living cap): the first three courier-bound bodies of the opening wave get the spearhead grace
        // (allies engage them only at contact until their first windup), so the thinner opening still reaches her (G-22 <= 20 s).
        if (s.wave === 1 && target?.id === 1 && (s.war0Spear ?? 0) < 3) {
          s.war0Spear = (s.war0Spear ?? 0) + 1;
          state.spearheadUntil = tick + ticks(l4.war.spearhead.untilS);
        }
      }
      // If this mouth became blocked after eligibility was measured, keep
      // the remainder queued and try the next authored mouth this tick.
      if (!admitted) continue;
      s.edgeCursor[i] = (s.edgeCursor[i] + 1) % points.length;
      s.edgeNext[i] = tick + ticks(w.groupEveryS[0] + rng.next() * (w.groupEveryS[1] - w.groupEveryS[0]));
      break;
    }
  }
}

/** Pressure sources: open breach approaches during the hold, then street mouths near the remaining fights; offscreen and ordered. */
export function perimeterSources(war: LevelFourWar, fresh: readonly ('west' | 'north' | 'south')[], p: Point) {
  const s = war.s,
    ai = war.infected,
    w = l4.war.perimeterPressure;
  // During the hold, use only open breach approaches outside the wire.
  const retreat = s.phase === 'collapse',
    defenders = retreat ? war.liveSoldiers() : [];
  const battleDistance = (at: Point) => defenders.reduce((d, e) => Math.min(d, dist(at, e.transform)), Infinity);
  // Once the army leaves the camp, its reinforcements arrive at authored
  // street mouths near the remaining fights. Feeding only the old breaches
  // left distant retreat posts unopposed while runners crossed an empty plaza.
  const camp = l4BreachApproaches
    .map(({ side, at: [x, z] }, k) => ({ k, side, at: war.snap({ x, z }, 0.45), minM: w.minM }))
    .filter(({ side }) => war.breachOpen(side));
  const streets = retreat
    ? l4Emergence
        .map(({ at: [x, z], door }, k) => ({
          k: l4BreachApproaches.length + k,
          side: null,
          at: war.snap({ x, z }, 0.45),
          minM: door ? 12 : 24,
        }))
        .filter(({ at }) => outsidePerimeter(at))
    : [];
  const sources = [...camp, ...streets]
    .filter(({ side }) => !fresh.length || (side !== null && fresh.includes(side)))
    .filter(({ at, minM }) => dist(at, p) >= minM && (ai.director.offscreen(at) || ai.director.occluded(at)))
    .filter(({ at }) => !retreat || battleDistance(at) >= 6)
    .sort((a, b) => (retreat ? battleDistance(a.at) - battleDistance(b.at) : dist(a.at, p) - dist(b.at, p)));
  return sources;
}

/** Replenish pressure from exterior approaches to the open physical breaches. */
export function emergePerimeterPressure(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    ai = war.infected,
    p = world.entities.get(1)!.transform,
    tick = world.tick,
    w = l4.war.perimeterPressure;
  // A new breach gets its first small cohort even when an older gap has
  // saturated the courier's corpse field. It uses the existing pending quota.
  const fresh = (['west', 'north', 'south'] as const).filter(side => s.breaches?.[side]?.openAt && (s.breaches[side]!.arrivals ?? 0) < 3);
  if (fresh.length && s.perimeterPending) retireIdleForSpearhead(war, fresh);
  if (!s.perimeterAt) s.perimeterAt = s.warAt + ticks(w.everyS);
  if (!s.perimeterPending) {
    if (tick < s.perimeterAt) return;
    const rng = new Rng(world.seed, `l4-perimeter:${s.perimeterCursor}`);
    s.perimeterPending = w.group[0] + Math.floor(rng.next() * (w.group[1] - w.group[0] + 1));
  }
  const retreat = s.phase === 'collapse',
    sources = perimeterSources(war, fresh, p);
  if (!sources.length) return;
  const room =
    Math.floor(ai.population.cap * war.director.aliveShare()) -
    ai.population.reserved -
    Math.max(0, spawnHeadroom() - streetReserve(war)) -
    ai.population.pendingTurns -
    ai.population.living;
  // A fresh breach releases its existing three-person opening as soon as
  // those slots are free. Waiting for ten simultaneous vacancies could
  // leave an announced breach empty for over eighteen seconds. The rest of
  // the pending group stays queued, with the same demand and population cap.
  // The first three arrivals at a fresh breach consume their own reserved
  // slots and bypass the general headroom. Applying this batch-level room
  // guard to them too waited for extra vacancies on top of those reserves,
  // delaying the promised spearhead until well after the breach opened.
  if (!fresh.length && room < Math.min(s.perimeterPending, 10)) return;
  // Spread each group across several exterior approach points.
  let admitted = 0;
  const pending = s.perimeterPending;
  const maxExits = Math.min(4, sources.length),
    selected: typeof sources = [];
  if (retreat) {
    for (const source of sources)
      if (selected.length < maxExits && selected.every(other => dist(source.at, other.at) >= 8)) selected.push(source);
  } else {
    for (let quadrant = 0; quadrant < 4 && selected.length < maxExits; quadrant++) {
      const candidate = sources.find(
        ({ k, at }) =>
          Math.floor((dAtan2(at.z - p.z, at.x - p.x) + Math.PI) / (Math.PI / 2)) % 4 === quadrant && !selected.some(x => x.k === k),
      );
      if (candidate) selected.push(candidate);
    }
    for (const candidate of sources) if (selected.length < maxExits && !selected.some(x => x.k === candidate.k)) selected.push(candidate);
  }
  const exits = selected.length;
  const released = new Map<number, number>();
  for (let g = 0; g < pending; g++) {
    const source = selected[(s.perimeterCursor + g) % exits],
      lane = Math.floor(g / exits);
    // A cohort can span several mouths, but each street mouth
    // still releases the authored small group rather than one large burst.
    if ((released.get(source.k) ?? 0) >= l4.war.group[1]) continue;
    // The first three bodies through a new breach are fast runners
    // that press the courier (`l4.war.spearhead`).
    const breach = source.side ? s.breaches?.[source.side] : undefined;
    const priorBreach = Object.values(s.breaches ?? {}).some(
      other => other && other !== breach && other.openAt && other.openAt < (breach?.openAt ?? Infinity),
    );
    // The first west opening gets one runner into the moving courier's lane;
    // keep the other two arrivals and all later breach cohorts on the usual roster.
    const spearhead = !!breach && ((source.side === 'west' && (breach.arrivals ?? 0) === 0) || ((breach.arrivals ?? 0) < 3 && priorBreach));
    // The first three bodies of an open breach use the slots reserveSlots() holds for them.
    const owed = !!breach && (breach.arrivals ?? 0) < 3;
    const id = war.emerge(
      { x: source.at.x + ((lane % 3) - 1) * 0.55, z: source.at.z + Math.floor(lane / 3) * 0.55 },
      spearhead,
      spawnHeadroom(),
      owed,
      spearhead ? l4.war.spearhead.archetypes : l4InfectedArchetypes,
    );
    if (!id) continue;
    released.set(source.k, (released.get(source.k) ?? 0) + 1);
    admitted++;
    s.perimeterPending--;
    s.emergedIds.push(id);
    s.origin[id] = l4Emergence.length + source.k;
    if (breach) {
      breach.arrivals = (breach.arrivals ?? 0) + 1;
      if (owed) reserveSlots(war);
    }
    // Breach cohorts press the courier; the street waves and Alphas engage
    // the army. A recycled entity ID must not decide a cohort's assignment.
    const target = world.entities.get(1)!;
    ai.press(id, target.id, tick + ticks(45), 30);
    const body = world.entities.get(id)!,
      state = body.infected!;
    // LOW walks its breach cohort in through the site's walkable mouth (a clear
    // straight crossing), not a per-body route across the wall that the full
    // horde can starve on the shared budget; the authored courier press is unchanged.
    const mouth = breach ? breach.mouth : undefined;
    state.breachApproach = mouth ? 'outside' : 'inside';
    state.scripted = mouth ? { x: mouth.outer.x, z: mouth.outer.z } : war.snap(target.transform, 0.45);
    if (spearhead) state.spearheadUntil = tick + ticks(l4.war.spearhead.untilS);
    const brain = world.entities.get(id)?.infected?.human;
    if (brain) {
      brain.search.completeApproach = true;
      brain.goalX = target.transform.x;
      brain.goalZ = target.transform.z;
      brain.search.originX = target.transform.x;
      brain.search.originZ = target.transform.z;
    }
  }
  if (!admitted) return;
  s.perimeterCursor = (s.perimeterCursor + admitted) % exits;
  if (!s.perimeterPending) s.perimeterAt = tick + ticks(w.everyS);
  // No eligible hidden exit or no capacity this tick: retain the authored
  // demand and retry rather than silently consuming this perimeter wave.
}

export function flushEdges(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    ai = war.infected,
    p = world.entities.get(1)!.transform,
    centre = l4.map.centre;
  const priority = s.phase === 'collapse' && s.collapsePend?.some(n => n > 0);
  // Let a coherent breach cohort accumulate its existing slots. Consuming
  // every single opening here would starve that cohort at the shared cap.
  if (!priority && s.phase === 'collapse' && s.perimeterPending && war.liveSoldiers().length) {
    const room =
      Math.floor(ai.population.cap * war.director.aliveShare()) -
      ai.population.reserved -
      Math.max(0, spawnHeadroom() - streetReserve(war)) -
      ai.population.pendingTurns -
      ai.population.living;
    if (room < Math.min(s.perimeterPending, 10)) return;
  }
  const defenders = war.liveSoldiers().filter(e => ai.hearing.humans.get(e.id));
  const battleDistance = (point: Point) => defenders.reduce((d, e) => Math.min(d, dist(e.transform, point)), Infinity);
  // At a full cap only one slot may open between updates. Rotate the first
  // edge so western demand cannot consume every reinforcement slot.
  const first = s.collapseEdgeCursor ?? 0;
  for (let offset = 0; offset < s.pend.length; offset++) {
    const i = (first + offset) % s.pend.length;
    if (s.pend[i] <= 0) continue;
    if (priority && !s.collapsePend![i]) continue;
    // The courier can remain within 30 m of an edge's first mouth after Fall back.
    // Keep that edge's quota queued and use another authored mouth, rather than starving it forever.
    const at = [
      war.spectacle.edgePoint(i),
      ...l4Emergence.filter(e => e.edge === i).map(e => ({ x: e.at[0], z: e.at[1] })),
      ...l4OffscreenMouths.filter(e => e.edge === i).map(e => ({ x: e.at[0], z: e.at[1] })),
    ]
      .map(point => war.snap(point, 0.45))
      .filter(point => ai.director.offscreen(point) && dist(point, p) >= 32 && !inGap(war, point))
      .sort((a, b) => battleDistance(a) - battleDistance(b))[0];
    if (!at) continue;
    const defender = defenders.sort((a, b) => dist(a.transform, at) - dist(b.transform, at))[0];
    for (let k = 0; k < 3 && s.pend[i] > 0 && (!priority || s.collapsePend![i] > 0); k++) {
      const point = war.snap({ x: at.x + (k - 0.5) * 1.2, z: at.z + (i % 2 ? 1 : -1) * k * 0.8 }, 0.45);
      // An announced collapse group gets the next free slots before future
      // street/perimeter promises. All promises and both hard caps remain.
      const id = ai.population.admitting('L4.cohorts', priority ? Infinity : 0, () =>
        war.emerge(point, false, priority ? 0 : spawnHeadroom(), !!priority),
      );
      if (!id) break;
      s.pend[i]--;
      s.collapseEdgeCursor = (i + 1) % s.pend.length;
      if (priority) s.collapsePend![i]--;
      (s.phase === 'collapse' ? s.collapseIds : s.emergedIds).push(id);
      // Once the army retreats, street waves join its real remaining fights
      // instead of spending their whole approach on the vacated plaza centre.
      const goal = defender?.transform ?? {
        x: centre.x + (k - 0.5) * 6,
        z: centre.z + (phaseOf(keyedId(war.world.entities, id), 5) - 2) * 3,
      };
      const until = world.tick + ticks(Math.max(l4.war.emergeLeashM, dist(point, goal) / 1.6 + 20));
      if (defender) {
        ai.press(id, defender.id, until, 30);
        const brain = world.entities.get(id)?.infected?.human;
        if (brain) brain.search.completeApproach = true;
      } else ai.rush(id, goal, until, true);
    }
  }
}
