/**
 * What a player sees around the courier, as data: which actors are on screen or in line of sight, and how far she can
 * run in each direction before a wall, fence or building (the picture a sighted player reads off the screen).
 * Read-only queries over the sim's own geometry: the follow camera projection (tools/qa/acceptance/frustum.ts), the
 * infected perception's line of sight (cover walls + dynamic blockers) and the infected nav grid's wall clearance.
 */
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { compassWords, type Compass } from './controls';
import { headlessCameraContains } from '../qa/acceptance/frustum';
import { levelQaPackages } from '../qa/acceptance/levels/registry';

/** `all`: every actor within the radius; `screen`: inside the follow camera's view; `sight`: on screen and in line of
 *  sight from the courier (no wall between). */
export type VisibilityFilter = 'all' | 'screen' | 'sight';

const directions: Record<Compass, { x: number; z: number }> = {
  N: { x: 0, z: -1 },
  NE: { x: Math.SQRT1_2, z: -Math.SQRT1_2 },
  E: { x: 1, z: 0 },
  SE: { x: Math.SQRT1_2, z: Math.SQRT1_2 },
  S: { x: 0, z: 1 },
  SW: { x: -Math.SQRT1_2, z: Math.SQRT1_2 },
  W: { x: -1, z: 0 },
  NW: { x: -Math.SQRT1_2, z: -Math.SQRT1_2 },
};

/** Whether `point` is on screen for the follow camera framing the courier at `zoom`: the frame `followFrustum` hands the
 *  spawn director (same pose and level framing scale), as a pure projection that leaves the sim untouched. */
function onFollowScreen(world: SimWorld, point: { x: number; y: number; z: number }, zoom: number): boolean {
  const player = world.entities.get(1)!.transform,
    scale =
      levelQaPackages()
        .find(qa => qa.id === world.scenario)
        ?.diagnostics.viewScale?.(world) ?? 1;
  return headlessCameraContains(point, { x: player.x, y: Math.max(0, player.y - 0.72), z: player.z }, zoom * scale);
}

/** Whether the player would see `e` under `filter` (the courier stands at `p`). */
export function seen(
  world: SimWorld,
  p: { x: number; y: number; z: number },
  e: EntitySnapshot,
  filter: VisibilityFilter,
  zoom = 1,
): boolean {
  if (filter === 'all') return true;
  // Body centre through the same follow camera the session gives the spawn director (pure projection, no sim state).
  if (!onFollowScreen(world, { x: e.transform.x, y: e.transform.y + 0.9, z: e.transform.z }, zoom)) return false;
  if (filter === 'screen') return true;
  return world.systems.infected?.hearing.lineOfSight(p, e.transform) ?? true;
}

/**
 * Metres the courier's body (radius `radius`) can travel in each compass direction before a wall, fence, parked
 * obstacle or the level edge, up to `max` (sampled every `step` m on the nav grid). A compact stand-in for the walls
 * a player sees.
 */
export function openDistances(world: SimWorld, p: { x: number; z: number }, max = 20, step = 0.5, radius = 0.35): Record<Compass, number> {
  const nav = world.systems.infected?.nav;
  const out = {} as Record<Compass, number>;
  for (const word of compassWords) {
    const d = directions[word];
    let open = 0;
    if (nav)
      for (let s = step; s <= max + 1e-9; s += step) {
        if (!nav.clear(p.x + d.x * s, p.z + d.z * s, radius)) break;
        open = s;
      }
    else open = max;
    out[word] = Math.round(open * 10) / 10;
  }
  return out;
}
