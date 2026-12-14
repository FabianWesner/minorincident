/** The zoo's infected answer a courier shot within 30 m, at most once per second. Ordinary hearing records the shot;
 * this package owns the extra retarget opportunity at the actor's perception stage. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { dHypot } from '../../core/deterministicMath';
import { answerCourierShot } from '../../sim/ai/infected/reactions';
import { l8AnimalAwareness } from './data/bosses';

function courierShotNearby(world: SimWorld, actor: EntitySnapshot): boolean {
  const player = world.entities.get(1);
  return (
    !!player &&
    world.systems.infected!.hearing.shotActive(1) &&
    dHypot(player.transform.x - actor.transform.x, player.transform.z - actor.transform.z) <= l8AnimalAwareness.shotHearingM
  );
}

export function installShotResponse(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('actor.perceiving', event => {
    if (event.type !== 'actor.perceiving') return;
    const actor = world.entities.get(event.actorId),
      b = actor?.infected;
    if (!actor || !b) return;
    if (world.tick >= (b.shotRefreshAt ?? 0) && courierShotNearby(world, actor) && !b.specialAttack && !actor.emerging)
      answerCourierShot(ai, actor, b, 60);
  });
}
