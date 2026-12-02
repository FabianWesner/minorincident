import { survivorFollow } from '../../data/survivorRoster';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { FollowPlan } from './types';

/**
 * One tick of a found E23 survivor (called by the outbreak layer for live civilians with `survivor`). They are biteable
 * humans like anyone else. A hurt follower out of danger patches up at a nearby kit first; then the level's FollowPlan
 * or, in follow mode, the shared survivor band (`sharedPlan`, band.ts) runs through the follower controller. No fail
 * state: a survivor that is lost is simply gone. Returns true when the follower owns the tick.
 */
export function updateSurvivor(world: SimWorld, e: EntitySnapshot): boolean {
  if (e.passengerOf !== undefined) return true;
  const s = e.civilian!.survivor!;
  // Every level: a hurt follower out of danger patches up at a nearby kit first (it stays for the courier).
  if (s.mode === 'follow' && world.systems.pickups?.seekSurvivorMedkit(e)) return true;
  return world.followers.follow(e, true);
}

/** The default plan of a follow-mode survivor on a level without its own: the shared band, entering the level's
 * scripted ingress first. */
export function sharedPlan(world: SimWorld, e: EntitySnapshot): FollowPlan | undefined {
  if (e.civilian?.survivor?.mode !== 'follow') return undefined;
  return { mode: 'formation', band: { ...survivorFollow, ingress: world.hooks.followers?.ingress?.(world, e) } };
}
