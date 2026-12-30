import { dHypot } from '../../core/deterministicMath';
import { dist } from '../../core/maths';
import type { NavGrid } from '../nav/NavGrid';
import { snapToClear } from '../../core/findClear';
import type { Point } from '../npc/types';
import { navFor } from '../steering/grids';
import { watchStall } from '../steering/route';
import { nudge } from '../steering/Unstick';
import { actorRadius } from '../world/SolidRegistry';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { runBand } from './band';
import { runCompanion, type CompanionPace } from './companion';
import { farBudget, type FarRoutes } from './farRoute';
import { leaderHeading, rowsSlot, trailSlot, type CourierTrail } from './formations';
import type { FollowerNavs } from './navs';
import { bandCatchUpMs, planPace } from './pace';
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
  navs: FollowerNavs;
  far: FarRoutes;
  around: Map<number, Point>;
  companion: CompanionPace;
  /** Each planned follower's committed place (target commitment). */
  commits: Map<number, CommittedTarget>;
  /** Who walked in a group at its last tick, and by which formation (`null`: the shared band). Slot exchange reads it,
   * so that trading places never asks a level for a plan a second time. */
  walking: Map<number, { formation: FormationPlan | null; tick: number }>;
}

/** Target commitment: a follower's formation place that jumps by more than `jumpM` in one tick was re-laid (trail
 * formation to rows when the courier stops, a regroup slot). The follower walks on to the place it had until the
 * new one has held for `settleTicks`; a place that jumps back within that time is never walked to. */
export const targetCommit = { jumpM: 4, settleTicks: 20 } as const;
export interface CommittedTarget {
  x: number;
  z: number;
  /** A re-laid place under observation, and the tick it appeared. */
  px: number;
  pz: number;
  since: number;
  pending: boolean;
  tick: number;
}
/**
 * The place follower state `c` walks to this tick, given the plan's `target` (mutates `c`, returns the committed point
 * in a shared scratch). A place that moves smoothly is followed at once.
 */
export function committedTarget(c: CommittedTarget, target: Point, tick: number): Point {
  const fresh = tick - c.tick > 1;
  c.tick = tick;
  if (fresh || dHypot(target.x - c.x, target.z - c.z) <= targetCommit.jumpM) {
    c.x = target.x;
    c.z = target.z;
    c.pending = false;
  } else {
    // The same candidate drifts with the courier; a different one restarts the clock.
    if (!c.pending || dHypot(target.x - c.px, target.z - c.pz) > targetCommit.jumpM) {
      c.pending = true;
      c.since = tick;
    }
    c.px = target.x;
    c.pz = target.z;
    if (tick - c.since >= targetCommit.settleTicks) {
      c.x = c.px;
      c.z = c.pz;
      c.pending = false;
    }
  }
  committed.x = c.x;
  committed.z = c.z;
  return committed;
}
const committed = { x: 0, z: 0 };

const jamWindow = { mode: 'moved', ticks: 90, minM: 0.25, strikes: 1 } as const;

function resolveNav(world: SimWorld, e: EntitySnapshot, nav: FollowNav | undefined, parts: ControllerParts): NavGrid | undefined {
  return nav === 'corpses' ? parts.navs.corpses() : nav === 'body' ? parts.navs.body() : nav;
}

/** Where formation slot `slot` lies this tick, before the nav grid has its say (null: no such place yet). `ahead`: the
 * regroup rule's distance from the courier of whoever asks, when it is known. */
export function slotPlace(world: SimWorld, slot: number, f: FormationPlan, nav: NavGrid, parts: ControllerParts, from?: Point): Point {
  const p = world.entities.get(1)!,
    v = p.survivor!.velocity;
  const trail = f.trail;
  const heading = leaderHeading(p.transform.yaw, v);
  let goal: Point | null = null;
  if (trail?.active) {
    const centre = { x: 0, z: 0 };
    goal = trailSlot(parts.trail, p.transform, trail, slot, centre);
    // A lateral slot beside the walked trail can cross a wreck's edge: use the walked centre line instead.
    if (goal && trail.centreFallback && !(nav.clear(goal.x, goal.z, 0.35) && nav.visible(centre, goal, 0.35))) goal = centre;
  }
  if (!goal) {
    let rows = heading;
    if (f.walkedHeading && dHypot(v.x, v.z) <= 0.8) {
      const walked = parts.trail.walked(v),
        length = dHypot(walked.x, walked.z);
      rows = length > 0.01 ? { x: walked.x / length, z: walked.z / length } : leaderHeading(p.transform.yaw);
    }
    goal = rowsSlot(p.transform, rows, slot, f);
  }
  if (f.forwardM) {
    goal.x += heading.x * f.forwardM;
    goal.z += heading.z * f.forwardM;
  }
  if (from && f.regroup && dist(from, p.transform) > f.regroup.beyondM) {
    const side = slot % 2 ? 1 : -1;
    goal = {
      x: p.transform.x - heading.x * f.regroup.backM - heading.z * side * f.regroup.sideM,
      z: p.transform.z - heading.z * f.regroup.backM + heading.x * side * f.regroup.sideM,
    };
  }
  return goal;
}

/** The formation slot of follower `e` this tick (before any authored override). */
function formationTarget(world: SimWorld, e: EntitySnapshot, f: FormationPlan, nav: NavGrid, parts: ControllerParts): Point {
  const goal = slotPlace(world, e.civilian!.survivor!.slot, f, nav, parts, e.transform);
  if (nav.clear(goal.x, goal.z, 0.35)) return goal;
  return f.blocked === 'snap' ? snapToClear(world.systems.infected!.nav, goal, 0.35) : world.entities.get(1)!.transform;
}

/** One tick of follower `e` by `plan`. Survivor plans keep the spatial index; the companion and escorts update theirs. */
export function runPlan(world: SimWorld, e: EntitySnapshot, plan: FollowPlan, parts: ControllerParts): FollowResult {
  if (plan.band) {
    if (!plan.band.ingress) parts.walking.set(e.id, { formation: null, tick: world.tick });
    return runBand(world, e, plan.band);
  }
  if (plan.companion) return runCompanion(world, e, plan.companion, parts.companion);
  if (plan.squad) return squadRegroup(world, e, plan.squad.leader, plan.squad.unthreatened) ? 'walked' : 'idle';
  if (!plan.slot && !plan.formation) return 'level';
  if (plan.formation && !plan.slot && plan.mode !== 'scripted' && plan.mode !== 'hold')
    parts.walking.set(e.id, { formation: plan.formation, tick: world.tick });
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
    const safe = fleeBiter(world, e, nav ?? world.systems.infected!.nav, plan.fleesBiterM);
    if (safe) {
      c.state = 'flee';
      // Rescued allies have no flight record (L8, the monkey at the waiting place).
      if (c.panic) c.panic.target = null;
      walk(safe, pace.baseMs, 0.2);
      return settle('walked');
    }
  }
  if (plan.farRouteM !== undefined && parts.far.walkPocket(e, pace.baseMs)) return 'walked';
  const slot = plan.slot ?? plan.formation!;
  const planned: Point = plan.slot ?? formationTarget(world, e, plan.formation!, nav ?? navFor(world, e, 'follower'), parts);
  // A formation place that flips between two spots (the formation is re-laid each time a fighting courier stops and
  // starts) is not chased back and forth: the follower commits to a new place once it has held for a third of a second.
  // Authored places (a plan's own slot) are taken as given.
  let target: Point = planned;
  if (plan.formation && !plan.slot) {
    let commit = parts.commits.get(e.id);
    if (!commit) parts.commits.set(e.id, (commit = { x: planned.x, z: planned.z, px: 0, pz: 0, since: 0, pending: false, tick: -9 }));
    const steady = committedTarget(commit, planned, world.tick);
    if (steady.x !== planned.x || steady.z !== planned.z) target = { x: steady.x, z: steady.z };
  }
  const gap = dist(e.transform, target),
    plannedSpeed = planPace(pace, gap, courierSpeed, dist(e.transform, p.transform)),
    // A pace rule with its own courier band (L8) keeps every moving follower within 4 % of the courier:
    // the shared 1.05/1.2/1.35 slot-gap clamp split near-slot followers from the far rows, and the
    // courier's walker braking throttled only the nearby rows (G-13). When she stops, its ramp catches up.
    paced = pace.courier && courierSpeed > 0.2 ? Math.min(plannedSpeed, courierSpeed * 1.04) : plannedSpeed,
    // A long column can span many metres even when everyone is in place. Ease into
    // each moving slot at the band's pace, keeping full catch-up after a fall or detour.
    speed =
      plan.formation?.trail?.active && courierSpeed > 0.8 && !pace.courier
        ? Math.min(paced, bandCatchUpMs(courierSpeed, gap, paced))
        : paced;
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

/** A separated follower walks its body-grid route through light loose props (FollowerNavs.body) and shoves the ones in
 * reach ahead every tick, as a walking infected does (a stall-only shove queued the line behind each crate, g-l8-campaign
 * review). One that made no 0.25 m progress for 1.5 s is nudged at most 1 m along its route (Unstick). */
export function unjam(world: SimWorld, e: EntitySnapshot, target: Point, parts: ControllerParts): void {
  const c = e.civilian!;
  // The route is empty whenever the current leg is directly visible: then step toward the leg itself.
  const nav = parts.navs.body(),
    cell = c.path.length ? c.path[Math.min(c.path.length - 1, c.pathIndex + 2)] : undefined;
  const to = cell !== undefined && cell >= 0 ? { x: nav.x(cell), z: nav.z(cell) } : target;
  world.systems.props?.shoveAhead(e, to, 0.4 + actorRadius(e));
  if (!watchStall(c, e.transform, target, world.tick, jamWindow)) return;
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
  world.followers.step('ally', e, { sees: (from, to) => world.systems.infected!.nav.visible(from, to, 0) });
}
