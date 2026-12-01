/**
 * Encounter kit: level blockers. A stable-id `world.blocker.changed` event for a wall, and a static collider plus
 * navigation blocker that a level toggles by key.
 */
import type { CoverWall } from '../../combat/HitQuery';
import type { SimWorld } from '../../world/SimWorld';

export function emitBlocker(world: SimWorld, id: number, blocked: boolean, wall: CoverWall): void {
  world.events.emit({ type: 'world.blocker.changed', tick: world.tick, id, blocked, wall });
}

/** Static collider + navigation blocker for `wall` under a stable event `id`; `handles` tracks the physics blocker per key. */
export function setWall(world: SimWorld, handles: Map<string, number>, key: string, id: number, wall: CoverWall, blocked: boolean): void {
  const handle = handles.get(key);
  if (blocked && handle === undefined) {
    handles.set(key, world.physics.addBlocker(wall));
    emitBlocker(world, id, true, wall);
  }
  if (!blocked && handle !== undefined) {
    world.physics.removeBlocker(handle);
    handles.delete(key);
    emitBlocker(world, id, false, wall);
  }
}
