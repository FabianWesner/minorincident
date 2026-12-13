import type { SimWorld } from '../../sim/root/SimWorld';
import { isHealthySurvivor } from '../../sim/npc/types';
import { dHypot } from '../../core/deterministicMath';
import { l8Of } from './access';

const speakers = new WeakMap<SimWorld, { line: string; until: number; at: number; id: number }>();

/** Choose one living guard for a soldier line and retain that identity for its duration. */
export function zooSoldier(world: SimWorld, line: string, until: number): number {
  const previous = speakers.get(world);
  if (previous?.line === line && previous.until === until && world.tick >= previous.at) return previous.id;
  const zoo = l8Of(world.systems.missions)?.state,
    player = world.entities.get(1)?.transform;
  const guards =
    zoo && player
      ? [...zoo.guards, zoo.reyesId, zoo.haleId]
          .flatMap(id => {
            const actor = world.entities.get(id);
            return actor?.civilian && !actor.hidden && isHealthySurvivor(actor)
              ? [{ id, distance: dHypot(actor.transform.x - player.x, actor.transform.z - player.z) }]
              : [];
          })
          .sort((a, b) => a.distance - b.distance || a.id - b.id)
      : [];
  const id = guards[0]?.id ?? 0;
  speakers.set(world, { line, until, at: world.tick, id });
  return id;
}
