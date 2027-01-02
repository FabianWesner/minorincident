import type { RefugeApproach } from './types';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { sendIn } from '../npc/walkOut';

/** Nobody is gone before her eyes: he walks in through the door, or waits before one that stays shut until she cannot see it. */
export const mayGoIn = (world: SimWorld, { transform }: EntitySnapshot, approach: RefugeApproach | undefined): boolean =>
  !!approach?.doorway || world.systems.infected!.director.unwatched(transform, transform.y - 0.7);

/** At the end of a routine that leads inside. False: he has to wait outside. */
export function goInside(world: SimWorld, e: EntitySnapshot, approach: RefugeApproach | undefined): boolean {
  const { civilian } = e;
  if (civilian!.schedule?.[civilian!.scheduleStep ?? 0]?.anchor === 'refuge/inside') {
    if (!mayGoIn(world, e, approach)) return false;
    if (approach?.doorway) {
      sendIn(world, e, approach.doorway);
      return true;
    }
  }
  e.hidden = true;
  world.spatial.delete(e.id);
  return true;
}
