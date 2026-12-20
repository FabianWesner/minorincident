/**
 * Steering core: `steer` is the one move-to-target step every walking actor takes (infected human and archetype brains,
 * followers/companion/allies/civilians through `Npcs.move`, the Mega Alpha's detailed and coarse travel). Per call it
 * walks an open pocket escape, else looks for the goal in straight view, else takes the shared courier flow field, else
 * a grid route (queued on the fair `PathQueue`, or an immediate bounded solve), follows the route with a sampled
 * look-ahead, brakes on arrival and samples the one stall detector (the caller's window, or the pinned window while the
 * solid registry rolls the body's steps back against a solid corpse). Route memory is the actor's `RouteState`
 * (route.ts); stuck handling is the Unstick service (Unstick.ts). Callers keep only *what* to walk to and the body's
 * motor (`move`). `steerRoute` is the bounded grid-route primitive behind it, also used by the bots and playtest tools.
 */
import { feetPlanted } from '../body/motion';
import { dHypot } from '../../core/deterministicMath';
import { onBeat } from '../../core/agent';
import { PathSearch, restorePathSearch, snapshotPathSearch } from '../nav/SearchState';
import { type NavGrid } from '../nav/NavGrid';
import { componentLabels } from '../nav/gridQueries';
import type { EntitySnapshot } from '../world/types';
import type { SimWorld } from '../root/SimWorld';
import { keyed } from '../world/AgentKeys';
import type { PathLane, PathRequest } from '../nav/PathQueue';
import { backingOff, dropPath, restartStall, watchStall, type RouteState, type StallWindow } from './route';
import { retryAt, tryEscape, type UnstickPolicy } from './Unstick';

type Point = { x: number; z: number };

/** Route search on the fair path queue (crowds): read on a later tick. `nearest`: an unreachable goal routes to the
 * reachable cell nearest it. `goalRadius`: clearance of the goal cell. */
export interface QueuedSolve {
  lane: PathLane;
  goalRadius?: number;
  nearest?: boolean;
}
/** Immediate bounded A* (followers, companion, the Mega): `budget` expansions, resumed across calls. */
export interface ImmediateSolve {
  budget: number;
  /** Authored long orders may retain their frontier across more small slices. */
  pendingTicks?: number;
}

export interface SteerOptions {
  /** Grid to route on (`navFor`, or the caller's own). */
  nav: NavGrid;
  speed: number;
  /** Body radius: line tests, start cell and the melee stop. */
  radius: number;
  /** The body's motor: apply velocity (m/s). */
  move: (vx: number, vz: number) => void;
  /** Arrive within this distance of the goal. */
  stop?: number;
  /** Brake gain: speed <= remaining distance × gain. */
  gain: number;
  /** A goal in straight view is a melee target: stop radius + 0.36 short and arrive within one tick. */
  melee?: boolean;
  /** Also brake at every turn: speed <= waypoint distance × this gain (never on a melee approach). Without it a body with inertia overshoots a narrow doorway. */
  waypointBrake?: number;
  solve: QueuedSolve | ImmediateSolve;
  /** District index: a changed district drops the cached route. */
  grid?: number;
  /** Re-test straight view only every this many ticks (on the agent's beat) or when the goal moved 1.5 m (crowds). */
  directEvery?: number;
  /** The shared courier flow field when the goal is not in straight view: `only` (a crowd chasing the courier: stand
   * when the field gives no step, never search), `first` (far followers: search when the field gives no step). */
  flow?: 'only' | 'first';
  /** First route search clearance (falls back to `radius`). */
  routeRadius?: number;
  /** Path look-ahead window in cells (default 40). */
  lookAhead?: number;
  /** A path cell counts as reached within this distance (default 0.12 m). */
  reach?: number;
  /** Transform of the chosen waypoint (the courier ring detour): a side point, or null to keep it. */
  detour?: (x: number, z: number) => Point | null;
  /** Stall detection; on a fire Unstick walks the body out (`no-progress`) and the result is 'stuck'. Without it a body
   * pinned against a solid corpse still stalls (`pinnedStall`); `null`: the caller runs its own stall detector (the Mega). */
  stall?: StallWindow | null;
  unstick: UnstickPolicy;
}

/**
 * `moving`/`escaping`: the body moved; `arrived`: within the stop distance; `waiting`: no step this tick (a route is
 * being searched); `no-route`: no route and no way out (back-off running); `stuck`: the stall detector fired.
 */
export type SteerResult = 'moving' | 'arrived' | 'waiting' | 'escaping' | 'no-route' | 'stuck';

/** Module-private scratch, written before each read; callers pass goals by value. */
const goal = { x: 0, z: 0 };
const waypoint = { x: 0, z: 0 };
const probe = { x: 0, z: 0 };
/** Stall window of a body pinned against a solid corpse (`SolidRegistry.pinned`) when the caller has none: two 0.5 s windows
 * with under 0.2 m of travel. */
const pinnedStall: StallWindow = { mode: 'moved', ticks: 30, minM: 0.2, strikes: 2 };
/** Same-goal tolerance (Manhattan) of the immediate solve's back-off: formation slots move every tick. */
const immediateSameGoalM = 0.25;
/** Ticks (one call each) an immediate search may stay pending before it counts as failed. A failed pending search backs
 * off once per call it spent, so a hopeless search costs no more budgets over time than one failed call per back-off. */
const pendingMaxTicks = 4;
/** A failed search that explored fewer cells than this ended in a pocket the body may fit out of. */
const pocketCells = 400;
/** A pending search keeps its goal cell while the goal stays within this distance (m) of it (a moving formation slot). */
const pendingGoalM = 2;

export function steer(world: SimWorld, e: EntitySnapshot, route: RouteState, gx: number, gz: number, o: SteerOptions): SteerResult {
  const tick = world.tick,
    p = e.transform;
  // Recovery is an intentional stop. A blocked move would otherwise trigger a
  // walk-out and make the chaser ignore its target before it could stand.
  if (feetPlanted(e, tick)) {
    delete route.stall;
    return 'waiting';
  }
  if (o.grid !== undefined && route.grid !== o.grid) {
    route.grid = o.grid;
    dropPath(route);
  }
  let speed = o.speed,
    stop = o.stop ?? 0,
    gain = o.gain,
    escaping = false;
  const escape = route.escape;
  if (escape) {
    if (tick < escape.until && dHypot(escape.x - p.x, escape.z - p.z) > 0.15) {
      escaping = true;
      if (escape.free) return freeStep(e, escape, o.speed);
      gx = escape.x;
      gz = escape.z;
      speed = Math.max(speed, 1);
      stop = 0.15;
      gain = 4;
    } else {
      delete route.escape;
      dropPath(route);
    }
  }
  goal.x = gx;
  goal.z = gz;
  const distance = dHypot(gx - p.x, gz - p.z);
  if (distance <= stop) {
    restartStall(route, p, tick);
    return 'arrived';
  }
  // A walk-out is a checked straight leg at the walk-out radius. Where the full body has no cell to start a route from, planning
  // it again would find the same walk-out every tick and never take a step.
  if (escaping && o.nav.startCell(p, o.radius) < 0) {
    waypoint.x = gx;
    waypoint.z = gz;
  } else {
    const picked = escaping
      ? pickWaypoint(world, e, route, { ...o, flow: undefined, detour: undefined })
      : pickWaypoint(world, e, route, o);
    if (picked !== 'ok') return picked;
  }
  let direct = waypoint.x === gx && waypoint.z === gz;
  if (!escaping && o.detour) {
    const side = o.detour(waypoint.x, waypoint.z);
    if (side) {
      waypoint.x = side.x;
      waypoint.z = side.z;
      direct = false;
    }
  }
  const melee = direct && !escaping && !!o.melee,
    remaining = distance - stop - (melee ? o.radius + 0.36 : 0);
  if (remaining < 0.02) {
    restartStall(route, p, tick);
    // A walk-out ends where it arrives: the next call steers to the real goal again.
    if (escaping) {
      delete route.escape;
      dropPath(route);
    }
    return 'arrived';
  }
  const dx = waypoint.x - p.x,
    dz = waypoint.z - p.z,
    toWaypoint = dHypot(dx, dz);
  if (toWaypoint < 0.01) return 'moving';
  const velocity = Math.min(speed, remaining * (melee ? 60 : gain), o.waypointBrake && !melee ? toWaypoint * o.waypointBrake : Infinity);
  o.move((dx / toWaypoint) * velocity, (dz / toWaypoint) * velocity);
  if (escaping) return 'escaping';
  // A body walking a grid route whose steps the solid registry keeps rolling back against a solid corpse (no grid knows
  // it) stalls like any other: the caller's window, else the pinned one. A body pressing toward a goal in straight view
  // (a fight at the corpse) is at the front, not lost.
  const window = o.stall === undefined && !direct && world.solids.pinned(e.id) ? pinnedStall : o.stall;
  if (window && velocity > 0.5 && watchStall(route, p, goal, tick, window)) {
    dropPath(route);
    // Out of the stalled spot with the full body (a pocket walk-out may use a fraction of it), preferring an exit from
    // which the waypoint lies past the solid.
    const out = tryEscape(world, e, o.nav, 'no-progress', { radius: o.radius, onward: { x: waypoint.x, z: waypoint.z } });
    if (out) route.escape = { x: out.x, z: out.z, until: tick + 120 };
    return 'stuck';
  }
  return 'moving';
}

/** A body inside a solid steps straight toward clear ground at its speed, without the nav clamp. */
function freeStep(e: EntitySnapshot, to: Point, speed: number): SteerResult {
  const t = e.transform,
    dx = to.x - t.x,
    dz = to.z - t.z,
    d = dHypot(dx, dz),
    step = Math.min(d, speed / 60);
  t.x += (dx / d) * step;
  t.z += (dz / d) * step;
  return 'escaping';
}

/** Choose this call's waypoint (into `waypoint`): straight at the goal, along the flow field, or along a grid route. */
function pickWaypoint(world: SimWorld, e: EntitySnapshot, route: RouteState, o: SteerOptions): 'ok' | SteerResult {
  const p = e.transform,
    nav = o.nav,
    tick = world.tick,
    immediate = 'budget' in o.solve;
  // An immediate solve skips the straight sweep to far goals (a 100 m line test per agent per tick); its route covers them.
  const far = immediate && Number.isFinite((o.solve as ImmediateSolve).budget) && Math.abs(goal.x - p.x) + Math.abs(goal.z - p.z) > 30;
  if (!far && seesGoal(route, e, nav, o.radius, tick, o.directEvery)) {
    // Keep the visibility cache just computed by seesGoal; a full route reset would discard it.
    route.path.length = 0;
    route.goal = -1;
    delete route.pending;
    waypoint.x = goal.x;
    waypoint.z = goal.z;
    return 'ok';
  }
  if (o.flow) {
    const from = nav.startCell(p, o.radius),
      next = from < 0 ? -1 : nav.flowWaypoint(from, p, o.radius);
    if (next >= 0 && next !== from) {
      waypoint.x = nav.x(next);
      waypoint.z = nav.z(next);
      return 'ok';
    }
    if (o.flow === 'only') return 'waiting';
  }
  return immediate ? solveImmediate(world, e, route, o) : solveQueued(world, e, route, o);
}

/** Straight view of the goal, cached per `every` ticks on the agent's beat (re-tested when the goal moved 1.5 m). */
function seesGoal(route: RouteState, e: EntitySnapshot, nav: NavGrid, radius: number, tick: number, every?: number): boolean {
  if (!every) return nav.visible(e.transform, goal, radius);
  const d = route.direct;
  if (d && d.tick <= tick && !onBeat(keyed(e), tick, every) && dHypot(goal.x - d.x, goal.z - d.z) <= 1.5) return d.visible;
  const visible = nav.visible(e.transform, goal, radius);
  route.direct = { tick, x: goal.x, z: goal.z, visible };
  return visible;
}

/** Record a failed search toward the goal; immediate solves back off at the cap at once. */
function strike(route: RouteState, e: EntitySnapshot, tick: number, capAtOnce: boolean): void {
  const r = route.retry,
    strikes = r ? r.strikes + 1 : 0;
  route.retry = {
    x: goal.x,
    z: goal.z,
    until: retryAt(e, tick, capAtOnce ? 2 : strikes),
    strikes,
    since: r?.since ?? tick,
  };
}

/** Walk out of the spot the body cannot route from. 'escaping' when a way out was found (walked from the next tick). */
function escapeFrom(
  world: SimWorld,
  e: EntitySnapshot,
  route: RouteState,
  o: SteerOptions,
  reason: 'no-cell' | 'no-route',
  explored: PathSearch | null,
): SteerResult {
  const out = tryEscape(world, e, o.nav, reason, {
    radius: o.unstick.radius,
    explored,
    sweptToward: o.unstick.sweptStep ? goal : undefined,
  });
  if (!out) return 'no-route';
  route.escape = { x: out.x, z: out.z, until: world.tick + 120 };
  return 'escaping';
}

/** Crowd routes on the fair path queue: adopt a finished request, request a new one when the cached route is stale. */
function solveQueued(world: SimWorld, e: EntitySnapshot, route: RouteState, o: SteerOptions): 'ok' | SteerResult {
  const s = o.solve as QueuedSolve,
    nav = o.nav,
    p = e.transform,
    tick = world.tick,
    paths = world.systems.infected!.paths,
    owner = keyed(e).key;
  const open = paths.get(owner, tick);
  if (open && open.nav !== nav) paths.cancel(owner);
  const done = open && open.nav === nav ? paths.take(owner, tick) : undefined;
  if (done) {
    // A goal walled off from the body (a wide body's goal in the barrier clearance strip) routes to the reachable cell nearest it.
    const stand =
      done.status === 'failed' && s.nearest && done.to === done.goal ? nearestReachableCell(nav, done.from, goal.x, goal.z) : -1;
    if (stand >= 0) paths.request(owner, s.lane, nav, done.from, stand, tick, done.goal);
    else {
      adopt(route, done);
      if (done.status === 'found') delete route.retry;
      else {
        strike(route, e, tick, false);
        // A small explored component is a pocket (fence gap, porch alley): walk out of it.
        if (done.search.size < pocketCells) return escapeFrom(world, e, route, o, 'no-route', done.search);
        return 'no-route';
      }
    }
  }
  const to = nav.nearestCell(goal.x, goal.z, s.goalRadius);
  if (route.pathIndex < route.path.length) {
    // Separation can carry a body past a doorway while its cached route still starts on the other side: search again
    // from the reachable side, and keep walking the old route until the new one arrives.
    probe.x = nav.x(route.path[route.pathIndex]);
    probe.z = nav.z(route.path[route.pathIndex]);
    if (!nav.visible(p, probe, o.radius)) route.goal = -1;
  }
  const stale = route.pathIndex >= route.path.length || route.goal === -1 || (route.goal !== to && onBeat(keyed(e), tick, 15));
  if (stale && !paths.get(owner, tick) && !backingOff(route, tick, goal.x, goal.z, Infinity)) {
    const start = nav.startCell(p, o.radius);
    if (start < 0) {
      // No cell in straight reach (a slot narrower than the baked clearance): walk out or back off.
      dropPath(route);
      if (escapeFrom(world, e, route, o, 'no-cell', null) === 'escaping') return 'escaping';
      strike(route, e, tick, false);
    } else {
      // A goal in another component of the grid (behind a wall, inside a sealed building) would make the A* exhaust the
      // whole reachable region over hundreds of ticks of the shared lane budget: route to the reachable cell nearest it.
      // A small start component is a pocket (porch alley, shop room behind a narrow exit): the plain A* fails fast there and
      // its small search starts the pocket escape above.
      const parts = to >= 0 ? componentLabels(nav, tick) : undefined,
        labels = parts?.labels;
      if (labels && labels[start] !== labels[to] && parts!.sizes[labels[start]] >= pocketCells) {
        const stand = nearestInComponent(nav, labels, labels[start], goal.x, goal.z);
        if (stand >= 0 && stand !== start) paths.request(owner, s.lane, nav, start, stand, tick, to);
        else {
          dropPath(route);
          strike(route, e, tick, false);
          return 'no-route';
        }
      } else paths.request(owner, s.lane, nav, start, to, tick);
    }
  }
  if (route.pathIndex >= route.path.length) return 'waiting';
  if (!followPath(nav, p, route, o.radius, waypoint, 1600, o.lookAhead ?? 40, o.reach)) {
    route.goal = -1;
    const cell = route.path[Math.min(route.pathIndex, route.path.length - 1)];
    waypoint.x = nav.x(cell);
    waypoint.z = nav.z(cell);
  }
  return 'ok';
}

/** Adopt a finished request's route (empty when it failed); the visible start cell leads so the first corner is rounded. */
function adopt(route: RouteState, request: PathRequest): void {
  route.path.length = 0;
  if (request.status === 'found') {
    route.path.push(request.from);
    for (const cell of request.path) route.path.push(cell);
  }
  route.pathIndex = 0;
  route.hold = 0;
  route.goal = request.goal;
}

/** Followers, companion and the Mega: an immediate bounded solve, with the one back-off and the companion trail walk. A
 * search that used up its budget is pending (`RouteState.pending`): no strike, the body keeps walking its old route (or
 * waits), and the next call resumes it. Only an exhausted search, or one pending for `pendingMaxTicks`, is a failure. */
function solveImmediate(world: SimWorld, e: EntitySnapshot, route: RouteState, o: SteerOptions): 'ok' | SteerResult {
  const s = o.solve as ImmediateSolve,
    nav = o.nav,
    p = e.transform,
    tick = world.tick;
  if (nav.startCell(p, o.radius) < 0) {
    // Rounded bodies can enter an alley narrower than the grid's clearance. Walk out; never teleport.
    if (backingOff(route, tick, goal.x, goal.z, Infinity)) return 'no-route';
    strike(route, e, tick, true);
    return escapeFrom(world, e, route, o, 'no-cell', null);
  }
  const pendingTicks = s.pendingTicks ?? pendingMaxTicks,
    since = route.pending?.since,
    expired = since !== undefined && tick - since >= pendingTicks;
  if (expired) delete route.pending;
  const waiting = !expired && backingOff(route, tick, goal.x, goal.z, immediateSameGoalM);
  let step: RouteStep = 'none';
  if (!waiting && !expired) {
    step = routeStep(nav, p, goal, route, o.routeRadius ?? o.radius, waypoint, s.budget, false, o.lookAhead, tick);
    if (o.routeRadius !== undefined && o.routeRadius !== o.radius) {
      const held = step === 'ok' && wideHeldAtNode(nav, p, route, o, waypoint);
      // The own-radius pass re-runs the look-ahead (not the wide pass's straight-segment hold).
      if (held) route.hold = 0;
      if (step === 'none' || held) step = routeStep(nav, p, goal, route, o.radius, waypoint, s.budget, false, o.lookAhead, tick);
    }
  }
  if (step === 'ok') {
    delete route.retry;
    return 'ok';
  }
  if (step === 'pending') return 'waiting';
  if (!waiting) {
    strike(route, e, tick, true);
    const r = route.retry!;
    if (since !== undefined) r.until = tick + (r.until - tick) * Math.min(pendingTicks, tick - since + 1);
  }
  // A body cut off on a grid pocket the body itself fits out of walks its leader's trail after 2 s without a route.
  if (o.unstick.trail && tick - route.retry!.since < 120) return 'no-route';
  const trail = o.unstick.trail?.();
  if (!trail) {
    // A small explored component is a pocket, as for the crowd (`solveQueued`): walk out of it.
    const failed = routeSearches.get(route)?.search;
    return !waiting && failed?.state === 'failed' && failed.size < pocketCells
      ? escapeFrom(world, e, route, o, 'no-route', failed)
      : 'no-route';
  }
  waypoint.x = trail.x;
  waypoint.z = trail.z;
  return 'ok';
}

/**
 * The wide route clearance holds the body at its current path node: the waypoint is that node and the next node is out of
 * straight view at the wide radius but in view at the body's own radius (a courier-width gap the wide body cannot see
 * through). Walking on at the wide radius would re-aim at the same node after every re-plan and orbit it under the
 * companion's acceleration limit (seen at a narrow gate, ~11 s per run); the caller steps at the own radius.
 */
function wideHeldAtNode(nav: NavGrid, p: Point, route: RouteState, o: SteerOptions, aim: Readonly<Point>): boolean {
  const i = route.pathIndex,
    node = route.path[i],
    next = route.path[i + 1];
  if (node === undefined || next === undefined || aim.x !== nav.x(node) || aim.z !== nav.z(node)) return false;
  const ahead = { x: nav.x(next), z: nav.z(next) };
  return !nav.visible(p, ahead, o.routeRadius!) && nav.visible(p, ahead, o.radius);
}

/** A goal walled off from the body: the reachable cell nearest it (within 8 m), or -1. */
export function nearestReachableCell(nav: NavGrid, from: number, x: number, z: number, flood = nav.reachableFrom(from)): number {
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

/** Half-widths (m) of the squares `nearestInComponent` searches, nearest first. */
const standInReach = [8, 32];
/** The cell of component `label` nearest (x, z), searched in growing squares up to 32 m out; -1 when none. */
export function nearestInComponent(nav: NavGrid, labels: Int32Array, label: number, x: number, z: number): number {
  for (const half of standInReach) {
    const steps = Math.round(half / nav.cellSize);
    let best = -1,
      bestD = Infinity;
    for (let dz = -steps; dz <= steps; dz++)
      for (let dx = -steps; dx <= steps; dx++) {
        const c = nav.cell(x + dx * nav.cellSize, z + dz * nav.cellSize);
        if (c < 0 || labels[c] !== label) continue;
        const d = (nav.x(c) - x) ** 2 + (nav.z(c) - z) ** 2;
        if (d < bestD || (d === bestD && c < best)) {
          bestD = d;
          best = c;
        }
      }
    if (best >= 0) return best;
  }
  return -1;
}

/** Coarse look-ahead offsets (path nodes) for budgeted path following. */
const lookAheadSamples = [40, 30, 22, 15, 10, 6, 3, 1, 0];

/** Each route's own A* frontier on its grid: a budgeted search longer than one call resumes on the next (same start,
 * goal, grid). */
const routeSearches = new WeakMap<object, { nav: NavGrid; search: PathSearch }>();
/** Scratch the searches write their route into (a pending search keeps the old cached route walkable). */
const searched: number[] = [];

/** Copies live frontiers into cloned checkpoint routes without changing uninterrupted route snapshots. */
export function captureRouteSearches(live: unknown, saved: unknown): void {
  if (!live || !saved || typeof live !== 'object' || typeof saved !== 'object') return;
  const own = routeSearches.get(live);
  if (own) {
    const route = saved as RouteState;
    if (route.pending) route.pending.search = snapshotPathSearch(own.nav.checkpointSearch(own.search));
    return;
  }
  for (const key of Object.keys(live))
    captureRouteSearches((live as Record<string, unknown>)[key], (saved as Record<string, unknown>)[key]);
}

function routeSearch(nav: NavGrid, route: RouteState, from: number, to: number, budget: number): 'found' | 'failed' | 'partial' {
  let own = routeSearches.get(route);
  if (!own || own.nav !== nav) {
    routeSearches.set(route, (own = { nav, search: restorePathSearch(route.pending?.search) }));
    // The restored checkpoint rebuilt the same topology under the live grid revision.
    if (route.pending?.search) own.search.revision = nav.revision;
    if (route.pending) delete route.pending.search;
  }
  return nav.search(own.search, from, to, budget, searched);
}

/**
 * Follow a cached route: advance past reached cells, then cut corners to the farthest node in straight view within
 * `window` cells (finite budget: sampled and bisected, re-run every fourth tick; infinite: exact scan). Writes the
 * waypoint into `out`; false when no node of the window is in view.
 */
function followPath(
  nav: NavGrid,
  position: Point,
  route: { path: number[]; pathIndex: number; hold?: number },
  radius: number,
  out: Point,
  budget: number,
  window: number,
  reach = 0.12,
): boolean {
  while (
    route.pathIndex < route.path.length &&
    dHypot(position.x - nav.x(route.path[route.pathIndex]), position.z - nav.z(route.path[route.pathIndex])) < reach
  ) {
    const next = route.path[route.pathIndex + 1];
    if (next !== undefined && !nav.visible(position, { x: nav.x(next), z: nav.z(next) }, radius)) break;
    route.pathIndex++;
  }
  if (Number.isFinite(budget)) {
    // Walking the straight segment toward the chosen node keeps it visible.
    if (route.hold && route.pathIndex < route.path.length) {
      route.hold--;
      out.x = nav.x(route.path[route.pathIndex]);
      out.z = nav.z(route.path[route.pathIndex]);
      return true;
    }
    const last = route.path.length - 1;
    let above = Math.min(last, route.pathIndex + window) + 1;
    for (const k of lookAheadSamples) {
      const i = Math.min(last, route.pathIndex + k);
      if (i >= above) continue;
      out.x = nav.x(route.path[i]);
      out.z = nav.z(route.path[i]);
      if (nav.visible(position, out, radius)) {
        // Bisect between the visible sample and the blocked one above it: corners cut nearly as tightly as an exact scan.
        let lo = i,
          hi = above;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          out.x = nav.x(route.path[mid]);
          out.z = nav.z(route.path[mid]);
          if (nav.visible(position, out, radius)) lo = mid;
          else hi = mid;
        }
        out.x = nav.x(route.path[lo]);
        out.z = nav.z(route.path[lo]);
        route.pathIndex = lo;
        route.hold = 3;
        return true;
      }
      above = i;
    }
    return false;
  }
  for (let i = Math.min(route.path.length - 1, route.pathIndex + window); i >= route.pathIndex; i--) {
    out.x = nav.x(route.path[i]);
    out.z = nav.z(route.path[i]);
    if (nav.visible(position, out, radius)) {
      route.pathIndex = i;
      return true;
    }
  }
  return false;
}

/**
 * Bounded grid route toward `target`: the target itself when in straight view, else a string-pulled A* route
 * (searched from the nearest visible cell, resumed across calls within `budget`). `nearest`: an unreachable target
 * (a click into a fenced yard) routes to the reachable cell closest to it. Writes the next waypoint into `waypoint`;
 * false when there is no route. Used by `steer` (immediate solves), the bots and the playtest tools.
 */
export function steerRoute(
  nav: NavGrid,
  position: Point,
  target: Point,
  route: { path: number[]; goal: number; pathIndex: number; hold?: number },
  radius: number,
  waypoint: Point,
  budget = 1600,
  nearest = false,
  lookAheadCells = 40,
): boolean {
  return routeStep(nav, position, target, route, radius, waypoint, budget, nearest, lookAheadCells) === 'ok';
}

/** `ok`: a waypoint was written; `pending`: the search is still running (`steer` only) and there is no old route to walk;
 * `none`: no route. */
type RouteStep = 'ok' | 'pending' | 'none';
type Routed = { path: number[]; goal: number; pathIndex: number; hold?: number; pending?: RouteState['pending'] };

/** `steerRoute` with pending searches: given `tick` (steer), an unfinished search is kept in `route.pending` and resumed
 * from its anchor cell; meanwhile the old cached route stays walkable. */
function routeStep(
  nav: NavGrid,
  position: Point,
  target: Point,
  route: Routed,
  radius: number,
  waypoint: Point,
  budget: number,
  nearest: boolean,
  lookAheadCells = 40,
  tick?: number,
): RouteStep {
  if (nearest && nav.hasPlayerMask)
    return routeStep(nav.forPlayer(radius), position, target, route, radius, waypoint, budget, nearest, lookAheadCells, tick);
  if (nearest && nav.playerRouteBounds) {
    const b = nav.playerRouteBounds,
      margin = Math.max(radius, nav.clearance);
    target = {
      x: Math.max(b.x0 + margin, Math.min(b.x1 - margin, target.x)),
      z: Math.max(b.z0 + margin, Math.min(b.z1 - margin, target.z)),
    };
  }
  const far = Number.isFinite(budget) && Math.abs(target.x - position.x) + Math.abs(target.z - position.z) > 30;
  if (!far && nav.visible(position, target, radius)) {
    route.path.length = 0;
    route.goal = -1;
    delete route.pending;
    waypoint.x = target.x;
    waypoint.z = target.z;
    return 'ok';
  }
  const to = nav.nearestCell(target.x, target.z, radius);
  // In steer (tick given) a goal cell that moved within pendingGoalM keeps the cached route (a moving formation slot).
  const kept = to === route.goal || (tick !== undefined && sameGoal(nav, to, route.goal));
  if (!kept || route.pathIndex >= route.path.length) {
    const result = nearest
      ? reachRoute(nav, position, target, route, radius, budget)
      : searchRoute(nav, position, route, to, radius, budget, tick);
    // While the new route is searched the body walks the old one, if any.
    if (result === 'pending')
      return route.pathIndex < route.path.length && followPath(nav, position, route, radius, waypoint, budget, lookAheadCells)
        ? 'ok'
        : 'pending';
    if (result === 'none') {
      route.path.length = 0;
      return 'none';
    }
  }
  if (followPath(nav, position, route, radius, waypoint, budget, lookAheadCells)) return 'ok';
  route.goal = -1;
  return 'none';
}

/** Goal cells a and b (both valid) lie within pendingGoalM of each other. */
function sameGoal(nav: NavGrid, a: number, b: number): boolean {
  return a >= 0 && b >= 0 && dHypot(nav.x(a) - nav.x(b), nav.z(a) - nav.z(b)) <= pendingGoalM;
}

/** Install a found route (the cells after `from`): the visible start cell leads so the first corner is rounded. */
function install(route: Routed, from: number, cells: number[], goalCell: number): void {
  route.path.length = 0;
  if (from >= 0) route.path.push(from);
  for (const cell of cells) route.path.push(cell);
  route.goal = goalCell;
  route.pathIndex = 0;
  route.hold = 0;
}

/** The `nearest` route (player clicks): toward the reachable cell closest to `target`. */
function reachRoute(nav: NavGrid, position: Point, target: Point, route: Routed, radius: number, budget: number): 'found' | 'none' {
  const from = nav.startCell(position, radius);
  if (!nav.reachPath(from, target, searched, budget)) return 'none';
  install(route, from, searched, nav.nearestCell(target.x, target.z, radius));
  return 'found';
}

/**
 * A* route to cell `to`. With `tick` (steer) a budget-exhausted search is pending: it keeps its anchor start cell and goal
 * cell (while `to` stays within `pendingGoalM` of it) and resumes there on the next call, wherever the body has walked
 * meanwhile. A failed resumed search whose anchor is no longer the body's start cell is retried fresh on the next call.
 */
function searchRoute(
  nav: NavGrid,
  position: Point,
  route: Routed,
  to: number,
  radius: number,
  budget: number,
  tick?: number,
): 'found' | 'pending' | 'none' {
  const p = tick === undefined ? undefined : route.pending,
    resume = !!p && sameGoal(nav, to, p.to),
    from = resume ? p!.from : nav.startCell(position, radius),
    goalCell = resume ? p!.to : to,
    state = routeSearch(nav, route, from, goalCell, budget);
  if (state === 'found') {
    delete route.pending;
    // The route's goal is the target's cell: a slot that moved within pendingGoalM keeps the route.
    install(route, from, searched, to);
    return 'found';
  }
  // A resumed search that started over (the grid changed under its frontier) makes no progress: a failure, not pending.
  const lost = resume && state === 'partial' && routeSearches.get(route)!.search.size === nav.expansions;
  if (state === 'partial' && tick !== undefined && !lost) {
    route.pending = { from, to: goalCell, since: p?.since ?? tick };
    return 'pending';
  }
  delete route.pending;
  return !lost && resume && from !== nav.startCell(position, radius) ? 'pending' : 'none';
}
