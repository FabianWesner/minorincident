import { updateAlly } from '../outbreak/Allies';
import type { NavGrid } from '../ai/NavGrid';
import type { Point } from '../npc/types';
import { walkNpc } from '../npc/walk';
import { navFor } from '../steering/grids';
import type { RouteState } from '../steering/route';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { runPlan, unjam, type ControllerParts } from './controller';
import { observeCourierProgress } from './companion';
import { FarRoutes } from './farRoute';
import { CourierTrail } from './formations';
import { followerGoal, followerRoute } from './goal';
import { FollowerNavs } from './navs';
import { followerInCombat } from './pace';
import { sharedPlan, updateSurvivor } from './survivor';
import { clampFollowSpeed, trackingFor } from './tracking';
import type { FollowContext, FollowerKind, FollowerStrategy, FollowPlan, FollowResult } from './types';

/** The courier trail in a checkpoint: its points and the open trail-formation window (index into `points`). */
export interface TrailSnapshot {
  points: Point[];
  window: { index: number; at: Point } | null;
}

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
    'level-companion': (world, e) => !!world.hooks.companion?.step?.(world, e),
  };
  /** The courier's walked trail (trail formations, the companion's escort shoulder). */
  readonly trail = new CourierTrail();
  private readonly parts: ControllerParts;
  constructor(private readonly world: SimWorld) {
    this.parts = {
      trail: this.trail,
      window: { since: 0, at: null },
      navs: new FollowerNavs(world),
      far: new FarRoutes(world),
      around: new Map(),
      companion: { progress: { x: NaN, z: NaN, tick: 0 }, yieldUntil: 0 },
    };
  }
  /** One tick of a follower the level plans (LevelFollowerHooks.plan), or with `shared` a follow-mode survivor's
   * shared band; false = no plan for it. */
  follow(e: EntitySnapshot, shared = false): boolean {
    const plan = this.world.hooks.followers?.plan?.(this.world, e) ?? (shared ? sharedPlan(this.world, e) : undefined);
    if (!plan) return false;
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
  }
  /** Forgets the courier's progress and the companion's yield (a respawn or a sealed door). */
  resetCompanion(progress = true): void {
    if (progress) this.parts.companion.progress.x = NaN;
    this.parts.companion.yieldUntil = 0;
  }
  /** Drops the transient controller state (walked trail, steps round the courier) after a checkpoint restore. */
  reset(): void {
    this.trail.clear();
    this.parts.window.at = null;
    this.parts.around.clear();
    this.parts.far = new FarRoutes(this.world);
    this.parts.navs = new FollowerNavs(this.world);
  }
  /** The courier trail for a checkpoint: its points and where the trail formations' window starts (null: none open). */
  trailSnapshot(): TrailSnapshot {
    const w = this.parts.window,
      first = this.trail.newest() - Math.max(0, this.trail.points.length - 1);
    return {
      points: structuredClone(this.trail.points),
      window: w.at ? { index: Math.max(0, w.since - first), at: { ...w.at } } : null,
    };
  }
  /** Restores a `trailSnapshot` after `reset` (an open formation window continues on its restored points). */
  restoreTrail(saved: TrailSnapshot): void {
    const start = this.trail.newest();
    for (const point of saved.points) this.trail.points.push({ ...point });
    if (!saved.window) return;
    this.parts.window.since = start + saved.window.index;
    this.parts.window.at = { ...saved.window.at };
  }
  /** Nudges a separated follower that stalled on its way to `target` along its route (Unstick). */
  unjam(e: EntitySnapshot, target: Point): void {
    unjam(this.world, e, target, this.parts);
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
    const npcs = this.world.npcs!;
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
