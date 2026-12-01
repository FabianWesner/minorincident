/**
 * Infected steering (wave 3 lane B, P1 move from `ai/infected/routing.ts`): the human brain's `steerHuman`, the
 * archetype brain's `seek`, route requests on the fair path queue (`PathQueue`, one open request per agent, read on a
 * later tick), failed-route back-off, stuck detection and give-up. Kept side by side with `steerRoute` (steer.ts) and the
 * NPC/Mega drivers until the steering flip (F4) merges them into one core with a serializable RouteState.
 * Context (`RoutingContext`): hooks, infectedNav, navigation, paths, rules, wideNav, world; plus what awareness.ts needs.
 */
import { agentRng, keyed } from '../world/AgentKeys';
import { onBeat, phaseOf, sideOf } from '../../core/agent';
import { moveAgent } from '../locomotion/AgentMotion';
import { planSearch, type HumanBrain } from '../ai/Search';
import type { EntitySnapshot } from '../world/types';
import type { NavGrid, PathSearch } from '../ai/NavGrid';
import type { PathLane, PathRequest } from './PathQueue';
import { courierStill, startSearch, type AwarenessContext } from '../ai/infected/awareness';
import { heightRouteWaypoint } from '../ai/infected/routing';
import { ticks } from '../../core/maths';
import type { InfectedSystem } from '../ai/infected/InfectedSystem';
import { dHypot } from '../../core/deterministicMath';
import { seekNav } from './grids';

export type RoutingContext = Pick<InfectedSystem, 'hooks' | 'infectedNav' | 'navigation' | 'paths' | 'rules' | 'wideNav' | 'world'> &
  AwarenessContext;

/** Module-private steering scratch, written before each read. Goals are copied in on entry (`goalScratch`), so a caller's
 * goal object is never written and a path cell can never stand in for the goal mid-call. */
const waypoint = { x: 0, z: 0 };
const ringPoint = { x: 0, z: 0 };
const goalScratch = { x: 0, y: undefined as number | undefined, z: 0 };
const targetScratch = { x: 0, z: 0 };
/** Copy the caller's goal by value into the private scratch. */
function goalOf(goal: { x: number; y?: number; z: number }): { x: number; y?: number; z: number } {
  goalScratch.x = goal.x;
  goalScratch.y = goal.y;
  goalScratch.z = goal.z;
  return goalScratch;
}

/**
 * The body's finished route request, taken off the queue (undefined while one is open or none exists). A request
 * on another grid than the body now stands on is dropped.
 */
function finishedRoute(sys: RoutingContext, e: EntitySnapshot, nav: NavGrid): PathRequest | undefined {
  const owner = keyed(e).key,
    open = sys.paths.get(owner, sys.world.tick);
  if (open && open.nav !== nav) sys.paths.cancel(owner);
  return open && open.nav === nav ? sys.paths.take(owner, sys.world.tick) : undefined;
}
/** True while the body has a request on the queue. */
function routeOpen(sys: RoutingContext, e: EntitySnapshot): boolean {
  return !!sys.paths.get(keyed(e).key, sys.world.tick);
}
function requestRoute(sys: RoutingContext, e: EntitySnapshot, lane: PathLane, nav: NavGrid, from: number, to: number, goal = to): void {
  sys.paths.request(keyed(e).key, lane, nav, from, to, sys.world.tick, goal);
}
/** Adopt a finished request's route (empty when it failed) as the body's path. */
function adoptRoute(e: EntitySnapshot, request: PathRequest): void {
  const b = e.infected!;
  b.path.length = 0;
  for (const cell of request.path) b.path.push(cell);
  b.pathIndex = 0;
  b.goal = request.goal;
}

/** The human brain's move toward `goal`: pocket escape, straight line when visible, else a budgeted A* route. */
export function steerHuman(
  sys: RoutingContext,
  e: EntitySnapshot,
  brain: HumanBrain,
  goalIn: { x: number; z: number },
  speed: number,
  survivor = false,
  pursue = false,
): void {
  const goal = goalOf(goalIn);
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
  if ((brain.escapeUntil ?? 0) > tick && walkOutOfPocket(sys, e, brain, speed)) return;
  const target = sys.navigation.target(e.transform, goal, targetScratch);
  if (onBeat(keyed(e), tick, 6) || brain.directTick < 0 || dHypot(target.x - brain.directX, target.z - brain.directZ) > 1.5) {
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
    if (survivor && courierGoal(sys, goal)) next = nav.flowWaypoint(from, e.transform, radius);
    else {
      if (routeHuman(sys, e, brain, nav, target, survivor)) return;
      next = followHumanPath(sys, e, nav);
    }
    if (next >= 0 && next !== from) {
      x = nav.x(next);
      z = nav.z(next);
    }
  }
  if (!survivor && courierDetour(sys, e, goal, nav, x, z)) {
    x = ringPoint.x;
    z = ringPoint.z;
  }
  const dx = x - e.transform.x,
    dz = z - e.transform.z,
    distance = dHypot(dx, dz);
  const remaining = x === target.x && z === target.z ? distance - (pursue ? radius + 0.36 : 0) : distance;
  if (remaining < 0.02) return;
  const velocity = Math.min(speed, remaining * (pursue && x === target.x && z === target.z ? 60 : 2));
  moveAgent(e, (dx / distance) * velocity, (dz / distance) * velocity, sys.infectedNav, tick);
  if (velocity > 0.5) watchStuck(sys, e, brain);
}

/** Leaving a nav pocket: walk straight to the open cell found outside it, then route normally. True while walking. */
function walkOutOfPocket(sys: RoutingContext, e: EntitySnapshot, brain: HumanBrain, speed: number): boolean {
  const b = e.infected!;
  const ex = brain.escapeX! - e.transform.x,
    ez = brain.escapeZ! - e.transform.z,
    d = dHypot(ex, ez);
  if (d > 0.15) {
    const v = Math.min(Math.max(speed, 1), d * 4);
    moveAgent(e, (ex / d) * v, (ez / d) * v, sys.infectedNav, sys.world.tick);
    return true;
  }
  brain.escapeUntil = 0;
  brain.directTick = -1;
  b.path.length = 0;
  b.goal = -1;
  return false;
}

/** The shared flow field leads to the courier: only a goal at her side may follow it. */
function courierGoal(sys: RoutingContext, goal: { x: number; z: number }): boolean {
  const courier = sys.world.entities.get(1)!.transform;
  return dHypot(goal.x - courier.x, goal.z - courier.z) < 3;
}

/**
 * Adopts a finished route request, and requests a new route when the cached one is stale (one open request per body;
 * a changed goal waits until it finishes). True when the body started a pocket escape.
 */
function routeHuman(
  sys: RoutingContext,
  e: EntitySnapshot,
  brain: HumanBrain,
  nav: NavGrid,
  target: { x: number; z: number },
  survivor: boolean,
): boolean {
  const b = e.infected!,
    tick = sys.world.tick,
    radius = e.combat!.radius;
  const strict = sys.rules.strictHumanRoutes;
  const done = finishedRoute(sys, e, nav);
  if (done) {
    adoptRoute(e, done);
    // A body beside a railing may have to step back to its starting
    // cell before rounding the first corner. A* omits that cell.
    if (done.status === 'found' && strict) b.path.unshift(done.from);
    if (done.status !== 'found' || b.path.length < 2) brain.routeAt = tick + 15;
    if (done.status === 'failed') {
      noRoute(sys, e, brain, nav, survivor, false, done.search);
      if ((brain.escapeUntil ?? 0) > tick) return true;
    }
  }
  const to = nav.nearestCell(target.x, target.z);
  const stale = b.pathIndex >= b.path.length || (b.goal !== to && onBeat(keyed(e), tick, 15));
  if (!(stale && tick >= (brain.routeAt ?? 0)) || routeOpen(sys, e)) return false;
  const start = nav.startCell(e.transform, strict ? radius : radius * 0.6);
  if (start >= 0) {
    requestRoute(sys, e, 'crowd', nav, start, to);
    return false;
  }
  b.path.length = 0;
  b.pathIndex = 0;
  b.goal = to;
  brain.routeAt = tick + 15;
  noRoute(sys, e, brain, nav, survivor, true, null);
  return (brain.escapeUntil ?? 0) > tick;
}

/** Advances past reached path cells (and visible shortcuts two cells ahead); returns the next cell or -1. */
function followHumanPath(sys: RoutingContext, e: EntitySnapshot, nav: NavGrid): number {
  const b = e.infected!,
    tick = sys.world.tick,
    radius = e.combat!.radius;
  while (
    b.pathIndex < b.path.length &&
    dHypot(nav.x(b.path[b.pathIndex]) - e.transform.x, nav.z(b.path[b.pathIndex]) - e.transform.z) < 0.6
  ) {
    const next = b.path[b.pathIndex + 1];
    if (sys.rules.strictHumanRoutes && next !== undefined && !nav.visible(e.transform, { x: nav.x(next), z: nav.z(next) }, radius)) break;
    b.pathIndex++;
  }
  if (onBeat(keyed(e), tick, 3) && b.pathIndex + 2 < b.path.length) {
    waypoint.x = nav.x(b.path[b.pathIndex + 2]);
    waypoint.z = nav.z(b.path[b.pathIndex + 2]);
    if (nav.visible(e.transform, waypoint, radius)) b.pathIndex += 2;
  }
  return b.pathIndex < b.path.length ? b.path[b.pathIndex] : -1;
}

/**
 * Traffic detours around a stopped courier's inner combat rings while the level asks for it. True when it found a side
 * point, left in `ringPoint`.
 */
function courierDetour(
  sys: RoutingContext,
  e: EntitySnapshot,
  goal: { x: number; z: number },
  nav: NavGrid,
  x: number,
  z: number,
): boolean {
  if (!(sys.hooks.contact?.courierRingDetour?.(sys.world) && courierStill(sys))) return false;
  const radius = e.combat!.radius,
    p = sys.world.entities.get(1)!.transform,
    dx = x - e.transform.x,
    dz = z - e.transform.z,
    length = dHypot(dx, dz),
    passM = 2.5 + radius;
  const t = length ? Math.max(0, Math.min(1, ((p.x - e.transform.x) * dx + (p.z - e.transform.z) * dz) / (length * length))) : 0;
  if (
    !(
      length > 0.01 &&
      dHypot(goal.x - p.x, goal.z - p.z) > passM &&
      dHypot(p.x - e.transform.x, p.z - e.transform.z) < 7 &&
      dHypot(e.transform.x + dx * t - p.x, e.transform.z + dz * t - p.z) < passM
    )
  )
    return false;
  const side = Math.sign(dx * (e.transform.z - p.z) - dz * (e.transform.x - p.x)) || sideOf(keyed(e));
  for (let attempt = 0; attempt < 2; attempt++) {
    const sign = attempt ? -side : side;
    ringPoint.x = p.x - (dz / length) * passM * sign;
    ringPoint.z = p.z + (dx / length) * passM * sign;
    if (nav.clear(ringPoint.x, ringPoint.z, radius) && nav.visible(e.transform, ringPoint, radius)) return true;
  }
  return false;
}
/**
 * An infected pressing against a fence (no route, nav pocket) makes no progress. After 1.5 s without
 * progress it gives up: a chased human is ignored for 6 s (search/wander instead), a probe or wander goal is dropped.
 */
export function watchStuck(sys: RoutingContext, e: EntitySnapshot, brain: HumanBrain): void {
  const tick = sys.world.tick;
  if (tick - brain.stuckTick < 45) return;
  if (tick - brain.stuckTick > 90) {
    brain.stuckTick = tick;
    brain.stuckX = e.transform.x;
    brain.stuckZ = e.transform.z;
    brain.stuckCount = 0;
    return;
  } // was standing: fresh window
  const moved = dHypot(e.transform.x - brain.stuckX, e.transform.z - brain.stuckZ);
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
    cell = nav.escapeCell(e.transform, e.combat!.radius, 6, null, 1.5);
  if (cell >= 0) {
    brain.escapeX = nav.x(cell);
    brain.escapeZ = nav.z(cell);
    brain.escapeUntil = tick + 120;
  }
}
/**
 * The current goal has no route (A* exhausted its component, `explored`; or no start cell, `slot`): back off new route
 * requests for ~0.5 s, then walk out of a nav pocket if the body stands in one, or give the goal up
 * (wander/search/attracted pick another; a chase keeps steering straight at the human and `watchStuck` decides).
 */
export function noRoute(
  sys: RoutingContext,
  e: EntitySnapshot,
  brain: HumanBrain,
  nav: NavGrid,
  survivor: boolean,
  slot: boolean,
  explored: PathSearch | null,
): void {
  const tick = sys.world.tick;
  brain.routeAt = tick + 30 + phaseOf(keyed(e), 15);
  if (slot || (explored?.size ?? 0) < 400) {
    // A body pressed against the gap posts still walks out (60 % radius for the reach test).
    const cell = nav.escapeCell(e.transform, e.combat!.radius * 0.6, slot ? 8 : 6, slot ? null : explored);
    if (cell >= 0) {
      brain.escapeX = nav.x(cell);
      brain.escapeZ = nav.z(cell);
      brain.escapeUntil = tick + 120;
      return;
    }
  }
  if (!survivor && brain.mode !== 'chase') giveUp(sys, e, brain);
}
export function giveUp(sys: RoutingContext, e: EntitySnapshot, brain: HumanBrain): void {
  const tick = sys.world.tick;
  e.infected!.path.length = 0;
  e.infected!.goal = -1;
  brain.directTick = -1;
  if (brain.mode === 'chase') {
    brain.ignoreId = brain.targetId;
    brain.ignoreUntil = tick + ticks(6);
    startSearch(sys, e, brain, { x: e.transform.x, z: e.transform.z }, { x: 0, z: 0 });
  } else if (brain.mode === 'search') {
    brain.search.next++;
    brain.search.legTicks = 0;
  } else if (brain.mode === 'attracted') {
    // Blocked short of the sound (e.g. against the alarmed car): search around the source until the attraction ends,
    // as on arrival, rather than a fresh 10-18 s search that could end while the alarm still sounds.
    const plan = brain.search;
    planSearch(
      plan,
      agentRng(e),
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
 * the wall): the wide-walkable cell nearest the goal that the body can actually reach, or -1. */
export function reachableWideCell(nav: NavGrid, from: number, x: number, z: number): number {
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
  return best;
}
/** The archetype brain's move toward `target`: straight when visible, else flow field or a queued A* route. */
export function seek(sys: RoutingContext, e: EntitySnapshot, goalIn: { x: number; y?: number; z: number }, specialSpeed?: number): void {
  const goal = goalOf(goalIn);
  const grid = sys.navigation.district(e.transform),
    b = e.infected!;
  const rules = sys.rules;
  const armyApproach = !!b.armyApproach || (rules.authoredApproach && !!b.breachApproach);
  // Failed route requests back off (army approaches, roadblock levels) so they do not queue a new search every tick.
  const yieldsFailedRoute = armyApproach || rules.yieldsFailedRoutes;
  if (b.pathGrid !== grid) {
    b.pathGrid = grid;
    b.goal = -1;
    b.path.length = 0;
  }
  const nav = seekNav(sys, e),
    heightGoal = sys.world.districts ? heightRouteWaypoint(sys.world.districts, e, goal) : undefined;
  const target = sys.navigation.target(e.transform, heightGoal ?? goal, targetScratch);
  let x = target.x,
    z = target.z;
  watchWideStuck(sys, e, nav, target);
  const useFlow = seekUsesFlow(sys, e, nav, !!heightGoal, target, goal);
  if (!nav.visible(e.transform, target, e.combat!.radius)) {
    const next = seekWaypoint(sys, e, nav, target, useFlow, armyApproach, yieldsFailedRoute);
    if (next === undefined) return;
    x = nav.x(next);
    z = nav.z(next);
  }
  seekMove(sys, e, target, x, z, !!heightGoal, specialSpeed);
}

/**
 * The wide grid can leave pockets no wide path enters: a wide body within 10 m of the courier that has not closed on
 * her in 4 s walks the admission grid for the next 10 s.
 */
function watchWideStuck(sys: RoutingContext, e: EntitySnapshot, nav: NavGrid, target: { x: number; z: number }): void {
  const b = e.infected!;
  const breachApproach = sys.rules.authoredApproach && !!b.scripted && e.archetype === 'infected.alpha';
  if (
    !(
      sys.wideNav &&
      nav === sys.wideNav &&
      (breachApproach || dHypot(target.x - sys.world.entities.get(1)!.transform.x, target.z - sys.world.entities.get(1)!.transform.z) < 2)
    )
  )
    return;
  const gap = dHypot(e.transform.x - target.x, e.transform.z - target.z),
    mark = b.wideStuck;
  if (gap > 10 || !mark || gap < mark.d - 0.5) b.wideStuck = { d: gap, at: sys.world.tick };
  else if (sys.world.tick - mark.at >= 240 && gap > e.combat!.radius + 1.5) {
    b.wideFallbackUntil = sys.world.tick + 600;
    b.wideStuck = { d: gap, at: sys.world.tick };
    b.path.length = 0;
    b.goal = -1;
  }
}

/** Only a courier chase can share its flow field; soldier and investigation goals need their own route. */
function seekUsesFlow(
  sys: RoutingContext,
  e: EntitySnapshot,
  nav: NavGrid,
  heightGoal: boolean,
  target: { x: number; z: number },
  goal: { x: number; z: number },
): boolean {
  const b = e.infected!;
  // A scripted waypoint away from the courier routes on its own.
  const courierApproach = b.breachApproach === 'inside' && b.pressureTarget?.id === 1 && b.pressureTarget.until > sys.world.tick;
  // The shared flow field is only built on the admission grid; a wide body on `wideNav` would read an empty field and stand still, so it searches.
  const courier = sys.world.entities.get(1)!.transform;
  const sharedGoal = !b.scripted || (courierApproach && dHypot(target.x - courier.x, target.z - courier.z) < 2);
  // The field leads to the courier: only a goal at her side (her body or a pack slot) may follow it.
  const atCourier = dHypot(goal.x - courier.x, goal.z - courier.z) < 3;
  return (
    nav !== sys.wideNav &&
    !heightGoal &&
    !b.roar &&
    !b.specialAttack &&
    sharedGoal &&
    atCourier &&
    !b.investigate &&
    (courierApproach || (b.heardTargetId ?? 1) <= 1)
  );
}

/** Around cover, the next cell to walk to (searched from a cell reachable from the actual body); undefined stands still. */
function seekWaypoint(
  sys: RoutingContext,
  e: EntitySnapshot,
  nav: NavGrid,
  target: { x: number; z: number },
  useFlow: boolean,
  armyApproach: boolean,
  yieldsFailedRoute: boolean,
): number | undefined {
  const b = e.infected!;
  const from = nav.nearestCell(e.transform.x, e.transform.z, e.combat!.radius),
    to0 = nav.nearestCell(target.x, target.z, armyApproach ? e.combat!.radius : undefined),
    to = to0 < 0 && nav === sys.wideNav ? nav.nearestCell(target.x, target.z) : to0;
  if (!useFlow && b.pathIndex < b.path.length) {
    const cell = b.path[b.pathIndex];
    waypoint.x = nav.x(cell);
    waypoint.z = nav.z(cell);
    // Separation can carry a body past a doorway while its cached route
    // still starts on the other side. Rebuild from the reachable side; keep walking the old route until the new one
    // arrives (a body in the wall margin sees no cell, and dropping the route each tick would stand it still).
    if (!nav.visible(e.transform, waypoint, e.combat!.radius)) b.goal = -1;
  }
  let next = from;
  if (from < 0 && sys.rules.pocketEscape) {
    // A body with no visible cell (a nav pocket) walks out to the nearest open cell, then routes normally.
    const out = nav.escapeCell(e.transform, e.combat!.radius * 0.6, 6, null);
    if (out < 0) return undefined;
    next = out;
  } else if (useFlow) next = nav.flowWaypoint(from, e.transform, e.combat!.radius);
  else next = seekRoute(sys, e, nav, from, to, target, yieldsFailedRoute) ?? next;
  if (next < 0 || (useFlow && next === from)) return undefined;
  return next;
}

/** Route search and path following for one body; returns the next path cell, or undefined without a route. */
function seekRoute(
  sys: RoutingContext,
  e: EntitySnapshot,
  nav: NavGrid,
  from: number,
  to: number,
  target: { x: number; z: number },
  yieldsFailedRoute: boolean,
): number | undefined {
  const b = e.infected!,
    wide = nav === sys.wideNav,
    tick = sys.world.tick;
  const done = finishedRoute(sys, e, nav);
  if (done?.status === 'found') {
    adoptRoute(e, done);
    delete b.pathRetryAt;
  } else if (done) {
    // A wide body whose goal is walled off routes to the reachable wide cell nearest the goal instead.
    const stand = wide && done.to === done.goal ? reachableWideCell(nav, done.from, target.x, target.z) : -1;
    if (stand >= 0) requestRoute(sys, e, 'wide', nav, done.from, stand, done.goal);
    else {
      adoptRoute(e, done);
      // A distant failed request must not queue a new search every tick, just as pedestrian searches back off.
      if (yieldsFailedRoute) b.pathRetryAt = tick + 15;
    }
  }
  if ((b.goal !== to || b.pathIndex >= b.path.length) && !routeOpen(sys, e) && (!yieldsFailedRoute || tick >= (b.pathRetryAt ?? 0)))
    requestRoute(sys, e, wide ? 'wide' : 'crowd', nav, from, to);
  if (b.pathIndex >= b.path.length) return undefined;
  while (b.pathIndex + 1 < b.path.length) {
    const candidate = b.path[b.pathIndex + 1];
    waypoint.x = nav.x(candidate);
    waypoint.z = nav.z(candidate);
    if (!nav.visible(e.transform, waypoint, e.combat!.radius)) break;
    b.pathIndex++;
  }
  const next = b.path[b.pathIndex];
  if (dHypot(nav.x(next) - e.transform.x, nav.z(next) - e.transform.z) < 0.15) return b.path[++b.pathIndex] ?? to;
  return next;
}

/** Moves toward (x, z) at the brain's (or the special move's) speed, stopping at attack clearance from a direct target. */
function seekMove(
  sys: RoutingContext,
  e: EntitySnapshot,
  target: { x: number; z: number },
  x: number,
  z: number,
  heightGoal: boolean,
  specialSpeed: number | undefined,
): void {
  const b = e.infected!;
  const dx = x - e.transform.x,
    dz = z - e.transform.z,
    distance = dHypot(dx, dz);
  // Scripted staging is a walking waypoint, not a melee target. Applying
  // attack clearance left Alphas outside the director's 1.2 m charge gate.
  const remaining =
    !heightGoal && !(sys.rules.authoredApproach && b.scripted) && x === target.x && z === target.z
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
