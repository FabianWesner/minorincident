/**
 * Encounter kit: placement on the level's navigation. Clear-point snaps for authored positions and the one way a level
 * moves the player (physics, previous frame and spatial index in sync).
 */
import type { Point } from '../../npc/types';
import type { SimWorld } from '../../world/SimWorld';
import { clearOnNav, findClear } from '../../steering/findClear';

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
