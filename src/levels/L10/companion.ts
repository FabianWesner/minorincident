/** The corgi clears the cure hangar's threshold before resuming the ordinary follow band, so it cannot stop across
 * the boundary when the courier pauses just inside. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { actorRadius } from '../../sim/world/SolidRegistry';
import { cureHangar, insideCureHangar } from './data/story';

export function installCompanionGuide(world: SimWorld): void {
  const companion = world.systems.npcs!.companion;
  // Railings are scene boundaries: walking around one is allowed, unseen relocation across it is not.
  companion.events.on('companion.rejoining', event => {
    if (event.type === 'companion.rejoining' && !event.visibleRoute) companion.rejectRejoinCandidate();
  });
  companion.events.on('companion.follow', event => {
    const player = world.entities.get(1),
      dog = world.entities.get(event.actorId);
    if (!player || !dog?.companion) return;
    const threshold =
      insideCureHangar(player.transform) && !insideCureHangar(dog.transform, actorRadius(dog) + 0.4)
        ? player.transform.z < cureHangar.companionEntry.z
          ? cureHangar.companionEntry
          : { x: cureHangar.entrance.x, z: Math.max(player.transform.z, cureHangar.entrance.z + 6) }
        : null;
    companion.directFollow(dog.id, { threshold });
  });
}
