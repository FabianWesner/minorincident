/**
 * Grid choice for steering: which NavGrid an actor routes on (wide archetype bodies on `wideNav`, followers on the
 * level's follower grid, everything else on the district grid).
 */
import type { NavGrid } from '../ai/NavGrid';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { wideBodyRadius } from '../ai/infected/constants';
import type { RoutingContext } from './route';

/** Archetype infected (`seek`): a wide body on the fallback district grid takes `wideNav` unless its wide fallback runs. */
export function seekNav(sys: RoutingContext, e: EntitySnapshot): NavGrid {
  const districtNav = sys.navigation.grid(e.transform);
  return sys.wideNav &&
    districtNav === sys.navigation.fallback &&
    e.combat!.radius > wideBodyRadius &&
    sys.world.tick >= (e.infected!.wideFallbackUntil ?? 0)
    ? sys.wideNav
    : districtNav;
}

/** Followers, companion and allies (`Npcs.move`): the level's follower grid, else the infected grid. */
export function followerNav(world: SimWorld, e: EntitySnapshot): NavGrid {
  return world.hooks.followers?.navigation?.(world, e) ?? world.infected!.nav;
}
