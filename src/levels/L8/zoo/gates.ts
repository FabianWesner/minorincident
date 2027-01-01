import { gateLeg, setGateLeg } from '../gateActorState';
import { arenaBoss, carrierTarget, setCarrierTarget } from '../actorState';
import { ringPoints, snapToClear } from '../../../core/findClear';
/**
 * L8 zoo gates: reachability, moved anchors, the boarding ring, the perimeter gates (sync, release, sealed entries,
 * seal) and recycling stranded infected. Functions of the LevelEightZoo controller.
 */
import { dCos, dSin, dHypot } from '../../../core/deterministicMath';
import { l8PlazaCell, l8PlazaSeal, l8Route, inRect } from '../data/bosses';
import { hiddenNear } from '../../../sim/missions/kit/hiddenWays';
import { l8SealedEntryRings, l8SealedEntryWalk, type L8LegWave } from '../data/legWaves';
import type { Anchor } from '../../../sim/missions/types';
import { actorRadius } from '../../../sim/world/SolidRegistry';
import type { EntitySnapshot } from '../../../sim/world/types';
import { isHealthySurvivor, type Point } from '../../../sim/npc/types';
import { dist as distance } from '../../../core/maths';
import { navFor } from '../../../sim/steering/grids';
import { nearestReachableCell } from '../../../sim/steering/steer';
import { type LevelEightZoo, perimeterGates } from '../LevelEightZoo';

/** The cell nearest `at` (within 8 m) that ally `e` can reach on its follower grid, else `at`: a run or retreat goal in a
 * car's or gate's nav margin would send its 48k-node route search after an unreachable cell. The flood of the ally's
 * component is reused until the grid changes. */
export function reachable(controller: LevelEightZoo, e: EntitySnapshot, at: Point): Point {
  const nav = navFor(controller.w, e, 'follower'),
    from = nav.startCell(e.transform, actorRadius(e));
  if (from < 0) return at;
  const r = controller.reach;
  if (!r || r.nav !== nav || r.revision !== nav.revision || !r.flood[from])
    controller.reach = { nav, revision: nav.revision, flood: nav.reachableFrom(from) };
  let cell = nearestReachableCell(nav, from, at.x, at.z, controller.reach!.flood);
  if (cell < 0) {
    let distance = Infinity;
    const flood = controller.reach!.flood;
    // Row by row in cell order; a row whose own z gap already reaches the best distance cannot improve it (perf, same pick).
    // perf: a cell's x depends only on its column and its z only on its row: both are read once (same values).
    const xs = new Float64Array(nav.width);
    for (let column = 0; column < nav.width; column++) xs[column] = nav.x(column);
    for (let row = 0; row * nav.width < flood.length; row++) {
      const dz2 = (nav.z(row * nav.width) - at.z) ** 2;
      if (dz2 >= distance) continue;
      for (let candidate = row * nav.width; candidate < Math.min(flood.length, (row + 1) * nav.width); candidate++) {
        if (!flood[candidate]) continue;
        const d = (xs[candidate - row * nav.width] - at.x) ** 2 + dz2;
        if (d < distance) {
          distance = d;
          cell = candidate;
        }
      }
    }
  }
  return cell >= 0 ? { x: nav.x(cell), z: nav.z(cell) } : { x: e.transform.x, z: e.transform.z };
}

/** Moves a runtime anchor (keeping its other fields) through the mission's anchor API. */
export function moveAnchor(controller: LevelEightZoo, name: string, ...at: Partial<Anchor>[]): void {
  controller.mission.placeAnchor(name, Object.assign({ ...controller.mission.anchor(name) }, ...at));
}

/** The torus clears the solid hull while remaining within the real door's boarding reach. */
export function boardingRing(controller: LevelEightZoo): Point {
  const door = controller.door(),
    yaw = controller.w.entities.get(controller.state.carId)!.transform.yaw;
  return { x: door.x + dSin(yaw) * 0.25, z: door.z + dCos(yaw) * 0.25 };
}

export function syncPerimeterGates(controller: LevelEightZoo): void {
  const w = controller.w,
    s = controller.state;
  s.perimeterGateBreaks ??= [null, null, null, null];
  s.perimeterGateReleased ??= [false, false, false, false];
  s.perimeterGateSounded ??= [false, false, false, false];
  perimeterGates.forEach((gate, i) => {
    const id = 8200 + i,
      open = s.perimeterGateBreaks![i] !== null && w.tick >= s.perimeterGateBreaks![i]!;
    if (open) w.systems.interactables!.unblock(id);
    else w.systems.interactables!.block(id, { x: gate.x, y: 2, z: gate.z, halfX: gate.halfX, halfY: 2, halfZ: gate.halfZ, entityId: id });
  });
}

/** Outside the wall, to the side of a gate through which she could see them come into being (m). */
const asideSpreads = [6, 7, 8, -6, -7, -8, 10, 11, 12, -10, -11, -12];
/** Spare arrival spots along the cell fence (m from the entry point). */
const fenceSpreads = [1.6, -1.6, 2.4, -2.4, 3.2, -3.2];

type PerimeterGate = (typeof perimeterGates)[number];
/** Arrival offsets (m) along the gate axis: the cohort's own spots; over the cell fence the spare spots follow. */
function spreadsFor(count: number, fence: boolean): number[] {
  // Over the fence each has a place of his own: two on one spot push each other out of cover, into her sight.
  const spreads = Array.from({ length: fence ? 3 : count }, (_, n) => ((n % 3) - 1) * 0.8);
  // A cohort over the cell fence stays complete: whoever finds its spot taken or in view uses the next one along the fence.
  spreads.push(...(fence ? fenceSpreads : asideSpreads));
  return spreads;
}
function spot(gate: PerimeterGate, origin: Point, spread: number): Point {
  return gate.halfX > gate.halfZ ? { x: origin.x + spread, z: origin.z } : { x: origin.x, z: origin.z + spread };
}
/** An arrival's spot and the ones he can reach with his first steps (m). */
const stepsRound = [
  [0, 0],
  [0.4, 0],
  [-0.4, 0],
  [0, 0.4],
  [0, -0.4],
] as const;
/** A safe, unseen, clear arrival spot; over the fence also in straight view of the climb-in point. Nobody stands there who would push
 * him out of his cover. */
function spotFree(controller: LevelEightZoo, archetype: string, fence: Point | undefined, spread: number, at: Point): boolean {
  const { w } = controller,
    { director, nav, active } = w.systems.infected!;
  if (fence && Math.abs(spread) > 1 && !nav.visible(fence, at, 0.35)) return false;
  if (active.some(e => e.health.current > 0 && distance(e.transform, at) < 0.75)) return false;
  // His first step counts too: at the very end of a wall it brings him into the open.
  return stepsRound.every(([dx, dz]) => director.unseen(archetype, { x: at.x + dx, z: at.z + dz }));
}
/** How many of a cohort of `count` the climb-in point `fence` seats (the arrival loop of releaseGate without spawning). */
function fenceRoom(controller: LevelEightZoo, gate: PerimeterGate, fence: Point, count: number, archetype: string): number {
  let room = 0;
  for (const spread of spreadsFor(count, true)) {
    if (room >= count) break;
    if (spotFree(controller, archetype, fence, spread, spot(gate, fence, spread))) room++;
  }
  return room;
}

/** Gate arrivals begin outside the zoo only when SpawnDirector confirms a safe, unseen, clear point. */
export function releaseGate(
  controller: LevelEightZoo,
  index: number,
  count = 1,
  targetId = 1,
  archetype = 'infected.runner',
  /** An authored climb-in point (a leg's ambush ahead of the courier) instead of the fence nearest the gate. */
  at?: Point,
): number[] {
  const w = controller.w,
    ai = w.systems.infected!,
    gate = perimeterGates[index],
    spawned: number[] = [];
  if (!gate) return spawned;
  // After the seal a broken perimeter gate opens only onto the outer ring, which the closed route gates cut off from
  // the courier. A cohort hunting her then climbs in over the cell fence nearest that gate, out of view.
  const fence = at ?? (targetId === 1 && controller.state.sealedAt ? sealedEntry(controller, gate, count, archetype) : undefined);
  if (fence === null) return spawned;
  const origin = fence ?? gate.spawn;
  for (const spread of spreadsFor(count, !!fence)) {
    if (spawned.length >= count) break;
    const lane = Math.max(-0.8, Math.min(0.8, spread));
    const at = spot(gate, origin, spread);
    // Other arrivals and pending turns may fill the director between waves.
    // Keep the mission running and admit only the capacity that remains.
    if (!ai.population.admits(1, 'reserved')) break;
    if (!spotFree(controller, archetype, fence, spread, at)) continue;
    const target =
      targetId === 1 && controller.protecting()
        ? [...controller.followers(), w.entities.get(1)!]
            .filter(isHealthySurvivor)
            .sort((a, b) => distance(at, a.transform) - distance(at, b.transform))[0]
        : undefined;
    const pursuedTarget = target?.id ?? targetId;
    const id = ai.spawn(archetype, at, { state: 'chase' });
    const entity = w.entities.get(id)!;
    if (targetId !== 1) setCarrierTarget(entity, targetId);
    ai.pursueTarget(id, pursuedTarget, pursuedTarget === 1 ? 30 : undefined);
    if (fence) {
      controller.state.arrivals.push({ id, outlet: index, tick: w.tick, alpha: archetype === 'infected.alpha' });
      spawned.push(id);
      continue;
    }
    if (index === 0) {
      // The south cohort crosses the opened perimeter mouth before reacquiring its target.
      entity.infected!.scripted = { x: lane, z: -82 };
      setGateLeg(entity, 'south-gate');
    }
    if (index === 2) {
      // The west opening is narrow in X; keep the cohort lined up within its Z span.
      entity.infected!.scripted = { x: -112, z: lane };
      setGateLeg(entity, 'west-gate');
    }
    if (index === 1) {
      // The ticket pavilion blocks the direct sight line from the north
      // opening; route the outside cohort through the gate and around it.
      entity.infected!.scripted = { x: lane, z: 82 };
      setGateLeg(entity, 'north-gate');
    }
    if (index === 3) {
      // The east perimeter opening is a narrow mouth off the ring road;
      // send its outside cohort through the actual breach before pursuit. v3-D1 follow-up: the walk-in point lies west of the
      // yard's inner fence (x 110, z 38..66); from the old point (115, 80) a runner chasing south entered the dead-end strip
      // between that fence and the perimeter wall and paced against the yard wall (high, tick 18960: 0 % bounded reach).
      // Only the post-seal leg cohort uses it; the opening breach cohort keeps its tuned mouth point.
      entity.infected!.scripted = controller.state.sealedAt ? { x: 107, z: 73 } : { x: 115, z: 80 };
      setGateLeg(entity, 'gate');
    }
    if (pursuedTarget === 1)
      ai.setAuthoredOrder(id, {
        point: entity.infected!.scripted ?? entity.transform,
        ...(gateLeg(entity) ? { leg: gateLeg(entity) } : {}),
        targetId: pursuedTarget,
        paceMs: gateLeg(entity) ? entity.infected!.human?.runSpeed : undefined,
        arrivalM: 0.6,
        hitPolicy: gateLeg(entity) ? 'keep-until-breach' : 'interrupt',
        holdsFocus: true,
      });
    controller.state.arrivals.push({ id, outlet: index, tick: w.tick, alpha: archetype === 'infected.alpha' });
    spawned.push(id);
  }
  return spawned;
}

const outsideEnclosures = (p: Point) => !l8Route.some(stage => inRect(p, stage.zone));
/** `count` of a leg's cohort, for whom no point of the fence is hidden from her, come along the lanes from behind the houses, each from his own place. */
export function comeRound(controller: LevelEightZoo, { gate, rect }: L8LegWave, count: number): number[] {
  const { w } = controller,
    ai = w.systems.infected!,
    middle = snapToClear(ai.nav, { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 }, 0.45),
    come: number[] = [];
  while (come.length < count && ai.population.admits(1, 'reserved')) {
    const at = hiddenNear(w, middle, l8SealedEntryRings[0].from, outsideEnclosures);
    if (!at) break;
    const id = ai.spawn('infected.runner', at, { state: 'chase' });
    ai.pursueTarget(id, 1, 30);
    controller.state.arrivals.push({ id, outlet: gate, tick: w.tick, alpha: false });
    come.push(id);
  }
  return come;
}

/** Post-seal arrival point for a perimeter gate: undefined when the gate still reaches the courier's cell, otherwise the
 * out-of-view clear point 18-26 m from her in her own reachable cell (never inside an enclosure) that lies closest to the
 * gate and has a walk of at most twice the straight distance; null when there is none. */
export function sealedEntry(
  controller: LevelEightZoo,
  gate: PerimeterGate,
  count = 1,
  archetype = 'infected.runner',
): Point | null | undefined {
  const ai = controller.w.systems.infected!,
    p = controller.w.entities.get(1)!.transform,
    grid = ai.navigation.grid(p),
    from = grid.nearestCell(p.x, p.z);
  if (from < 0) return null;
  const reach = grid.reachableFrom(from),
    inner = { x: gate.x * 0.95, z: gate.z * 0.95 },
    mouth = grid.nearestCell(inner.x, inner.z);
  if (mouth >= 0 && reach[mouth]) return undefined;
  const route: number[] = [];
  // PO UAT 4 ('I walked to Flamingos and then to Lions without meeting a single Zombie'): in the short cells between two
  // enclosures every point 18-26 m from her is in view, so no cohort ever came. The far ring (26-40 m) is tried only then.
  // g-l8-globals round 4 (L8-06 seed 2): a point whose walk to her was just under 2x its distance lay behind the fence of a
  // parallel lane; she walked on up her lane and the cohort trailed a 3.5x detour. A point with a near-direct walk
  // (l8SealedEntryWalk.direct) wins; the 2x point is the fallback, so a cohort still comes wherever one did before.
  // A point that seats the whole cohort wins over one that seats only part of it (12-16: leg 32's entry beside the lion
  // connector had two clear spots, so half its cohort of four never came and the leg counted as released). Where no point
  // seats it all, the partial pick of the first ring that has one stands, as before.
  let best: Point | null = null,
    partial: Point | null = null;
  for (const ring of l8SealedEntryRings) {
    if (best) break;
    const pick: { direct: Point | null; directGap: number; fallback: Point | null; fallbackGap: number } = {
      direct: null,
      directGap: Infinity,
      fallback: null,
      fallbackGap: Infinity,
    };
    const part: typeof pick = { direct: null, directGap: Infinity, fallback: null, fallbackGap: Infinity };
    ringPoints(p, { from: ring.from, to: ring.to, step: 2, rays: 24 }, (at, r) => {
      const cell = grid.cell(at.x, at.z),
        gap = distance(at, inner);
      if (
        cell < 0 ||
        !reach[cell] ||
        grid.blocked[cell] ||
        l8Route.some(stage => inRect(at, stage.zone)) ||
        !ai.director.unseen('infected.runner', at)
      )
        return false;
      const into = fenceRoom(controller, gate, at, count, archetype) >= count ? pick : part;
      if (gap >= into.directGap || !grid.path(cell, from, route, 20000)) return false;
      const walk = route.length * grid.cellSize;
      if (walk <= l8SealedEntryWalk.direct * r) {
        into.direct = at;
        into.directGap = gap;
      } else if (walk <= l8SealedEntryWalk.fallback * r && gap < into.fallbackGap) {
        into.fallback = at;
        into.fallbackGap = gap;
      }
      return false;
    });
    best = pick.direct ?? pick.fallback;
    partial ??= part.direct ?? part.fallback;
  }
  return best ?? partial;
}

/** After the seal the zoo is a line of gated cells. Infected left in a cell the courier cannot
 * reach press on the route fences and never threaten anyone. Like L6's sealed tail (recycleFallenBehind), an ordinary
 * unengaged one that is out of view returns its living slot to the pool (never a corpse). Arena animals, carriers,
 * scripted arrivals and anything inside an enclosure keep their place. */
export function recycleStranded(controller: LevelEightZoo): void {
  const w = controller.w,
    ai = w.systems.infected!,
    s = controller.state,
    p = w.entities.get(1)!.transform,
    grid = ai.navigation.grid(p);
  const from = grid.nearestCell(p.x, p.z);
  if (from < 0) return;
  const reach = grid.reachableFrom(from),
    arenaIds = new Set(s.arenas.flatMap(a => a.ids));
  // L8-06 (high, tick 17640: 0 % bounded reach): the K9 dog kept its exemption after its job. Its keeper was long gone, so it
  // idled in the outer south strip for ~4 min, heard the gorilla fight and pressed on the gorilla-house west fence (37.4, -42.4)
  // 24 m from the courier with no route under 108 m. It is protected only while its keeper is still an unbitten civilian.
  const keeper = w.entities.get(s.pondKeeperId),
    dogBusy = !s.keeperAttacked && !!keeper?.civilian && !keeper.infection && keeper.health.current > 0;
  for (const e of [...ai.active]) {
    const b = e.infected,
      freeDog = e.id === s.dogId && !dogBusy;
    if (
      !b ||
      e.health.current <= 0 ||
      e.corpse ||
      e.hidden ||
      e.emerging ||
      e.pendingAdmission ||
      arenaBoss(e) ||
      (carrierTarget(e) && !freeDog) ||
      // The free dog's walk-in point is its old keeper run: a retry restores it idle there, outside the wall (seed 1 after the
      // lion retries: one of three living infected unreachable for 30 s), so it is recycled like any other stranded body.
      (b.scripted && !freeDog)
    )
      continue;
    // The flamingo interceptor keeps its job only while its bird is still an unbitten civilian.
    const bird = w.entities.get(s.animals[5]),
      intercepting = e.id === s.animalInterceptionId && !s.animalBiteStarted && !!bird?.civilian && !bird.infection;
    if (arenaIds.has(e.id) || (e.id === s.dogId && !freeDog) || intercepting || e.combat?.attacking || b.specialAttack || e.infectionRise)
      continue;
    if (l8Route.some(stage => inRect(e.transform, stage.zone)) || ai.navigation.grid(e.transform) !== grid) continue;
    const cell = grid.nearestCell(e.transform.x, e.transform.z, actorRadius(e));
    if (cell < 0 || reach[cell] || !ai.director.unwatched(e.transform, e.transform.y - 0.7, 1.9, 82)) continue;
    ai.release(e);
    // A pooled ID may come back as an ordinary arrival; -1 keeps the dog spawned once without retargeting that body.
    if (freeDog) s.dogId = -1;
    s.strandedRecycled = (s.strandedRecycled ?? 0) + 1;
  }
}

/** Distance (m) from a point to an axis-aligned rect (0 inside). */
export function distanceToRect(p: Point, r: { x0: number; z0: number; x1: number; z1: number }): number {
  const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1),
    dz = Math.max(r.z0 - p.z, 0, p.z - r.z1);
  return dHypot(dx, dz);
}
/** Whether the plaza doors may shut, given the distances (m) of the members still outside the cell and the ticks since the
 * breach hold began (l8PlazaSeal): at once with everybody in; after `stragglerS` only if nobody outside is still arriving;
 * after `capS` regardless (a member stuck near the cell must not hold the level forever). */
export function plazaMaySeal(outsideM: readonly number[], elapsedTicks: number): boolean {
  if (!outsideM.length) return true;
  if (elapsedTicks >= l8PlazaSeal.capS * 60) return true;
  return elapsedTicks >= l8PlazaSeal.stragglerS * 60 && outsideM.every(m => m > l8PlazaSeal.arrivingM);
}

/** After the opening hold the plaza doors shut once the courier and the whole group stand inside the plaza cell (a straggler stuck outside for 45 s is left to rejoin later). */
export function trySeal(controller: LevelEightZoo): void {
  const s = controller.state,
    w = controller.w,
    p = w.entities.get(1)!.transform;
  if (s.sealedAt || !controller.breached || controller.protecting() || !inRect(p, l8PlazaCell)) return;
  const outside = controller
    .followers()
    .filter(e => !inRect(e.transform, l8PlazaCell))
    .map(e => distanceToRect(e.transform, l8PlazaCell));
  if (!plazaMaySeal(outside, w.tick - s.breachedAt - (s.protectAway ?? 0))) return;
  s.sealedAt = w.tick;
  controller.bosses.updateGates();
  controller.mission.checkpoint('sealed');
  controller.say('L8.route-flamingo');
}

/** PO 2026-12-16 (elephant: "only two zombies came"): one summoned wave of `count` runners hunting the courier, through the
 * `turn`-th of the two nearest broken perimeter gates (turns alternate, so waves come from more than one direction). */
export function arenaWave(controller: LevelEightZoo, count: number, turn: number): number[] {
  const p = controller.w.entities.get(1)!.transform,
    breaks = controller.state.perimeterGateBreaks;
  const open = perimeterGates
    .map((gate, index) => ({ index, d: distance(gate.spawn, p) }))
    .filter(row => breaks?.[row.index] != null && controller.w.tick >= breaks[row.index]!)
    .sort((a, b) => a.d - b.d)
    .slice(0, 2);
  return open.length ? releaseGate(controller, open[turn % open.length].index, count, 1) : [];
}
