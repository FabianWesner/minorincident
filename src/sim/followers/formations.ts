import { dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { Point } from '../npc/types';
import { looseSlotOffset } from '../outbreak/groupNature';

/**
 * Follower formation geometry: the leader heading and the shared three-column slot layout behind a leader. Every
 * follower implementation (survivors, level followers, the follower controller) reads its slots from here.
 */

/** Heading of the leader: its velocity when moving, otherwise its facing. */
export function leaderHeading(yaw: number, velocity?: Point): Point {
  const speed = velocity ? dHypot(velocity.x, velocity.z) : 0;
  return speed > 0.8 ? { x: velocity!.x / speed, z: velocity!.z / speed } : { x: dCos(yaw), z: -dSin(yaw) };
}

/** Distance behind the leader of a follower slot (rows of three, 1.2 m apart). */
export function formationBack(slot: number): number {
  return 2.3 + Math.floor(slot / 3) * 1.2;
}

/** Three-column follower formation behind the leader, loosened per slot into a
 * cluster of pairs. Scripted staging/travel passes false to retain authored targets. */
export function formationSlot(leader: Point, heading: Point, slot: number, natural = true): Point {
  const loose = natural ? looseSlotOffset(slot) : { back: 0, side: 0 },
    back = formationBack(slot) + loose.back,
    side = ((slot % 3) - 1) * 1.2 + loose.side;
  return { x: leader.x - heading.x * back - heading.z * side, z: leader.z - heading.z * back + heading.x * side };
}
