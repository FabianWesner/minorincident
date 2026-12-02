import type { SimWorld } from '../../sim/root/SimWorld';
import { steerRoute } from '../../sim/steering/steer';
export function l3RouteDirection(
  world: SimWorld,
  route: { path: number[]; goal: number; pathIndex: number },
  waypoint: { x: number; z: number },
): boolean {
  const mission = world.systems.missions,
    player = world.entities.get(1);
  if (mission?.def.id !== 'L3' || !player || !world.systems.infected) return false;
  // Keep the HUD marker on the next nearby section of the walkable route. The
  // old 20 m look-ahead could place its bearing beyond a road closure, making
  // the marker appear to point through an armored vehicle or fence.
  return steerRoute(
    world.systems.infected.nav,
    player.transform,
    mission.def.anchors['l3-zone'],
    route,
    0.45,
    waypoint,
    Infinity,
    true,
    10,
  );
}
