/**
 * Infected brains on the steering core: what the human brain (`steerHuman`) and the archetype brain (`seek`) ask `steer`
 * for (goal transforms: the courier ring detour, stair treads for height goals, the cross-district waypoint; the brain's
 * speed and options) and how they react to its result (`giveUp`). The walking itself is `steer` (steering/steer.ts).
 * Also the walkable-collider support index behind `heightRouteWaypoint` (one stair tread at a time).
 */
import { agentRng, keyed } from '../../world/AgentKeys';
import { sideOf } from '../../../core/agent';
import { moveAgent } from '../../locomotion/AgentMotion';
import { pursuitMotionLimits } from '../../../core/MotionResponse';
import { planSearch, type HumanBrain } from '../Search';
import type { SimWorld } from '../../root/SimWorld';
import type { EntitySnapshot } from '../../world/types';
import type { NavGrid } from '../../nav/NavGrid';
import type { InfectedState } from '../types';
import { courierStill, startSearch, type AwarenessContext } from './awareness';
import { ticks } from '../../../core/maths';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot } from '../../../core/deterministicMath';
import { navFor } from '../../steering/grids';
import { steer, type SteerResult } from '../../steering/steer';
import { dropPath } from '../../steering/route';
import { infectedTraits } from '../../../data/infected';

export type RoutingContext = Pick<InfectedSystem, 'hooks' | 'infectedNav' | 'navigation' | 'paths' | 'rules' | 'wideNav' | 'world'> &
  AwarenessContext;

/** Human stall window: 0.75 s windows with under 0.35 m of travel, two in a row. */
const humanStall = { mode: 'moved', ticks: 45, minM: 0.35, strikes: 2 } as const;
const target = { x: 0, z: 0 };
const ring = { x: 0, z: 0 };

/** The human brain's move toward `goal`; `survivor` goals at the courier take her flow field, `pursue` is a melee approach. */
export function steerHuman(
  sys: RoutingContext,
  e: EntitySnapshot,
  brain: HumanBrain,
  goal: { x: number; z: number },
  speed: number,
  survivor = false,
  pursue = false,
): void {
  const b = e.infected!,
    radius = e.combat!.radius,
    courier = sys.world.entities.get(1)!.transform,
    nav = navFor(sys.world, e, 'brain'),
    at = sys.navigation.target(e.transform, goal, target);
  const result = steer(sys.world, e, b, at.x, at.z, {
    nav,
    speed,
    radius,
    gain: 2,
    waypointBrake: 2,
    melee: pursue,
    grid: sys.navigation.district(e.transform),
    directEvery: 6,
    flow: survivor && dHypot(goal.x - courier.x, goal.z - courier.z) < 3 ? 'only' : undefined,
    solve: { lane: 'crowd' },
    lookAhead: 6,
    reach: 0.6,
    detour: survivor ? undefined : (x, z) => courierDetour(sys, e, goal, nav, x, z),
    stall: humanStall,
    // A body pressed against the gap posts still walks out (60 % radius for the reach test).
    unstick: { radius: radius * 0.6 },
    move: (vx, vz) => moveAgent(e, vx, vz, sys.infectedNav, sys.world.tick, undefined, false, pursue ? pursuitMotionLimits : undefined),
  });
  react(sys, e, brain, result, survivor);
}

/** The brain's answer to its steering result: a stall gives the goal up; a goal without any route is dropped (a chase
 * keeps steering straight at its human and lets the stall detector decide). */
function react(sys: RoutingContext, e: EntitySnapshot, brain: HumanBrain, result: SteerResult, survivor: boolean): void {
  if (result === 'stuck') giveUp(sys, e, brain);
  else if (result === 'no-route' && !survivor && intentMode(brain) !== 'chase') giveUp(sys, e, brain);
}

function intentMode(brain: HumanBrain): HumanBrain['mode'] {
  return brain.mode === 'attack' ? (brain.attackReturnMode ?? 'chase') : brain.mode;
}

/**
 * Traffic detours around a stopped courier's inner combat rings while the level asks for it: a side point beside her for
 * the next waypoint (x, z), or null.
 */
function courierDetour(
  sys: RoutingContext,
  e: EntitySnapshot,
  goal: { x: number; z: number },
  nav: ReturnType<typeof navFor>,
  x: number,
  z: number,
): { x: number; z: number } | null {
  const detourM = sys.world.systems.infected!.authoredOrder(e.id)?.detourRadiusM ?? 0;
  if (!(detourM > 0 && courierStill(sys))) return null;
  const radius = e.combat!.radius,
    p = sys.world.entities.get(1)!.transform,
    dx = x - e.transform.x,
    dz = z - e.transform.z,
    length = dHypot(dx, dz),
    passM = detourM + radius;
  const t = length ? Math.max(0, Math.min(1, ((p.x - e.transform.x) * dx + (p.z - e.transform.z) * dz) / (length * length))) : 0;
  if (
    !(
      length > 0.01 &&
      dHypot(goal.x - p.x, goal.z - p.z) > passM &&
      dHypot(p.x - e.transform.x, p.z - e.transform.z) < 7 &&
      dHypot(e.transform.x + dx * t - p.x, e.transform.z + dz * t - p.z) < passM
    )
  )
    return null;
  const side = Math.sign(dx * (e.transform.z - p.z) - dz * (e.transform.x - p.x)) || sideOf(keyed(e));
  for (let attempt = 0; attempt < 2; attempt++) {
    const sign = attempt ? -side : side;
    ring.x = p.x - (dz / length) * passM * sign;
    ring.z = p.z + (dx / length) * passM * sign;
    if (nav.clear(ring.x, ring.z, radius) && nav.visible(e.transform, ring, radius)) return ring;
  }
  return null;
}

/** Give the current goal up: a chased human is ignored for 6 s (search instead), a search leg or wander goal is dropped. */
export function giveUp(sys: RoutingContext, e: EntitySnapshot, brain: HumanBrain): void {
  const tick = sys.world.tick;
  dropPath(e.infected!);
  if (intentMode(brain) === 'chase') {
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

/**
 * A wide body that has not closed on a goal at the courier (or its authored breach leg) by 0.5 m in 4 s within 10 m:
 * its wide grid leaves a pocket no wide path enters, so it walks the admission grid for the next 10 s.
 */
const wideStall = { mode: 'closing', ticks: 240, minM: 0.5, strikes: 1, withinM: 10 } as const;
/** An authored approach pressed into a downed (turning) human: like a body pinned against a solid corpse, the human never walks
 * away during its down phase and no grid knows it, so two 0.5 s windows under 0.2 m of travel walk it out and re-plan. */
const downedStall = { mode: 'moved', ticks: 30, minM: 0.2, strikes: 2 } as const;

/** The archetype brain's move toward `goal`: straight when visible, else flow field or a queued A* route. */
export function seek(sys: RoutingContext, e: EntitySnapshot, goal: { x: number; y?: number; z: number }, specialSpeed?: number): void {
  const b = e.infected!,
    radius = e.combat!.radius,
    world = sys.world,
    tick = world.tick,
    courier = world.entities.get(1)!.transform;
  const order = world.systems.infected!.authoredOrder(e.id);
  const goalRadius = order?.navigationRadiusM;
  const authoredRoute = order?.goalRadiusM !== undefined && !!b.scripted;
  const nav = navFor(world, e, 'brain'),
    heightGoal = world.systems.districts ? heightRouteWaypoint(world.systems.districts, e, goal) : undefined;
  const at = sys.navigation.target(e.transform, heightGoal ?? goal, target);
  const wide = !!sys.wideNav && nav === sys.wideNav;
  const breachApproach = authoredRoute && !!infectedTraits(e.archetype)?.alpha;
  const wideWindow = wide && (breachApproach || dHypot(at.x - courier.x, at.z - courier.z) < 2);
  const fallback = !wide && tick < (b.wideFallbackUntil ?? 0);
  const roar =
    b.roar && tick < b.roar.until ? (b.roar.speedUntil === undefined || tick < b.roar.speedUntil ? (b.roar.speedScale ?? 1.25) : 1) : 1;
  const result = steer(world, e, b, at.x, at.z, {
    nav,
    speed: (specialSpeed ?? b.speed) * roar,
    radius,
    gain: specialSpeed === undefined ? 2 : 60,
    waypointBrake: specialSpeed === undefined ? 2 : 60,
    // Scripted staging is a walking waypoint, not a melee target (the director's 1.2 m charge gate).
    melee: !heightGoal && !authoredRoute,
    grid: sys.navigation.district(e.transform),
    flow: !wide && !heightGoal && seekUsesFlow(sys, e, at, goal) ? 'only' : undefined,
    // An authored order with a navigation radius (an army approach) whose goal snapped into a sealed pocket of this grid
    // routes to the reachable cell nearest it, as wide bodies do: a failed search otherwise left the body idle for good.
    solve: { lane: wide ? 'wide' : 'crowd', goalRadius, nearest: wide || (authoredRoute && goalRadius !== undefined) },
    stall:
      wideWindow || fallback
        ? { ...wideStall, reachM: radius + 1.5 }
        : goalRadius !== undefined && authoredRoute && world.solids.rejectedBy(e.id)?.civilian?.state === 'down'
          ? downedStall
          : undefined,
    unstick: { radius: radius * 0.6 },
    move: (vx, vz) => moveAgent(e, vx, vz, sys.infectedNav, tick, radius, specialSpeed !== undefined),
  });
  // A wide-grid pocket (the stall window, or a search the wide grid cannot route at all, e.g. a breach mouth narrower than
  // the wide clearance): walk the admission grid. A body pinned against a solid walks out (Unstick).
  if (
    (result === 'stuck' && wideWindow) ||
    (result === 'no-route' && wide) ||
    (wide && result === 'moving' && standsAtRouteEnd(nav, e, b))
  ) {
    delete b.escape;
    b.wideFallbackUntil = tick + 600;
  } else if (result === 'stuck' && fallback) {
    // The narrow route leads through a gap this body does not fit: back to the wide grid at once.
    delete b.wideFallbackUntil;
  }
}

/**
 * The body stands on the last node of its wide route while the goal is still ahead (steer keeps answering 'moving' with no
 * step left): the goal lies in the wide clearance strip and the route ended at its stand-in cell. Seen at the L4 south wire
 * beside a baked building corner: an armoured arrival stood 2.3 m short of its wire point for good. The admission grid,
 * whose own-radius clearance reaches the goal, walks the last metres.
 */
function standsAtRouteEnd(nav: NavGrid, e: EntitySnapshot, b: InfectedState): boolean {
  const last = b.path.length - 1;
  if (last < 0 || b.pathIndex < last) return false;
  const node = b.path[last];
  return dHypot(e.transform.x - nav.x(node), e.transform.z - nav.z(node)) < 0.02;
}

/** Only a courier chase can share its flow field; soldier and investigation goals need their own route. */
function seekUsesFlow(sys: RoutingContext, e: EntitySnapshot, at: { x: number; z: number }, goal: { x: number; z: number }): boolean {
  const b = e.infected!;
  // A scripted waypoint away from the courier routes on its own.
  const courierApproach = sys.world.systems.infected!.scriptedFlowAllowed(e.id);
  const courier = sys.world.entities.get(1)!.transform;
  const sharedGoal = !b.scripted || (courierApproach && dHypot(at.x - courier.x, at.z - courier.z) < 2);
  // The field leads to the courier: only a goal at her side (her body or a pack slot) may follow it.
  const atCourier = dHypot(goal.x - courier.x, goal.z - courier.z) < 3;
  return !b.roar && !b.specialAttack && sharedGoal && atCourier && !b.investigate && (courierApproach || (b.heardTargetId ?? 1) <= 1);
}

export type DistrictSet = NonNullable<SimWorld['systems']['districts']>;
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
  districts: NonNullable<SimWorld['systems']['districts']>,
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
