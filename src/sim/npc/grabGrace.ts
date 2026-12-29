import { dHypot } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** A follower whose order grants time to catch up after a grab (`follow.breakFree`) and who is that far from the leader. */
export function strandedByGrab(world: SimWorld, e: EntitySnapshot): boolean {
  const follow = e.civilian?.ally?.follow,
    leader = follow?.breakFree && world.entities.get(follow.targetId);
  return !!leader && dHypot(e.transform.x - leader.transform.x, e.transform.z - leader.transform.z) > follow!.breakFree!.beyondM;
}

/** Whether the grace after a broken grab protects this person from another one. Back at the leader a catch-up grace ends. */
export function grabGraceActive(world: SimWorld, e: EntitySnapshot): boolean {
  if (world.tick >= (e.civilian?.panic?.graceUntil ?? 0)) return false;
  return !e.civilian!.ally?.follow?.breakFree || strandedByGrab(world, e);
}
