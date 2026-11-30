/**
 * Set-piece actors: scripted rigid entities (tank, helicopter, fuel truck, wrecks) that any level places through the
 * mission engine. Owns only their creation; each level drives its own set pieces.
 */
import type { EntitySnapshot } from '../../world/types';
import type { SimWorld } from '../../world/SimWorld';

/** Scripted actors (tank, helicopter, fuel truck) are plain rigid entities (`kind: 'setpiece'`, archetype = the manifest asset id); no combat component, never in the spatial hash. */
export function spawnSetPiece(world: SimWorld, asset: string, at: { x: number; z: number; y?: number; yaw?: number }): EntitySnapshot {
  const e = world.entities.create({
    kind: 'setpiece',
    archetype: asset,
    faction: 'neutral',
    health: { current: 1000, max: 1000 },
    transform: { x: at.x, y: at.y ?? 0.7, z: at.z, yaw: at.yaw ?? 0 },
  });
  world.solids.register(e);
  return e;
}
