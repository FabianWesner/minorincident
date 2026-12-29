/** The retreating squad routes round corners and matches its leader's pace near its formation slot. Combat catch-up
 * has 1.5 m/s headroom; calm officers close the remaining slot error without running ahead of the courier. */
import type { FollowerTravelStrategy } from '../../sim/followers/motionStrategy';
import { dHypot } from '../../core/deterministicMath';

export const squadTravel: FollowerTravelStrategy = {
  plan(world, e, target, speed, stop) {
    const follow = e.civilian?.ally?.follow,
      leader = follow && world.entities.get(follow.targetId);
    if (follow && leader) {
      const leaderSpeed = dHypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0);
      const error = Math.max(0, dHypot(target.x - e.transform.x, target.z - e.transform.z) - stop);
      const headroom = e.civilian!.ally!.targetId ? Math.min(1.5, error) : error * 2;
      if (leaderSpeed > 0.5 && dHypot(e.transform.x - leader.transform.x, e.transform.z - leader.transform.z) <= follow.maxM + 2)
        speed = Math.min(speed, leaderSpeed + headroom);
    }
    // Street corners are wide: the door brake held the squad at 3 m/s while the courier ran on.
    return { routed: !!(follow || e.companion), speed, waypointBrake: 10 };
  },
};
