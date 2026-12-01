import { updateAlly } from '../outbreak/Allies';
import type { Point } from '../npc/types';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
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
