import { dHypot } from '../../core/deterministicMath';
import { FIXED_DT } from '../../core/Clock';
import { followerTracking, motionLimits, type respond } from '../../core/MotionResponse';
import { responseScale } from '../group/groupNature';
import type { Point } from '../npc/types';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/**
 * Follower motion response: the steering limits a follower tracks its intent with (`trackingFor`) and the follow-speed
 * clamp applied after crowd separation. AgentMotion calls both through the follower controller.
 */

/** The shared response for ordinary followers; packages with authored escort movement provide their response strategy. */
export function trackingFor(world: SimWorld, e: EntitySnapshot): Parameters<typeof respond>[3] {
  // An escort outside its leash is regrouping even while covering the retreat.
  // Keeping a target must not switch it back to the slow crowd response after each stop.
  const follow = e.civilian?.ally?.follow;
  if (follow) {
    const leader = world.entities.get(follow.targetId)?.transform;
    if (leader && dHypot(e.transform.x - leader.x, e.transform.z - leader.z) > follow.leashM) return followerTracking;
  }
  const survivor = e.civilian?.survivor;
  if (!e.companion && survivor?.mode !== 'follow') return undefined;
  const strategy = world.hooks.followers?.tracking;
  if (strategy) return strategy.response(world, e);
  if (e.companion) return undefined;
  if (survivor?.briskAt === world.tick) return followerTracking;
  return { ...motionLimits, acceleration: motionLimits.acceleration * responseScale(e) };
}

/** The follow-speed clamp after crowd separation (TickSlot.followerClamp) for one following survivor; `p` is its
 * position before this tick's movement. */
export function clampFollowSpeed(world: SimWorld, e: EntitySnapshot, p: Point): void {
  // Follow speed includes crowd separation: a chain of people pushing one
  // another must not run faster than the courier-facing movement contract.
  const clamp = world.rules.followers.speedClamp;
  if (!clamp || e.civilian?.survivor?.mode !== 'follow') return;
  const dx = e.transform.x - p.x,
    dz = e.transform.z - p.z,
    distance = dHypot(dx, dz);
  // Calm followers can catch up with the moving courier; combat pace remains authored.
  // This keeps routed followers together without letting the formation run away from the player.
  const player = world.entities.get(1)!,
    velocity = player.survivor?.velocity ?? { x: 0, z: 0 },
    velocitySpeed = dHypot(velocity.x, velocity.z);
  const playerSpeed = velocitySpeed > 0.2 ? velocitySpeed : (player.motion?.speed ?? 0);
  const pace = e.civilian.survivor.pace,
    perceived = Math.max(playerSpeed, pace && world.tick - pace.tick <= 1 ? dHypot(pace.x, pace.z) : 0);
  const maxSpeed = world.hooks.followers?.catchUp?.speed(world, e, p, clamp.ms, perceived) ?? clamp.ms;
  const limit = maxSpeed * FIXED_DT;
  if (distance > limit) {
    const at = { x: p.x, z: p.z };
    world.systems.infected!.nav.move(at, (dx / distance) * limit, (dz / distance) * limit, e.combat?.radius ?? 0.35);
    Object.assign(e.transform, at);
    world.spatial.set(e.id, at.x, at.z);
  }
}
