import { updateAlly } from '../outbreak/Allies';
import type { NavGrid } from '../ai/NavGrid';
import type { Point } from '../npc/types';
import { walkNpc } from '../npc/walk';
import { navFor } from '../steering/grids';
import type { RouteState } from '../steering/route';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { followerGoal, followerRoute } from './goal';
import { followerInCombat } from './pace';
import { updateSurvivor } from './survivor';
import { clampFollowSpeed, trackingFor } from './tracking';
import type { FollowContext, FollowerKind, FollowerStrategy } from './types';

/**
 * The follower controller: the one entry point every follower tick, follow-speed clamp, tracking response and
 * follower combat test goes through (survivors, allies, escorts, the companion and the level-owned L6/L7/L8
 * followers). Each existing implementation is a registered strategy, called at its original point of the tick; the
 * strategies merge into one controller in wave 4 (docs/process/core-systems-design.md §5).
 */
export class Followers {
  private readonly strategies: Record<FollowerKind, FollowerStrategy> = {
    survivor: (world, e) => updateSurvivor(world, e),
    ally: (world, e, ctx) => updateAlly(world, e, ctx.sees!, ctx.hatch),
    'level-follower': (world, e) => !!world.hooks.followers?.step?.(world, e),
    'level-companion': (world, e) => !!world.hooks.companion?.step?.(world, e),
  };
  constructor(private readonly world: SimWorld) {}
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
