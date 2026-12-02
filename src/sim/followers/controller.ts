import { dHypot } from '../../core/deterministicMath';
import { dist } from '../../core/maths';
import type { NavGrid } from '../ai/NavGrid';
import { snapToClear } from '../missions/kit/placement';
import type { Point } from '../npc/types';
import { navFor } from '../steering/grids';
import { watchStall } from '../steering/route';
import { nudge } from '../steering/Unstick';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { runBand } from './band';
import { runCompanion, type CompanionPace } from './companion';
import { farBudget, type FarRoutes } from './farRoute';
import { leaderHeading, rowsSlot, trailSlot, type CourierTrail } from './formations';
import type { FollowerNavs } from './navs';
import { planPace } from './pace';
import { aroundCourier, fleeBiter, yieldToCourier } from './reactions';
import { squadRegroup } from './squad';
import type { FollowNav, FollowPlan, FollowResult, FormationPlan } from './types';

/**
 * The follower controller: runs one tick of a FollowPlan (a level's plan, the shared survivor band, the companion's
 * follow or fetch, an armed ally's squad band, a hero escort's or a defending survivor's move). It computes the slot
 * (formation on the courier's trail or rows, the shared band, the companion's band and lead, the squad band, or an
 * authored slot), the reactions the plan allows (courier
 * yield, biter flight, stepping round the courier, far flow route, stall nudge), the pace (one PaceRule) and walks the
 * result through `Followers.move`. Levels and owners supply data only.
 */

/** The per-world state the controller keeps between ticks (transient). */
export interface ControllerParts {
  trail: CourierTrail;
  /** The trail formations' window: they read the courier trail from sequence `since`. A formation starts on her walk
   * from where she stood when it first ran, not on her walk before it; it starts over when she moved more than the
   * trail's `resetM` from `at` (where she stood when a trail formation last ran). */
  window: { since: number; at: Point | null };
  navs: FollowerNavs;
  far: FarRoutes;
  around: Map<number, Point>;
  companion: CompanionPace;
}

const jamWindow = { mode: 'moved', ticks: 90, minM: 0.25, strikes: 1 } as const;

function resolveNav(world: SimWorld, e: EntitySnapshot, nav: FollowNav | undefined, parts: ControllerParts): NavGrid | undefined {
  return nav === 'corpses' ? parts.navs.corpses() : nav === 'body' ? parts.navs.body() : nav;
}

/** The first trail sequence a trail formation reads this tick (see `ControllerParts.window`). */
function trailWindow(world: SimWorld, parts: ControllerParts): number {
  const w = parts.window,
    p = world.entities.get(1)!.transform,
    spec = world.rules.followers.trail;
  if (!w.at || dist(w.at, p) > spec.resetM) w.since = parts.trail.mark(p, spec);
  w.at = { x: p.x, z: p.z };
  return w.since;
}

/** The formation slot of follower `e` this tick (before any authored override). */
function formationTarget(world: SimWorld, e: EntitySnapshot, f: FormationPlan, nav: NavGrid, parts: ControllerParts): Point {
  const p = world.entities.get(1)!,
    v = p.survivor!.velocity,
    slot = e.civilian!.survivor!.slot;
  const trail = f.trail,
    since = trail ? trailWindow(world, parts) : 0;
  const heading = leaderHeading(p.transform.yaw, v);
  let goal: Point | null = null;
  if (trail?.active) {
    const centre = { x: 0, z: 0 };
    goal = trailSlot(parts.trail, p.transform, trail, slot, centre, since);
    // A lateral slot beside the walked trail can cross a wreck's edge: use the walked centre line instead.
    if (goal && trail.centreFallback && !(nav.clear(goal.x, goal.z, 0.35) && nav.visible(centre, goal, 0.35))) goal = centre;
  }
  if (!goal) {
    let rows = heading;
    if (f.walkedHeading && dHypot(v.x, v.z) <= 0.8) {
      const walked = parts.trail.walked(v, since),
        length = dHypot(walked.x, walked.z);
      rows = length > 0.01 ? { x: walked.x / length, z: walked.z / length } : leaderHeading(p.transform.yaw);
    }
    goal = rowsSlot(p.transform, rows, slot, f);
  }
  if (f.forwardM) {
    goal.x += heading.x * f.forwardM;
    goal.z += heading.z * f.forwardM;
  }
  if (f.regroup && dist(e.transform, p.transform) > f.regroup.beyondM) {
    const side = slot % 2 ? 1 : -1;
    goal = {
      x: p.transform.x - heading.x * f.regroup.backM - heading.z * side * f.regroup.sideM,
      z: p.transform.z - heading.z * f.regroup.backM + heading.x * side * f.regroup.sideM,
    };
  }
  if (nav.clear(goal.x, goal.z, 0.35)) return goal;
  return f.blocked === 'snap' ? snapToClear(world, goal, 0.35) : p.transform;
}

/** One tick of follower `e` by `plan`. Survivor plans keep the spatial index; the companion and escorts update theirs. */
export function runPlan(world: SimWorld, e: EntitySnapshot, plan: FollowPlan, parts: ControllerParts): FollowResult {
  if (plan.band) return runBand(world, e, plan.band);
  if (plan.companion) return runCompanion(world, e, plan.companion, parts.companion);
  if (plan.squad) return squadRegroup(world, e, plan.squad.leader, plan.squad.unthreatened) ? 'walked' : 'idle';
  if (!plan.slot && !plan.formation) return 'level';
  const c = e.civilian!,
    s = c?.survivor,
    route = c ?? e.companion ?? e.escort!,
    p = world.entities.get(1)!,
    pace = plan.pace ?? { baseMs: 2.2 },
    courierSpeed = dHypot(p.survivor!.velocity.x, p.survivor!.velocity.z);
  const walk = (to: Point, speed: number, stop: number, budget?: number, nav?: NavGrid) =>
    world.followers.move(e, to, speed, route, stop, budget, nav);
  const settle = (result: FollowResult): FollowResult => {
    if (c && plan.offGrid) world.spatial.delete(e.id);
    else if (c) world.spatial.set(e.id, e.transform.x, e.transform.z);
    return result;
  };
  if (plan.yieldsToCourier && e.passengerOf === undefined) {
    const aside = yieldToCourier(world, e);
    if (aside) {
      c.state = 'calm';
      c.story = null;
      s!.cover = false;
      s!.briskAt = world.tick;
      walk(aside, pace.baseMs, 0.1);
      return settle('walked');
    }
  }
  if (plan.brisk) s!.briskAt = world.tick;
  if (plan.calm) {
    c.state = 'calm';
    c.story = null;
    s!.cover = false;
  }
  const nav = resolveNav(world, e, plan.nav, parts);
  if (plan.fleesBiterM) {
    const safe = fleeBiter(world, e, nav ?? world.infected!.nav, plan.fleesBiterM);
    if (safe) {
      c.state = 'flee';
      c.panic!.target = null;
      walk(safe, pace.baseMs, 0.2);
      return settle('walked');
    }
  }
  if (plan.farRouteM !== undefined && parts.far.walkPocket(e, pace.baseMs)) return 'walked';
  const slot = plan.slot ?? plan.formation!;
  let target: Point = plan.slot ?? formationTarget(world, e, plan.formation!, nav ?? navFor(world, e, 'follower'), parts);
  const gap = dist(e.transform, target),
    speed = planPace(pace, gap, courierSpeed, dist(e.transform, p.transform));
  const around = plan.aroundCourier !== undefined ? aroundCourier(world, e, target, plan.aroundCourier, parts.around) : undefined;
  if (!around && gap <= (slot.startM ?? -1)) {
    if (plan.ally) allyHold(world, e, plan.ally.engaged);
    return settle('held');
  }
  let budget = plan.budget;
  const routeNav = nav ?? (plan.farRouteM !== undefined ? parts.navs.corpses() : undefined);
  if (!around && plan.farRouteM !== undefined && routeNav && dist(e.transform, p.transform) > plan.farRouteM) {
    const next = parts.far.destination(e, target, routeNav, pace.baseMs);
    if (!next) return settle('held');
    target = next;
    budget = farBudget;
  } else if (plan.farRouteM !== undefined) c.panic!.target = null;
  if (plan.unjam) unjam(world, e, target, parts);
  let walked = walk(around ?? target, speed, around ? 0.05 : slot.reachM, budget, routeNav);
  if (!walked && !around && plan.fallback) walked = walk(plan.fallback, speed, plan.fallback.reachM, budget, routeNav);
  if (plan.ally) allyHold(world, e, plan.ally.engaged);
  return settle(walked ? 'walked' : 'no-route');
}

/** A separated follower that made no 0.25 m progress for 1.5 s is nudged at most 1 m along its route (Unstick). */
export function unjam(world: SimWorld, e: EntitySnapshot, target: Point, parts: ControllerParts): void {
  const c = e.civilian!;
  if (!watchStall(c, e.transform, target, world.tick, jamWindow)) return;
  // The route is empty whenever the current leg is directly visible: then step toward the leg itself.
  const nav = parts.navs.body(),
    cell = c.path.length ? c.path[Math.min(c.path.length - 1, c.pathIndex + 2)] : undefined;
  const to = cell !== undefined && cell >= 0 ? { x: nav.x(cell), z: nav.z(cell) } : target;
  nudge(world, e, to, { stepM: 1, rangeM: 0.4, writer: 'followers.escort-unjam', nav });
}

/** An armed planned follower holds its formation place and fights from it (the ally tick: scans and fires). */
function allyHold(world: SimWorld, e: EntitySnapshot, engaged: boolean): void {
  const a = e.civilian?.ally;
  if (!a) return;
  a.run = null;
  a.post = null;
  a.hold = true;
  if (engaged) a.engaged = true;
  world.followers.step('ally', e, { sees: (from, to) => world.infected!.nav.visible(from, to, 0) });
}
