import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LevelHudHost, LevelHudWidget } from '../../../render/levelView';
import { l9Of } from '../access';

/** During the crossing hold, the open hatch lets the courier climb out to fight. */
export function vehicleWidget(world: SimWorld, host: LevelHudHost): LevelHudWidget {
  const root = document.createElement('div');
  return {
    root,
    update() {
      const vehicles = world.systems.vehicles, id = vehicles?.active ?? null;
      const car = id === null ? undefined : vehicles?.cars.get(id), crash = l9Of(world.systems.missions);
      if (car && crash?.state.carId === id && crash.state.phase === 'driving' && crash.driving)
        host.presentVehicleHint(car.entity.vehicle?.exitOpen ? 'Climb out and fight' : '');
    },
    dispose() { root.remove(); },
  };
}
