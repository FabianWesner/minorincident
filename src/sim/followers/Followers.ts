import { dHypot } from '../../core/deterministicMath';
import { perceivedThreat, reactHeld, threatReaction } from '../npc/threatReaction';
import { updateAlly } from '../outbreak/Allies';
import type { NavGrid } from '../nav/NavGrid';
import type { Point } from '../npc/types';
import { walkNpc } from '../locomotion/walk';
import { navFor } from '../steering/grids';
import type { RouteState } from '../steering/route';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { runPlan, slotPlace, unjam, type ControllerParts } from './controller';
import { exchangeSlots, slotSwap } from './slotSwap';
import { observeCourierProgress } from './companion';
import { FarRoutes } from './farRoute';
import { CourierTrail, formationSlot, leaderHeading } from './formations';
import { followerGoal, followerRoute } from './goal';
import { FollowerNavs } from './navs';
import { courierTravels, followerInCombat, travelState } from './pace';
import { sharedPlan, updateSurvivor } from './survivor';
import { clampFollowSpeed, trackingFor } from './tracking';
import type { FollowContext, FollowerKind, FollowerStrategy, FollowPlan, FollowResult, FormationPlan } from './types';

/**
 * The follower controller: the one entry point every follower tick, follow-speed clamp, tracking response and
 * follower combat test goes through (survivors, allies, escorts, the companion and the followers a level plans).
 * Every follow move is a FollowPlan run by controller.ts (slot, pace and target): a level's plan
 * (LevelFollowerHooks.plan) or the shared survivor band through `follow`, the companion's follow band, a hero escort's
 * and a defending survivor's moves through `run`. The survivor and ally ticks are registered strategies, called at
 * their original point of the tick. `observeCourier` records the one courier trail and her progress once per tick.
 */
export class Followers {
  private readonly strategies: Record<FollowerKind, FollowerStrategy> = {
    survivor: (world, e) => updateSurvivor(world, e),
    ally: (world, e, ctx) => updateAlly(world, e, ctx.sees!, ctx.hatch),
  };
  /** The courier's walked trail (trail formations, the companion's escort shoulder). */
  readonly trail = new CourierTrail();
  private readonly parts: ControllerParts;
  constructor(private readonly world: SimWorld) {
    this.parts = {
      trail: this.trail,
      navs: new FollowerNavs(world),
      far: new FarRoutes(world),
      around: new Map(),
      commits: new Map(),
      walking: new Map(),
      companion: { progress: { x: NaN, z: NaN, tick: 0 }, yieldUntil: 0 },
    };
  }
  /** Available formation intent; resolving it does not move the actor. */
  plan(e: EntitySnapshot, shared = false): FollowPlan | undefined {
    return this.world.hooks.followers?.formation?.plan?.(this.world, e, shared) ?? (shared ? sharedPlan(e) : undefined);
  }
  /** One tick of a follower the level plans (LevelFollowerHooks.plan), or with `shared` a follow-mode survivor's
   * shared band; false = no plan for it. */
  follow(e: EntitySnapshot, shared = false): boolean {
    const plan = this.plan(e, shared);
    if (!plan) return false;
    // A person the plan holds in place still reacts to infected (shared rule, npc/threatReaction.ts); a moving plan
    // (formation, column, band) already runs with the courier and owns its own cover reaction, as does a hold plan
    // with its own biter flight.
    if (plan.mode === 'scripted' || (plan.mode === 'hold' && !plan.fleesBiterM)) {
      if (reactHeld(this.world, e)) return true;
      // An armed person held at a post fights from it (the ordinary ally tick) while an infected is in its gun's range.
      const gun = e.civilian?.ally?.gun;
      if (gun && plan.mode === 'scripted' && perceivedThreat(this.world, e, gun.rangeM)) {
        const nav = this.world.systems.infected!.nav;
        return this.step('ally', e, { sees: (from, to) => nav.visible(from, to, 0) }) || true;
      }
    } else if (
      !plan.fleesBiterM &&
      // A column advances as one body at its authored pace and leaves cover to the courier: a walker that ran to her
      // far side from an infected ahead turned back against the column (level-acceptance L6-08, nightly waves census).
      plan.mode !== 'column' &&
      (plan.slot || plan.formation) &&
      e.civilian?.panic &&
      !e.civilian.ally?.gun &&
      (!e.civilian.ally || e.civilian.ally.role === 'civilian')
    ) {
      // Unarmed followers on a moving plan step out of a hostile's reach to the courier's far side (shared rule;
      // soldiers and other responders hold and fight). Plans with their own biter flight keep their radius.
      if (e.civilian.startled) delete e.civilian.startled;
      if (perceivedThreat(this.world, e, threatReaction.followerFleeM)) e.civilian.dangerUntil = this.world.tick + 30;
      runPlan(this.world, e, { ...plan, fleesBiterM: threatReaction.followerFleeM }, this.parts);
      return true;
    } else if (e.civilian?.startled) {
      // The level moved the person on (a retreat starts): the reaction ends where it is, the plan owns the tick.
      delete e.civilian.startled;
      if (e.civilian.state === 'flee') e.civilian.state = 'calm';
    }
    runPlan(this.world, e, plan, this.parts);
    return true;
  }
  /** One tick of follower `e` by an owner's plan (the companion, a hero escort, a defending survivor). */
  run(e: EntitySnapshot, plan: FollowPlan): FollowResult {
    return runPlan(this.world, e, plan, this.parts);
  }
  /** Records the courier's walked trail (while she is alive and shown) and her progress; once per tick, before any
   * follower moves (Npcs.update). */
  observeCourier(): void {
    const player = this.world.entities.get(1);
    if (!player) return;
    if (player.health.current > 0 && !player.hidden) this.trail.record(player.transform, this.world.rules.followers.trail);
    observeCourierProgress(this.world, this.parts.companion);
    const v = player.survivor?.velocity;
    courierTravels(this.travel, v ? dHypot(v.x, v.z) : 0, this.world.tick);
    if (this.world.tick % slotSwap.everyTicks === 0) this.tradePlaces();
  }
  /** The following survivors trade slot indices where that shortens their walks (slotSwap.ts): formation followers among
   * themselves, band followers among themselves. Authored places (a plan's own `slot`) and held people are not traded. */
  private tradePlaces(): void {
    const player = this.world.entities.get(1);
    if (!player?.survivor || player.health.current <= 0) return;
    const formation: { e: EntitySnapshot; plan: FormationPlan }[] = [],
      band: EntitySnapshot[] = [];
    // Whoever walked in the group on the last tick, in id order (the record's own order follows who joined when).
    const ids = [...this.parts.walking.keys()].sort((a, b) => a - b);
    for (const id of ids) {
      const walked = this.parts.walking.get(id)!,
        e = this.world.entities.get(id),
        s = e?.civilian?.survivor;
      if (!e || !s || walked.tick < this.world.tick - 1) {
        if (!e || walked.tick < this.world.tick - 600) this.parts.walking.delete(id);
        continue;
      }
      if (s.mode !== 'follow' || s.slot < 0 || s.cover || e.hidden || e.health.current <= 0 || e.passengerOf !== undefined) continue;
      if (e.civilian!.state !== 'calm') continue;
      if (walked.formation) formation.push({ e, plan: walked.formation });
      else band.push(e);
    }
    const trade = (members: EntitySnapshot[], placeOf: (slot: number) => Point | null) => {
      if (members.length < 2) return;
      const holders = members.map(e => ({ at: e.transform, slot: e.civilian!.survivor!.slot }));
      if (!exchangeSlots(holders, placeOf)) return;
      members.forEach((e, i) => (e.civilian!.survivor!.slot = holders[i].slot));
    };
    if (formation.length) {
      const nav = navFor(this.world, formation[0].e, 'follower'),
        plan = formation[0].plan;
      trade(
        formation.map(m => m.e),
        slot => slotPlace(this.world, slot, plan, nav, this.parts),
      );
    }
    const heading = leaderHeading(player.transform.yaw, player.survivor.velocity);
    trade(band, slot => formationSlot(player.transform, heading, slot));
  }
  /** Whether the courier travels or stands, with a hysteresis (pace.ts `travelSwitch`): what a plan switches its
   * formation on. Sampled once per tick in `observeCourier`. */
  get courierTravelling(): boolean {
    return this.travel.travelling;
  }
  private travel = travelState();
  /** Forgets the courier's progress and the companion's yield (a respawn or a sealed door). */
  resetCompanion(progress = true): void {
    if (progress) this.parts.companion.progress.x = NaN;
    this.parts.companion.yieldUntil = 0;
  }
  /** Drops the transient controller state (walked trail, steps round the courier) after a checkpoint restore. */
  reset(): void {
    this.trail.clear();
    this.parts.around.clear();
    this.parts.commits.clear();
    this.travel = travelState();
    this.parts.walking.clear();
    this.parts.far = new FarRoutes(this.world);
    this.parts.navs = new FollowerNavs(this.world);
  }
  /** Nudges a separated follower that stalled on its way to `target` along its route (Unstick). */
  unjam(e: EntitySnapshot, target: Point): void {
    unjam(this.world, e, target, this.parts);
  }
  /** The geometry-owned return grid; crowd-only lane edges never trap a following body. */
  navigationFor(e: EntitySnapshot): NavGrid {
    return this.parts.navs.returning(e);
  }
  /** The follower route grid with solid large corpses closed (FollowNav 'corpses'). */
  corpseNav(): NavGrid {
    return this.parts.navs.corpses();
  }
  /** The survivor-body (0.4 m) route grid (FollowNav 'body'). */
  bodyNav(): NavGrid {
    return this.parts.navs.body();
  }
  register(kind: FollowerKind, strategy: FollowerStrategy): void {
    this.strategies[kind] = strategy;
  }
  /** One tick of follower `e` by the `kind` strategy; true = it owned the tick. */
  step(kind: FollowerKind, e: EntitySnapshot, ctx: FollowContext = {}): boolean {
    return this.strategies[kind](this.world, e, ctx);
  }
  /**
   * The one follower walk: every follower (survivors, allies, escorts, the companion, level followers) walks to the slot
   * or point its owner picked through here. Goal selection (`followerGoal`: contact yield, squad catch-up, reaction
   * delay, sway, field fire) and the route policy (`followerRoute`) run first, then the steering core (`walkNpc`). False
   * only when the target is unreachable (no route within `budget`, or no way round a field fire).
   */
  move(
    e: EntitySnapshot,
    target: Point,
    speed: number,
    route: RouteState,
    stop = 0.1,
    budget = 1600,
    nav: NavGrid = navFor(this.world, e, 'follower'),
  ): boolean {
    const goal = followerGoal(this.world, e, target, speed, stop, nav);
    if (!goal) return false;
    const result = walkNpc(this.world, e, goal, goal.speed, route, goal.stop, budget, nav, followerRoute(this.world, e, goal, nav));
    if (result === 'arrived' && e.companion?.velocity) e.companion.velocity.x = e.companion.velocity.z = 0;
    return result !== 'no-route';
  }
  /** The companion's and the hero escorts' ticks (SimPhase.ai, from Npcs.update). */
  update(): void {
    const npcs = this.world.systems.npcs!;
    npcs.companion.update();
    npcs.escorts.update();
  }
  /** The follow-speed clamp after crowd separation (TickSlot.followerClamp); `previous` = position before this tick. */
  postSeparation(e: EntitySnapshot, previous: Point): void {
    clampFollowSpeed(this.world, e, previous);
  }
  /** Steering response limits for a follower's intent this tick (undefined = the actor's ordinary response). */
  tracking(e: EntitySnapshot): ReturnType<typeof trackingFor> {
    return trackingFor(this.world, e);
  }
  /** The shared follower combat state: a visible threat near the follower or the courier. */
  inCombat(e: EntitySnapshot): boolean {
    return followerInCombat(this.world, e);
  }
}
