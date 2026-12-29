import { registerScenarioSetup } from '../../sim/world/scenarioSetups';
import type { ScenarioDefinition } from '../../sim/district/loader';
/** 600 metre course; cone chicanes are authored by the vehicle scenario system. */
export const driveCourse: ScenarioDefinition = {
  name: 'drive-course',
  survivor: true,
  combat: true,
  ground: { width: 800, depth: 80, center: { x: 300, z: 0 } },
  player: { x: 0.2, y: 0.705, z: 1.45 },
};
registerScenarioSetup(['drive-course'], world => {
  world.systems.vehicles!.spawn('vehicle.sedan', { x: 0, z: 0 });
  world.systems.vehicles!.spawn('vehicle.police', { x: 0, z: 12 });
  for (let x = 25; x <= 575; x += 25) {
    const z = Math.sin(x / 40) * 3;
    world.systems.vehicles!.obstacles.spawn('cone', { x, z: z - 2 });
    world.systems.vehicles!.obstacles.spawn('cone', { x, z: z + 2 });
  }
});
