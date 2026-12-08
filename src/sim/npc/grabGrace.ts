import { dHypot } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** Whether the existing civilian grab grace currently protects this actor from another grab. */
export function grabGraceActive(world: SimWorld, e: EntitySnapshot): boolean {
  const c = e.civilian,
    panic = c?.panic;
  if (!panic || world.tick >= (panic.graceUntil ?? 0)) return false;
  if (c?.ally?.role === 'officer' && world.rules.allies.officerBreakFreeGraceS > 0 && c.ally.follow?.targetId === 1) {
    const player = world.entities.get(1);
    if (
      player &&
      dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= world.rules.allies.officerBreakFreeCatchupM
    )
      return false;
  }
  return true;
}
