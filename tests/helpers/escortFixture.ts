import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { Point } from '../../src/sim/npc/types';

/** Test-only escort fixture; the campaign has no escort-spawn action. */
export function spawnEscortFixture(world: SimWorld, position: Point, child = false): number {
  const e = world.entities.create({
    kind: 'escort',
    archetype: child ? 'npc.brother' : 'npc.escort',
    faction: 'escort',
    health: { current: 100, max: 100 },
    transform: { ...position, y: 0.7, yaw: 0 },
  });
  world.systems.npcs!.escorts.attach(e, child);
  world.entities.agentKeys.assign(e, 'escort', world.seed);
  world.spatial.set(e.id, position.x, position.z);
  return e.id;
}
