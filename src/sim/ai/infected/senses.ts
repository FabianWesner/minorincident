/** The motion-sensitive infected sensory model. Alphas hear through cover with radii from actual target motion and
 * gunfire; ordinary bodies use close unobstructed hearing. Level sensory models answer the same hearing/tracking queries. */
import type { SimWorld } from '../../root/SimWorld';
import type { EntitySnapshot } from '../../world/types';
import type { Vec2 } from '../../../core/maths';
import type { Perception } from '../Perception';
import { infectedTraits } from '../../../data/infected';
import { concealedAt } from '../../targeting/concealment';

/** @levelStrategy Hearing and ongoing tracking are the two operations of an infected sensory model. */
export interface InfectedSenses {
  hears(world: SimWorld, sensor: Perception, actor: EntitySnapshot, target: Vec2, targetId?: number): boolean;
  tracks(world: SimWorld, sensor: Perception, actor: EntitySnapshot, target: Vec2, targetId?: number): boolean;
}

export const standardSenses: InfectedSenses = {
  tracks(_world, sensor, actor, target, targetId) {
    return (!!infectedTraits(actor.archetype)?.alpha && sensor.hears(actor, target, targetId)) || sensor.visibleTrack(actor, target);
  },
  hears(world, sensor, actor, target, targetId) {
    const squared = (target.x - actor.transform.x) ** 2 + (target.z - actor.transform.z) ** 2;
    if (!infectedTraits(actor.archetype)?.alpha) return squared <= 4 && sensor.lineOfSight(actor.transform, target);
    if (squared > 144) return false;
    let entity = targetId !== undefined ? world.entities.get(targetId) : undefined;
    if (targetId === undefined)
      for (const candidate of world.entities.iterate()) {
        if (
          (candidate.id === 1 || candidate.civilian) &&
          (candidate.transform.x - target.x) ** 2 + (candidate.transform.z - target.z) ** 2 < 0.01
        ) {
          entity = candidate;
          break;
        }
      }
    if (!entity) return squared <= 36;
    const velocity = entity.survivor?.velocity ?? entity.motion?.velocity;
    const speedSquared = velocity
      ? velocity.x ** 2 + velocity.z ** 2
      : (entity.locomotion?.vx ?? 0) ** 2 + (entity.locomotion?.vz ?? 0) ** 2;
    const quiet = entity.civilian?.story?.clip === 'npc-cower' || entity.civilian?.state === 'hide' || speedSquared < 0.25;
    const shooting = sensor.shotActive(entity.id);
    let radius = shooting ? 12 : quiet ? 4 : speedSquared > 9 ? 9 : 6;
    // PO 12-17: standing crops hide her; only a run through the stalks rustles, gunfire is heard as before.
    if (!shooting && concealedAt(world, entity.transform.x, entity.transform.z)) {
      const { concealedRustleM, concealedSightM } = world.rules.perception;
      radius = Math.min(radius, speedSquared > 9 ? concealedRustleM : concealedSightM);
    }
    return squared <= radius * radius;
  },
};
