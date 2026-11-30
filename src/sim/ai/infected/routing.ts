/**
 * Routing: the human brain's steering (`steerHuman`), the archetype brain's `seek`, the shared per-tick A* budget,
 * stuck detection and give-up, and stair waypoints for height goals.
 */
import { moveAgent } from '../../locomotion/AgentMotion';
import { planSearch, type L1Brain } from '../Search';
import type { SimWorld } from '../../world/SimWorld';
import type { EntitySnapshot } from '../../world/types';
import { NavGrid } from '../NavGrid';
import { courierStill } from './humanBrain';
import { startSearch } from './humanSearch';
import { l1Ticks, wideBodyRadius } from './constants';
import type { InfectedSystem } from './InfectedSystem';

export type DistrictSet = NonNullable<SimWorld['districts']>;
export type WalkableCollider = DistrictSet['districts'][number]['decay']['colliders'][number];
export type HeightSupport = { district: DistrictSet['districts'][number]; collider: WalkableCollider; group: string };
export const heightSupportIndexes = new WeakMap<
  DistrictSet,
  { cells: Map<string, HeightSupport[]>; groups: Map<string, HeightSupport[]> }
>();
export function heightSupportIndex(districts: DistrictSet) {
  let index = heightSupportIndexes.get(districts);
  if (index) return index;
  const cells = new Map<string, HeightSupport[]>(),
    groups = new Map<string, HeightSupport[]>();
  for (const district of districts.districts)
    for (const collider of district.decay.colliders)
      if (collider.walkable) {
        const group = collider.id.replace(/\/geometry-\d+$/, ''),
          support = { district, collider, group };
        const list = groups.get(group);
        if (list) list.push(support);
        else groups.set(group, [support]);
        const a = collider.aabb,
          ox = district.origin[0],
          oz = district.origin[1];
        for (let x = Math.floor((a.min[0] + ox) / 4); x <= Math.floor((a.max[0] + ox) / 4); x++)
          for (let z = Math.floor((a.min[2] + oz) / 4); z <= Math.floor((a.max[2] + oz) / 4); z++) {
            const key = `${x},${z}`,
              bucket = cells.get(key);
            if (bucket) bucket.push(support);
            else cells.set(key, [support]);
          }
      }
  index = { cells, groups };
  heightSupportIndexes.set(districts, index);
  return index;
}
/** One support at a time, the way an actor can actually climb authored stair treads. */
export function heightRouteWaypoint(
  districts: NonNullable<SimWorld['districts']>,
  actor: EntitySnapshot,
  goal: { x: number; y?: number; z: number },
): { x: number; z: number } | undefined {
  if (goal.y === undefined) return undefined;
  const feet = actor.transform.y - 0.7,
    goalFeet = goal.y - 0.7,
    delta = goalFeet - feet;
  if (Math.abs(delta) <= 0.6) return undefined;
  const ascending = delta > 0,
    nextLimit = feet + Math.sign(delta) * 0.6;
  const index = heightSupportIndex(districts);
  const groupAt = (x: number, y: number, z: number): string | undefined => {
    let group: string | undefined;
    for (const support of index.cells.get(`${Math.floor(x / 4)},${Math.floor(z / 4)}`) ?? []) {
      const { district, collider: c } = support,
        a = c.aabb;
      if (
        Math.abs(a.max[1] - y) <= 0.25 &&
        x - district.origin[0] >= a.min[0] &&
        x - district.origin[0] <= a.max[0] &&
        z - district.origin[1] >= a.min[2] &&
        z - district.origin[1] <= a.max[2]
      )
        group = support.group;
    }
    return group;
  };
  const targetGroup = groupAt(goal.x, goalFeet, goal.z),
    actorGroup = groupAt(actor.transform.x, feet, actor.transform.z);
  const findStep = (group?: string) => {
    let chosen: { x: number; z: number; height: number; distance: number } | undefined;
    for (const support of group ? (index.groups.get(group) ?? []) : []) {
      const { district, collider: c } = support,
        height = c.aabb.max[1];
      if (ascending ? height <= feet + 0.02 || height > nextLimit + 1e-6 : height >= feet - 0.02 || height < nextLimit - 1e-6) continue;
      const x = (c.aabb.min[0] + c.aabb.max[0]) / 2 + district.origin[0],
        z = (c.aabb.min[2] + c.aabb.max[2]) / 2 + district.origin[1];
      const distance = (x - actor.transform.x) ** 2 + (z - actor.transform.z) ** 2;
      if (
        !chosen ||
        (ascending ? height < chosen.height : height > chosen.height) ||
        (height === chosen.height && distance < chosen.distance)
      )
        chosen = { x, z, height, distance };
    }
    return chosen;
  };
  const chosen = findStep(targetGroup) ?? (actorGroup !== targetGroup ? findStep(actorGroup) : undefined);
  return chosen && { x: chosen.x, z: chosen.z };
}
export function steerHuman(
  sys: InfectedSystem,
  e: EntitySnapshot,
  brain: L1Brain,
  goal: { x: number; z: number },
  speed: number,
  survivor = false,
  pursue = false,
): void {
  const b = e.infected!,
    tick = sys.world.tick,
    radius = e.combat!.radius,
    grid = sys.navigation.district(e.transform);
  if (b.pathGrid !== grid) {
    b.pathGrid = grid;
    b.goal = -1;
    b.path.length = 0;
  }
  const nav = sys.navigation.grid(e.transform);
  if ((brain.escapeUntil ?? 0) > tick) {
    // Leaving a nav pocket: walk straight to the open cell found outside it, then route normally.
    const ex = brain.escapeX! - e.transform.x,
      ez = brain.escapeZ! - e.transform.z,
      d = Math.hypot(ex, ez);
    if (d > 0.15) {
      const v = Math.min(Math.max(speed, 1), d * 4);
      moveAgent(e, (ex / d) * v, (ez / d) * v, sys.infectedNav, tick);
      return;
    }
    brain.escapeUntil = 0;
    brain.directTick = -1;
    b.path.length = 0;
    b.goal = -1;
  }
  const target = sys.navigation.target(e.transform, goal);
  if ((tick + e.id) % 6 === 0 || brain.directTick < 0 || Math.hypot(target.x - brain.directX, target.z - brain.directZ) > 1.5) {
    brain.direct = nav.visible(e.transform, target, radius);
    brain.directTick = tick;
    brain.directX = target.x;
    brain.directZ = target.z;
  }
  let x = target.x,
    z = target.z;
  if (!brain.direct) {
    const from = nav.nearestCell(e.transform.x, e.transform.z);
    let next = -1;
    if (survivor && sys.active.length > 20) next = nav.flowWaypoint(from, e.transform, radius);
    else {
      const to = nav.nearestCell(target.x, target.z);
      const stale = b.pathIndex >= b.path.length || (b.goal !== to && (tick + e.id) % 15 === 0);
      if (stale && sys.budget > 0 && sys.routes < 4 && tick >= (brain.routeAt ?? 0)) {
        sys.routes++;
        const l1Route = sys.world.scenario === 'L1';
        const start = nav.startCell(e.transform, l1Route ? radius : radius * 0.6),
          found = start >= 0 && nav.path(start, to, b.path, sys.budget);
        sys.budget -= start >= 0 ? nav.expansions : 0;
        b.pathIndex = 0;
        b.goal = to;
        // A body beside a railing may have to step back to its starting
        // cell before rounding the first corner. A* omits that cell.
        if (found && l1Route) b.path.unshift(start);
        // Unfinished/empty requests wait before retrying so later agents get a route slot.
        if (!found || b.path.length < 2) brain.routeAt = tick + 15;
        if (!found && (start < 0 || !nav.pending(start, to))) {
          noRoute(sys, e, brain, nav, survivor, start < 0);
          if ((brain.escapeUntil ?? 0) > tick) return;
        }
      }
      while (
        b.pathIndex < b.path.length &&
        Math.hypot(nav.x(b.path[b.pathIndex]) - e.transform.x, nav.z(b.path[b.pathIndex]) - e.transform.z) < 0.6
      ) {
        const next = b.path[b.pathIndex + 1];
        if (sys.world.scenario === 'L1' && next !== undefined && !nav.visible(e.transform, { x: nav.x(next), z: nav.z(next) }, radius))
          break;
        b.pathIndex++;
      }
      if ((tick + e.id) % 3 === 0 && b.pathIndex + 2 < b.path.length) {
        sys.waypoint.x = nav.x(b.path[b.pathIndex + 2]);
        sys.waypoint.z = nav.z(b.path[b.pathIndex + 2]);
        if (nav.visible(e.transform, sys.waypoint, radius)) b.pathIndex += 2;
      }
      next = b.pathIndex < b.path.length ? b.path[b.pathIndex] : -1;
    }
    if (next >= 0 && next !== from) {
      x = nav.x(next);
      z = nav.z(next);
    }
  }
  // L4's army-bound traffic passes outside a stopped courier's inner combat
  // rings. Noise investigations otherwise cut through the ring without using
  // the chaser slots, bunching against her while still heading for the army.
  const l4Phase = sys.world.missions?.state.l4?.phase;
  if (!survivor && (l4Phase === 'war' || l4Phase === 'collapse') && courierStill(sys)) {
    const p = sys.world.entities.get(1)!.transform,
      dx = x - e.transform.x,
      dz = z - e.transform.z,
      length = Math.hypot(dx, dz),
      passM = 2.5 + radius;
    const t = length ? Math.max(0, Math.min(1, ((p.x - e.transform.x) * dx + (p.z - e.transform.z) * dz) / (length * length))) : 0;
    if (
      length > 0.01 &&
      Math.hypot(goal.x - p.x, goal.z - p.z) > passM &&
      Math.hypot(p.x - e.transform.x, p.z - e.transform.z) < 7 &&
      Math.hypot(e.transform.x + dx * t - p.x, e.transform.z + dz * t - p.z) < passM
    ) {
      const side = Math.sign(dx * (e.transform.z - p.z) - dz * (e.transform.x - p.x)) || (e.id % 2 ? 1 : -1);
      for (let attempt = 0; attempt < 2; attempt++) {
        const sign = attempt ? -side : side;
        sys.ringPoint.x = p.x - (dz / length) * passM * sign;
        sys.ringPoint.z = p.z + (dx / length) * passM * sign;
        if (nav.clear(sys.ringPoint.x, sys.ringPoint.z, radius) && nav.visible(e.transform, sys.ringPoint, radius)) {
          x = sys.ringPoint.x;
          z = sys.ringPoint.z;
          break;
        }
      }
    }
  }
  const dx = x - e.transform.x,
    dz = z - e.transform.z,
    distance = Math.hypot(dx, dz);
  const remaining = x === target.x && z === target.z ? distance - (pursue ? radius + 0.36 : 0) : distance;
  if (remaining < 0.02) return;
  const velocity = Math.min(speed, remaining * (pursue && x === target.x && z === target.z ? 60 : 2));
  moveAgent(e, (dx / distance) * velocity, (dz / distance) * velocity, sys.infectedNav, tick);
  if (velocity > 0.5) watchStuck(sys, e, brain);
}
/**
 * PO-QA #12: an infected pressing against a fence (no route, nav pocket) makes no progress. After 1.5 s without
 * progress it gives up: a chased human is ignored for 6 s (search/wander instead), a probe or wander goal is dropped.
 */
export function watchStuck(sys: InfectedSystem, e: EntitySnapshot, brain: L1Brain): void {
  const tick = sys.world.tick;
  if (tick - brain.stuckTick < 45) return;
  if (tick - brain.stuckTick > 90) {
    brain.stuckTick = tick;
    brain.stuckX = e.transform.x;
    brain.stuckZ = e.transform.z;
    brain.stuckCount = 0;
    return;
  } // was standing: fresh window
  const moved = Math.hypot(e.transform.x - brain.stuckX, e.transform.z - brain.stuckZ);
  brain.stuckTick = tick;
  brain.stuckX = e.transform.x;
  brain.stuckZ = e.transform.z;
  brain.stuckCount = moved < 0.35 ? brain.stuckCount + 1 : 0;
  if (brain.stuckCount < 2) return;
  brain.stuckCount = 0;
  giveUp(sys, e, brain);
  // A starved route can leave every successive search probe behind the same fence.
  // First walk to a clear nearby point, using the existing pocket escape, before trying the next goal.
  const nav = sys.navigation.grid(e.transform),
    cell = nav.escapeCell(e.transform, e.combat!.radius, 6, false, 1.5);
  if (cell >= 0) {
    brain.escapeX = nav.x(cell);
    brain.escapeZ = nav.z(cell);
    brain.escapeUntil = tick + 120;
  }
}
/**
 * The current goal has no route (A* exhausted its component): back off new route requests for ~0.5 s so the shared
 * per-tick budget serves the others, then walk out of a nav pocket if the body stands in one, or give the goal up
 * (wander/search/attracted pick another; a chase keeps steering straight at the human and `watchStuck` decides).
 */
export function noRoute(sys: InfectedSystem, e: EntitySnapshot, brain: L1Brain, nav: NavGrid, survivor: boolean, slot: boolean): void {
  const tick = sys.world.tick;
  brain.routeAt = tick + 30 + (e.id % 15);
  if (slot || nav.searchSize < 400) {
    // A body pressed against the gap posts still walks out (60 % radius for the reach test).
    const cell = nav.escapeCell(e.transform, e.combat!.radius * 0.6, slot ? 8 : 6, !slot);
    if (cell >= 0) {
      brain.escapeX = nav.x(cell);
      brain.escapeZ = nav.z(cell);
      brain.escapeUntil = tick + 120;
      return;
    }
  }
  if (!survivor && brain.mode !== 'chase') giveUp(sys, e, brain);
}
export function giveUp(sys: InfectedSystem, e: EntitySnapshot, brain: L1Brain): void {
  const tick = sys.world.tick;
  e.infected!.path.length = 0;
  e.infected!.goal = -1;
  brain.directTick = -1;
  if (brain.mode === 'chase') {
    brain.ignoreId = brain.targetId;
    brain.ignoreUntil = tick + l1Ticks(6);
    startSearch(sys, e.infected!, brain, { x: e.transform.x, z: e.transform.z }, { x: 0, z: 0 });
  } else if (brain.mode === 'search') {
    brain.search.next++;
    brain.search.legTicks = 0;
  } else if (brain.mode === 'attracted') {
    // Blocked short of the sound (e.g. against the alarmed car): search around the source until the attraction ends,
    // as on arrival, rather than a fresh 10-18 s search that could end while the alarm still sounds.
    const plan = brain.search;
    planSearch(
      plan,
      sys.l1Rng!,
      sys.infectedNav,
      tick,
      { x: plan.originX, z: plan.originZ },
      { x: 0, z: 0 },
      Math.max(1, plan.until - tick),
      [3, 7],
    );
    plan.next = 0;
    brain.mode = 'search';
    e.infected!.state = 'attracted';
  } else {
    brain.hasGoal = false;
    brain.looking = true;
    brain.lookYaw = e.transform.yaw + Math.PI * 0.7;
    brain.pauseUntil = tick + 20;
  }
}
/** A wide body whose goal cell is walled off from it (the goal sits in the barrier clearance strip, the nearest wide cell can lie behind
 * the wall): route to the wide-walkable cell nearest the goal that the body can actually reach. */
export function reachableWideGoal(nav: NavGrid, from: number, x: number, z: number, out: number[], budget: number): boolean {
  const flood = nav.reachableFrom(from);
  let best = -1,
    bestD = Infinity;
  for (let dz = -16; dz <= 16; dz++)
    for (let dx = -16; dx <= 16; dx++) {
      const c = nav.cell(x + dx * 0.5, z + dz * 0.5);
      if (c < 0 || !flood[c]) continue;
      const d = (nav.x(c) - x) ** 2 + (nav.z(c) - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
  return best >= 0 && nav.path(from, best, out, budget);
}
export function seek(sys: InfectedSystem, e: EntitySnapshot, target: { x: number; y?: number; z: number }, specialSpeed?: number): void {
  const grid = sys.navigation.district(e.transform),
    b = e.infected!;
  const armyApproach = !!b.l4ArmyApproach || (sys.world.scenario === 'L4' && !!b.breachApproach);
  // L10 roadblocks: a member on the far side of a shut gate cannot reach the courier and re-ran a full 2,000-cell
  // request every tick, ahead of a near-side member in the active order, which then saw a spent budget forever
  // (low/stationary: hazmat 246 stood in 'chase' at 2986.7,73.7 for 19 minutes while firefighter 243, 80 m past the
  // quarantine gate, failed each tick). Failed requests wait like the L4 army approach and L1 pedestrian routes do.
  const yieldsFailedRoute = armyApproach || sys.world.scenario === 'L10';
  if (b.pathGrid !== grid) {
    b.pathGrid = grid;
    b.goal = -1;
    b.path.length = 0;
  }
  const districtNav = sys.navigation.grid(e.transform),
    nav =
      sys.wideNav &&
      districtNav === sys.navigation.fallback &&
      e.combat!.radius > wideBodyRadius &&
      sys.world.tick >= (b.wideFallbackUntil ?? 0)
        ? sys.wideNav
        : districtNav,
    heightGoal = sys.world.districts ? heightRouteWaypoint(sys.world.districts, e, target) : undefined;
  target = sys.navigation.target(e.transform, heightGoal ?? target);
  let x = target.x,
    z = target.z;
  // r42-arenas (r41-vqa: 'a brute and a riot zombie stand in chase 5 m from her behind a shop shelf for 180 s'): the wide grid can leave a pocket no
  // wide body path enters. A wide body within 10 m of the courier that has not closed on her in 4 s walks the admission grid for the next 10 s.
  const breachApproach = sys.world.scenario === 'L4' && !!b.scripted && e.archetype === 'infected.alpha';
  if (
    sys.wideNav &&
    nav === sys.wideNav &&
    (breachApproach || Math.hypot(target.x - sys.world.entities.get(1)!.transform.x, target.z - sys.world.entities.get(1)!.transform.z) < 2)
  ) {
    const gap = Math.hypot(e.transform.x - target.x, e.transform.z - target.z),
      mark = b.wideStuck;
    if (gap > 10 || !mark || gap < mark.d - 0.5) b.wideStuck = { d: gap, at: sys.world.tick };
    else if (sys.world.tick - mark.at >= 240 && gap > e.combat!.radius + 1.5) {
      b.wideFallbackUntil = sys.world.tick + 600;
      b.wideStuck = { d: gap, at: sys.world.tick };
      b.path.length = 0;
      b.goal = -1;
    }
  }
  // Only a courier chase can share its flow field; soldier and investigation goals need their own route.
  // A scripted waypoint can differ from the courier's position. Route to
  // that waypoint rather than reading the courier's shared flow field.
  const courierApproach = b.breachApproach === 'inside' && b.pressureTarget?.id === 1 && b.pressureTarget.until > sys.world.tick;
  // The shared flow field is only built on the admission grid; a wide body on `wideNav` would read an empty field and stand still, so it searches.
  const courier = sys.world.entities.get(1)!.transform;
  const sharedGoal = !b.scripted || (courierApproach && Math.hypot(target.x - courier.x, target.z - courier.z) < 2);
  const useFlow =
    nav !== sys.wideNav &&
    !heightGoal &&
    sys.active.length > 20 &&
    !b.roar &&
    !b.specialAttack &&
    sharedGoal &&
    !b.investigate &&
    (courierApproach || (b.heardTargetId ?? 1) <= 1);
  if (!nav.visible(e.transform, target, e.combat!.radius)) {
    // Clear paths steer directly; cell searches are needed only around cover.
    // The nearest cell can lie across a thin doorway wall. Start on a
    // cell reachable from the actual body, including after crowd separation.
    const from = nav.nearestCell(e.transform.x, e.transform.z, e.combat!.radius),
      to0 = nav.nearestCell(x, z, armyApproach ? e.combat!.radius : undefined),
      to = to0 < 0 && nav === sys.wideNav ? nav.nearestCell(x, z) : to0;
    if (!useFlow && b.pathIndex < b.path.length) {
      const cell = b.path[b.pathIndex];
      sys.waypoint.x = nav.x(cell);
      sys.waypoint.z = nav.z(cell);
      // Separation can carry a body past a doorway while its cached route
      // still starts on the other side. Rebuild from the reachable side.
      if (!nav.visible(e.transform, sys.waypoint, e.combat!.radius)) {
        b.path.length = 0;
        b.goal = -1;
      }
    }
    let next = from;
    if (from < 0 && sys.world.scenario === 'L7') {
      // L7-05 (low/complete worst sample, 66.7 %): an Alpha's charge crossed a parked sedan while the hit had lifted its
      // blocker, and ended in the 1.2 m strip between that car and a rear-yard privacy fence. No cell is visible at its
      // 0.55 m radius there, so it stood in 'chase' for minutes. In L7 it walks out to the nearest open cell (the L1
      // brain's pocket escape), then routes normally. Level-scoped: the same global change moved L4 routing (ac99b201).
      const out = nav.escapeCell(e.transform, e.combat!.radius * 0.6, 6, false);
      if (out < 0) return;
      next = out;
    } else if (useFlow) next = nav.flowWaypoint(from, e.transform, e.combat!.radius);
    else {
      const wide = nav === sys.wideNav;
      // A body whose target is not in straight sight and that has not moved 0.3 m in 2 s gets one private route search (it stood
      // behind a crate block for minutes while earlier bodies spent the shared budget each tick: L4 war-waves war-3, armored 322).
      const stall = b.seekStall,
        tick = sys.world.tick;
      if (!stall || Math.hypot(e.transform.x - stall.x, e.transform.z - stall.z) > 0.3)
        b.seekStall = { x: e.transform.x, z: e.transform.z, at: tick };
      else if (tick - stall.at >= 120 && from >= 0 && to >= 0) {
        b.seekStall = { x: e.transform.x, z: e.transform.z, at: tick };
        if (nav.path(from, to, b.path, 4000) || (wide && reachableWideGoal(nav, from, x, z, b.path, 4000))) {
          b.pathIndex = 0;
          b.goal = to;
          delete b.pathRetryAt;
        }
      }
      if (
        (b.goal !== to || b.pathIndex >= b.path.length) &&
        (wide ? sys.wideBudget > 0 : sys.budget > 0) &&
        (!yieldsFailedRoute || sys.world.tick >= (b.pathRetryAt ?? 0))
      ) {
        let found = nav.path(from, to, b.path, wide ? sys.wideBudget : sys.budget);
        if (wide) sys.wideBudget -= nav.expansions;
        else sys.budget -= nav.expansions;
        if (!found && wide) {
          found = reachableWideGoal(nav, from, x, z, b.path, Math.max(sys.wideBudget, 0));
          sys.wideBudget -= nav.expansions;
        }
        b.pathIndex = 0;
        b.goal = to;
        // A distant failed request must yield the shared search budget to
        // later native archetypes, just as pedestrian searches already do.
        if (!found && yieldsFailedRoute) b.pathRetryAt = sys.world.tick + 15;
      }
      if (b.pathIndex < b.path.length) {
        while (b.pathIndex + 1 < b.path.length) {
          const candidate = b.path[b.pathIndex + 1];
          sys.waypoint.x = nav.x(candidate);
          sys.waypoint.z = nav.z(candidate);
          if (!nav.visible(e.transform, sys.waypoint, e.combat!.radius)) break;
          b.pathIndex++;
        }
        next = b.path[b.pathIndex];
        if (Math.hypot(nav.x(next) - e.transform.x, nav.z(next) - e.transform.z) < 0.15) next = b.path[++b.pathIndex] ?? to;
      }
    }
    if (next < 0 || (useFlow && next === from)) return;
    x = nav.x(next);
    z = nav.z(next);
  }
  const dx = x - e.transform.x,
    dz = z - e.transform.z,
    distance = Math.hypot(dx, dz);
  // Scripted staging is a walking waypoint, not a melee target. Applying
  // attack clearance left Alphas outside the director's 1.2 m charge gate.
  const remaining =
    !heightGoal && !(sys.world.scenario === 'L4' && b.scripted) && x === target.x && z === target.z
      ? distance - e.combat!.radius - 0.36
      : distance;
  if (remaining < 0.02) return;
  const speed = Math.min(
    (specialSpeed ?? b.speed) *
      (b.roar && sys.world.tick < b.roar.until
        ? b.roar.speedUntil === undefined || sys.world.tick < b.roar.speedUntil
          ? (b.roar.speedScale ?? 1.25)
          : 1
        : 1),
    remaining * (specialSpeed === undefined ? 2 : 60),
  );
  moveAgent(
    e,
    (dx / distance) * speed,
    (dz / distance) * speed,
    sys.infectedNav,
    sys.world.tick,
    e.combat!.radius,
    specialSpeed !== undefined,
  );
}
