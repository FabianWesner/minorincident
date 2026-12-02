/**
 * Grid choice for steering (`navFor`): which NavGrid an actor routes on. Infected bodies route on their district's grid;
 * a body wider than `wideBodyRadius` on the fallback district grid takes `wideNav` unless its wide fallback window runs
 * (the stall detector found it in a pocket no wide path enters); followers, companion, allies and civilians route on the
 * level's follower grid, else the infected grid (`follower`: every `Npcs.move` body, arena animals included). The Mega Alpha routes on its own grids (MegaPursuit).
 */
import type { NavGrid } from '../nav/NavGrid';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** Bodies wider than this route on the wide grid where one exists. */
const wideBodyRadius = 0.4;

export function navFor(world: SimWorld, e: EntitySnapshot, purpose: 'brain' | 'follower'): NavGrid {
  const ai = world.systems.infected!;
  if (purpose === 'follower' || !e.infected) return world.hooks.followers?.navigation?.(world, e) ?? ai.nav;
  const districtNav = ai.navigation.grid(e.transform);
  return ai.wideNav &&
    districtNav === ai.navigation.fallback &&
    e.combat!.radius > wideBodyRadius &&
    world.tick >= (e.infected.wideFallbackUntil ?? 0)
    ? ai.wideNav
    : districtNav;
}
