import type { SimWorld } from '../world/SimWorld';
import type { CoverWall } from '../combat/HitQuery';
import type { Point } from '../npc/types';
import { clearOnNav, findClear } from '../steering/findClear';

/** Shared level-mission mechanics (clear-point snaps, blocker events, player relocation). */

/** Nearest point with at least `r` (min .36) clearance within 6 m; the original point when nothing is clear. */
export function snapToClear(world: SimWorld, p: Point, r = 0.4): Point {
  return findClear(p, { from: 0, to: 6, step: 0.5 }, clearOnNav(world.infected!.nav, Math.max(r, 0.36))) ?? { x: p.x, z: p.z };
}

/** First clear point on a 0.5 m, 16-ray ring up to `maxD` metres; a missing point is a level-authoring error. */
export function requireClearPoint(world: SimWorld, at: Point, radius: number, maxD: number, label: string): Point {
  const p = findClear(at, { from: 0, to: maxD, step: 0.5 }, clearOnNav(world.infected!.nav, radius));
  if (!p) throw new Error(`No clear ${label} point at ${at.x},${at.z}`);
  return p;
}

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

/** Moves the player to (x, z) with physics, previous-frame and spatial index in sync. */
export function relocatePlayer(world: SimWorld, x: number, z: number): void {
  const player = world.entities.get(1)!;
  player.transform.x = x;
  player.transform.z = z;
  world.physics.playerBody!.setTranslation(player.transform, true);
  world.physics.playerBody!.setNextKinematicTranslation(player.transform);
  Object.assign(world.previousPlayer!, player.transform);
  world.spatial.set(1, x, z);
}
