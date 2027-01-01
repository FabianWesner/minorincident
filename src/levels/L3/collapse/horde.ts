import { snapToClear } from '../../../core/findClear';
/**
 * L3 horde: emergence sources and caps, the yard test, street population and the horde plan, rush pursuers, Alphas,
 * pressure fillers and their retirement, and clearing a street mouth. Functions of the LevelThreeCollapse controller.
 */
import { Rng } from '../../../core/Rng';
import { l3, l3PopulationCount, l3Street, l3Segment } from '../data';
import type { Point } from '../../../sim/npc/types';
import { dist, ticks } from '../../../core/maths';
import { dHypot } from '../../../core/deterministicMath';
import type { LevelThreeCollapse, Dir, Pending } from '../LevelThreeCollapse';
import type { L3State } from '../state';
import { mercyFraction, easePending } from './mercy';

/** Emergence points of one attack direction: the river-path end, or building doors on the avenue east of the yard. */
export function emergenceSources(dir: Dir, source?: string): Point[] {
  if (source === 'runner') return l3.attack.runnerFrom.map(([x, z]) => ({ x, z }));
  if (dir === 'river')
    return [
      { x: -157, z: -32 },
      { x: -159, z: -33 },
      { x: -155, z: -33 },
    ];
  // The police zombies out of the station itself: through its door (stationDoor.ts).
  if (dir === 'station') return [];
  if (dir === 'commerce') return [{ x: -121, z: 4.8 }, { x: -119.5, z: 1.6 }, { x: -119.5, z: -1.6 }, ...[-118, -116, -114, -112, -110, -108].flatMap(x => [-3, 0, 3].map(z => ({ x, z })))];
  // The Boulevard stream uses the north-east gate and crosses the open forecourt; Oak's crowd joins the one at the street gate.
  if (dir === 'blvd') return [-136, -133.5, -131, -128.5].flatMap(x => [-32, -30, -28].map(z => ({ x, z })));
  return [-122, -124, -126].flatMap(x => [13, 15, 17].map(z => ({ x, z })));
}
/** One member of a wave at the nearest place of its direction that nobody sees: its id, or 0 while there is none. */
export function emergeWaveMember(controller: LevelThreeCollapse, q: L3State['waves'][number], doors: Point[], retreating: boolean): number {
  const { world } = controller,
    tick = world.tick,
    ai = world.systems.infected!,
    player = world.entities.get(1)!.transform,
    cover = q.source === 'yard-cover';
  const sources = doors.length ? doors : cover && !retreating ? controller.alarmCoverSources : emergenceSources(q.dir, q.source);
  const usable = (list: Point[], covered: boolean) =>
    list
      .filter(
        p =>
          (ai.director.offscreen(p) || (!retreating && ai.director.occluded(p, covered ? controller.alarmCoverWalls : []))) &&
          !ai.active.some(e => e.health.current > 0 && dist(e.transform, p) < 0.85),
      )
      .sort((a, b) => dist(a, player) - dist(b, player));
  let pts = usable(sources, cover),
    coverEntry = cover;
  // The six cover points sit a few metres from a courier who holds the yard. Once the horde around her
  // stands on all of them, the remaining cover share of the wave never entered (high stationary: 90/100). After the
  // 2 s in-frame window the member uses its own street direction instead, still off screen.
  if (!pts.length && cover && !retreating && !doors.length && tick - q.at >= ticks(2)) {
    pts = usable(emergenceSources(q.dir), false);
    coverEntry = false;
  }
  // Nearest usable source first, then its neighbours: emerge() re-checks the crowd at the wall-snapped point (L3-02).
  for (const pt of pts) {
    const id = controller.emerge(pt, undefined, true, q.dir === 'station', true, false, coverEntry, true);
    if (id) return id;
  }
  return 0;
}

/** Returning bodies hold S1 arrival slots too; later streets retain the E18 cap. */
export function emergenceCap(controller: LevelThreeCollapse, s1 = false, pressure = false, announced = false): number {
  const ai = controller.world.systems.infected!,
    s = controller.s;
  const x = controller.world.entities.get(1)!.transform.x;
  const opening = (s.phase === 'fallback' || s.phase === 'corridor') && x >= l3.map.corridor[0] && (s1 || x < l3.map.segments[0][1]);
  return opening && !pressure && !announced ? Math.min(ai.population.cap, l3PopulationCount(l3.density.s1LiveBudget)) : ai.population.cap;
}

export function insideYard(p: Point): boolean {
  const y = l3.map.yard;
  return p.x > y.x0 && p.x < y.x1 && p.z > y.z0 && p.z < y.z1;
}

/**
 * Brief l3-polish (newbie and real-input deaths at the forced turn from the cross street into the Boulevard: two 15-strong
 * clusters of different groups overlapped on the blind corner). A cluster never sits on a detour mouth: it moves `shiftM` along
 * its avenue, away from the corner, so a fleeing courier rounds it with room to see the next group. Counts are unchanged.
 */
export function clearMouth(x: number, street: 'blvd' | 'commerce' | 'oak'): number {
  const { mouths, clearM, shiftM } = l3.density.mouth;
  for (const [mx, st] of mouths) if (st === street && Math.abs(x - mx) < clearM) return mx + (x >= mx ? shiftM : -shiftM);
  return x;
}

/** Pre-populated wanderers of one segment, planned in groups and emerging at doors near their home once out of view. */
export function populate(controller: LevelThreeCollapse, segment: number): void {
  const s = controller.s;
  if (s.populated[segment]) return;
  s.populated[segment] = true;
  const planned: Pending[] = [];
  // L3-08 segment populations are absolute authored residents in both tiers. Low difficulty uses
  // lower attack damage and a lower live cap, not half-sized neighbourhoods.
  const doors = controller.doors();
  for (const [x, street, size] of l3.density.groups[segment]) {
    const population = l3PopulationCount(size);
    const home = snapToClear(controller.world.systems.infected!.nav, { x, z: l3.map.streets[street] + (street === 'blvd' ? 0 : 0) }, 0.5);
    const highway = x > 128;
    const clusterSize = population,
      offsets = [0, -24, -12, 12, 24];
    for (let i = 0; i < 5 * Math.ceil(population * (highway ? 1 : l3.density.streetMultiplier[segment] / 5)); i++) {
      // Five small clusters across the neighbourhood, with breathing room along the walking line (PO 10-09 lulls; the PO 10-12
      // "don't cluster" applies to the station attack, which streams in spread from five directions).
      const cluster = Math.floor(i / clusterSize) % offsets.length;
      const spread =
        cluster === 0
          ? home
          : snapToClear(controller.world.systems.infected!.nav,
              { x: clearMouth(home.x + offsets[cluster], street), z: home.z + ((i % clusterSize) - (clusterSize - 1) / 2) * 1.3 },
              0.5,
            );
      const near = doors
        .filter(d => l3Street(d.z) === street)
        .sort((a, b) => dist(a, spread) - dist(b, spread))
        .slice(0, 2);
      planned.push({ id: 0, door: near[i % near.length].name, home: spread, segment, at: 0, streetExtra: cluster > 0 });
    }
  }
  // A distant checkpoint may not have populated this segment yet. Its later arrivals
  // need the same retry relief as the entries already queued when the courier respawned.
  s.pending.push(...easePending(controller, planned));
  if (segment === 2) planHorde(controller);
}

/**
 * The segment-3 horde: two packs out of view on different avenues (seeded: never chosen by where the
 * courier is), pursuing east into the army line once she passes the finale entrance. Two of the three avenues carry one, so a street choice is a gamble, not a safe line.
 */
export function planHorde(controller: LevelThreeCollapse): void {
  const s = controller.s;
  if (s.hordeStreet) return;
  const streets = ['blvd', 'commerce', 'oak'] as const,
    skip = Math.floor(new Rng(controller.world.seed, 'l3-horde').next() * 3);
  s.hordeStreet = streets[skip];
  const h = l3.density.horde,
    doors = controller.doors(),
    packs: Pending[] = [];
  for (const street of streets.filter((_, i) => i !== skip)) {
    const home = snapToClear(controller.world.systems.infected!.nav, { x: h.toX, z: l3.map.streets[street] }, 0.5),
      near = doors
        .filter(d => l3Street(d.z) === street)
        .sort((a, b) => Math.abs(a.x - h.fromX) - Math.abs(b.x - h.fromX))
        .slice(0, 3);
    for (let i = 0; i < 5 * Math.ceil(l3PopulationCount(h.packSize) / 5); i++)
      packs.push({ id: 0, door: near[i % near.length].name, home, segment: 2, at: 0, horde: true });
  }
  // The authored horde must arrive during the chase, ahead of optional street residents.
  s.pending.unshift(...easePending(controller, packs));
}

/** Pursuers follow the authored on-ramp legs; a single distant goal starves budgeted crowd routing. */
export function rushPursuer(controller: LevelThreeCollapse, id: number, home?: Point): void {
  const w = controller.world,
    e = w.entities.get(id),
    b = e?.infected?.human;
  if (!e || !b || e.health.current <= 0) return;
  const x = e.transform.x;
  // The finale column gathers just outside police and HMG reach and hits the line as one surge (a trickle dies one by one).
  // The last leg counts as reached 8 m short of 199: rush goals are jittered (3 m) and arrive within 4 m, and a pursuer parked at
  // its near edge used to be sent back to it forever (the finale horde stalled at x 195 outside the HMG line).
  const surge = l3.finale.surge,
    s = controller.s,
    staged = !!s.finaleAt && x >= 166 && x < surge.stageX + 6 && !s.surgedIds?.includes(id);
  const goal =
    x < 128 && home
      ? home
      : x < 146
        ? { x: 146, z: 0 }
        : x < 174 && !staged
          ? { x: 174, z: 0 }
          : staged
            ? { x: surge.stageX, z: 0 }
            : x < 191
              ? { x: 199, z: 0 }
              : { x: l3.finale.barrierX + 2, z: 0 };
  if (b.mode === 'attracted' && dHypot(b.goalX - goal.x, b.goalZ - goal.z) < 6) {
    b.search.until = w.tick + ticks(l3.finale.chaseS);
    return;
  }
  w.systems.infected!.rush(id, goal, w.tick + ticks(l3.finale.chaseS));
}

/** The route Alphas. Admitted out of view ahead of the courier on her street (retried every call until the point is unseen), then pressed at her. */
export function alphas(controller: LevelThreeCollapse): void {
  const { world } = controller.mission,
    s = controller.s,
    ai = world.systems.infected!,
    tick = world.tick,
    player = world.entities.get(1)!.transform;
  const at = (s.alphaAt ??= l3.density.alphas.map(() => 0)),
    ids = (s.alphaIds ??= []);
  for (const [i, a] of l3.density.alphas.entries()) {
    if (!at[i]) {
      if (player.x < a.x - l3.density.alphaAheadM || player.x > a.x || !ai.population.admits(1, 'reserved')) continue;
      // On the street the courier is walking (nearest of the three E-W lines), so the Alpha is met on her route.
      const lineZ = Object.values(l3.map.streets).sort((u, v) => Math.abs(u - player.z) - Math.abs(v - player.z))[0];
      const home = snapToClear(controller.world.systems.infected!.nav, { x: a.x, z: lineZ }, 0.8);
      if (!ai.director.offscreen(home, world.systems.districts?.groundHeight(home.x, home.z) ?? 0)) continue;
      const id = ai.spawn('infected.alpha', home, { state: 'idle', alphaType: a.type, yaw: Math.PI });
      at[i] = tick;
      ids[i] = id;
    } else {
      const e = world.entities.get(ids[i]);
      if (e && e.health.current > 0 && Math.abs(e.transform.x - player.x) < l3.density.alphaEngageM && tick % 10 === 0)
        ai.press(e.id, 1, tick + ticks(2));
    }
  }
}

/** Announced rear pressure outranks distant idle street filler at the unchanged cap. */
export function retirePressureFillers(controller: LevelThreeCollapse): void {
  const { world } = controller.mission,
    s = controller.s,
    ai = world.systems.infected!,
    player = world.entities.get(1)!.transform;
  if (ai.population.room('reserved') > 0) return;
  const authored = new Set([
    ...s.waveIds,
    ...s.pressureIds,
    ...s.spillIds,
    ...(s.finaleIds ?? []),
    ...s.pending.filter(q => q.horde && q.id > 0).map(q => q.id),
  ]);
  for (const e of [...ai.active]) {
    const b = e.infected;
    if (
      authored.has(e.id) ||
      !b ||
      e.health.current <= 0 ||
      e.corpse ||
      e.infectionRise ||
      e.emerging ||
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
    s.retired++;
    if (ai.population.room('reserved') > 0) return;
  }
}

/** Section 5.6 forward pressure: a player lingering 20 s behind the furthest progress line gets company from behind. */
export function pressureUpdate(controller: LevelThreeCollapse): void {
  const { world } = controller.mission,
    s = controller.s,
    tick = world.tick,
    p = world.entities.get(1)!.transform,
    ai = world.systems.infected!;
  if (p.x > s.furthest + 0.5) s.furthest = p.x;
  // Pressure is for idling behind the frontier. Waiting at the newly reached
  // line (including the army rendezvous) must not restart rear emergence.
  // The half-metre band matches the progress-line quantisation above.
  if (p.x >= s.furthest - 0.5) {
    s.furthestAt = tick;
    s.pressureAt = 0;
    // Advancing stops the pressure: packs still queued behind the courier are dropped (they were only for an idle courier).
    for (let i = s.pending.length - 1; i >= 0; i--) if (s.pending[i].kind === 'pressure' && s.pending[i].id === 0) s.pending.splice(i, 1);
  }
  if (tick - s.furthestAt < ticks(l3.density.pressure.idleS)) return;
  if (s.pressureAt && tick - s.pressureAt < ticks(l3.density.pressure.everyS)) return;
  s.pressureAt = tick;
  const [b0, b1] = l3.density.pressure.behindM,
    rng = new Rng(world.seed, `l3-pressure:${tick}`);
  // Admission (emergePending) refuses a pressure door closer than 15 m to the courier. A door inside the
  // band behind the line but within 15 m of a courier who stepped back held its share of the batch for the whole window.
  const doors = controller
    .doors()
    .filter(d => d.x <= s.furthest - b0 && d.x >= s.furthest - b1 && ai.director.offscreen(d) && dist(d, p) >= b0);
  const [rawN0, rawN1] = l3.density.pressure.count,
    n0 = l3PopulationCount(rawN0),
    n1 = l3PopulationCount(rawN1),
    n = Math.round((n0 + 5 * Math.floor(rng.next() * ((n1 - n0) / 5 + 1))) * (1 - mercyFraction(controller)));
  for (let i = 0; i < n && doors.length; i++) {
    const door = doors[Math.floor(rng.next() * doors.length)];
    // Front of the queue: with the 5x population hundreds of planned entries wait ahead, and the pressure must land while the courier idles.
    s.pending.unshift({
      id: 0,
      door: door.name,
      home: { x: s.furthest, z: l3.map.streets[l3Street(door.z)] },
      segment: Math.min(2, Math.max(0, l3Segment(s.furthest))),
      at: tick,
      kind: 'pressure',
    });
  }
}

/** Infected far behind the furthest line and out of view leave the books when the cap is tight (never a visible removal). */
export function retire(controller: LevelThreeCollapse): void {
  const { world } = controller.mission,
    s = controller.s,
    ai = world.systems.infected!;
  // Only while the planned population ahead still waits for slots, or the cap is nearly reached.
  if (world.tick % 30 !== 0 || (ai.population.room('reserved') > 6 && !s.pending.some(q => q.id === 0) && !s.finaleAt)) return;
  const finalIds = new Set(s.finaleIds ?? []);
  const pursuers = new Set([...s.pending.filter(q => q.horde && q.id > 0).map(q => q.id), ...(s.finaleIds ?? [])]);
  for (const e of [...ai.active]) {
    if (!e.motion && s.waveIds.includes(e.id)) continue; // An announced admission must participate in the fixed step before it can retire.
    if (e.infected!.recoverAt >= 0) continue; // A downed body must keep its get-up timer and slot.
    if (e.health.current > 0 && (finalIds.has(e.id) || (pursuers.has(e.id) && e.transform.x > s.furthest - 80))) continue;
    const downBehind =
      e.health.current <= 0 && world.tick - e.infected!.deadAt > 120 && dist(e.transform, world.entities.get(1)!.transform) > 10;
    if (
      (!downBehind && e.transform.x > s.furthest - l3.density.retireBehindM) ||
      !ai.director.offscreen(e.transform, e.transform.y - 0.7) ||
      e.infected?.human?.mode === 'bite'
    )
      continue;
    if (downBehind) ai.settle(e);
    else ai.release(e);
    s.retired++;
  }
}
