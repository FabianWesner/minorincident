import { dHypot } from '../../core/deterministicMath';
import { FIXED_DT } from '../../core/Clock';
import { isLiveInfected } from '../../core/liveInfected';
import { motionLimits, type respond } from '../locomotion/MotionResponse';
import { responseScale } from '../outbreak/groupNature';
import type { Point } from '../npc/types';
import type { SimWorld } from '../world/SimWorld';
import type { TrackingResponse } from '../missions/levelRules';
import type { EntitySnapshot } from '../world/types';
import { escortCatchUp, followerInCombat } from './pace';

/**
 * Follower motion response: the steering limits a follower tracks its intent with (`trackingFor`) and the follow-speed
 * clamp applied after crowd separation. AgentMotion calls both through the follower controller.
 */

/** Calm followers track the courier's own (already limited) pace closely. */
export const followerTracking = { acceleration: 12, jerk: 300, omega: 20 } as const;
// Brisk followers keep up with a courier who turns at 36 m/s²: a 12 m/s² follower loses
// up to 3 m of its slot in every street corner, which a 1.05x catch-up cannot win back.
const briskFollowerTracking = { ...followerTracking, acceleration: 24, omega: 22 } as const;
/** The steering response limits of follower `e` this tick (undefined = the actor's ordinary response), chosen by the
 * level's tracking data for the companion and for brisk and calm survivor followers. */
export function trackingFor(world: SimWorld, e: EntitySnapshot): Parameters<typeof respond>[3] {
  const s = e.civilian?.survivor,
    rules = world.rules.followers,
    t = rules.tracking;
  if (e.companion) return response(world, e, t.companion);
  if (s?.mode !== 'follow') return undefined;
  return response(world, e, s.briskAt === world.tick ? t.brisk : t.calm);
}

function response(world: SimWorld, e: EntitySnapshot, kind: TrackingResponse): Parameters<typeof respond>[3] {
  switch (kind) {
    case 'own':
      return undefined;
    case 'shared':
      return followerTracking;
    case 'brisk':
      return briskFollowerTracking;
    case 'leader-moving': {
      const leader = world.entities.get(1);
      return leader && dHypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0) > 0.2 ? followerTracking : undefined;
    }
    case 'temperament':
      return {
        ...motionLimits,
        acceleration: motionLimits.acceleration * responseScale(e, !world.hooks.followers?.sameTemperament?.(world)),
      };
  }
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
  let maxSpeed: number = clamp.ms;
  // Calm followers can catch up with the moving courier; combat pace remains authored.
  // This keeps routed followers together without letting the formation run away from the player.
  const player = world.entities.get(1)!,
    velocity = player.survivor?.velocity ?? { x: 0, z: 0 },
    velocitySpeed = dHypot(velocity.x, velocity.z);
  const playerSpeed = velocitySpeed > 0.2 ? velocitySpeed : (player.motion?.speed ?? 0);
  const inCombat =
    clamp.catchUp === 'escort'
      ? followerInCombat(world, e)
      : world.infected!.active.some(
          o =>
            isLiveInfected(o) &&
            ((dHypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) <= 14 &&
              world.infected!.nav.visible(e.transform, o.transform, 0)) ||
              (dHypot(o.transform.x - player.transform.x, o.transform.z - player.transform.z) <= 18 &&
                world.infected!.nav.visible(player.transform, o.transform, 0))),
        );
  const pace = e.civilian.survivor.pace,
    perceived = Math.max(playerSpeed, pace && world.tick - pace.tick <= 1 ? dHypot(pace.x, pace.z) : 0);
  if (!inCombat && perceived > 0.8)
    maxSpeed =
      clamp.catchUp === 'courier-pace'
        ? Math.max(clamp.ms, perceived * 1.05)
        : perceived * escortCatchUp(dHypot(p.x - player.transform.x, p.z - player.transform.z));
  const limit = maxSpeed * FIXED_DT;
  if (distance > limit) {
    const at = { x: p.x, z: p.z };
    world.infected!.nav.move(at, (dx / distance) * limit, (dz / distance) * limit, e.combat?.radius ?? 0.35);
    Object.assign(e.transform, at);
    world.spatial.set(e.id, at.x, at.z);
  }
}
